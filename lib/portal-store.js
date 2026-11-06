import { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { normalizeCaCertificate } from './config.js';
import { collectSiteContentPhrases, SITE_PHRASES } from './site-phrases.js';

const REDIS_IMPORT_ID = 'import-portal-database-v1';
// Bump this number whenever you add new ALTER/CREATE statements to ensurePlatformSchema() below.
// The statements only run once per database; afterwards every cold start does one cheap SELECT instead.
const PLATFORM_SCHEMA_VERSION = 'platform-schema-v14';
const MEMO_SECONDS = { departments: 60, translations: 60, resources: 30 };
// Tables that must never be readable through Supabase's public REST API (the app uses its own DB connection).
const PROTECTED_TABLES = [
    'portal_organization_requests', 'portal_users', 'portal_universities', 'portal_faculties',
    'portal_departments', 'portal_translations', 'portal_site_languages', 'portal_sessions', 'portal_system_settings', 'portal_site_content',
    'portal_email_verifications', 'portal_developer_login_challenges', 'portal_auth_throttles',
    'portal_blocked_devices', 'portal_notifications', 'portal_security_events', 'portal_request_limits',
    'portal_password_resets', 'portal_resources', 'portal_resource_categories', 'portal_resource_departments', 'portal_user_pins',
    'portal_resource_feedback', 'portal_resource_clicks', 'portal_announcements', 'portal_announcement_dismissals',
    'portal_migrations', 'portal_workspace_messages'
];
const DEFAULT_DATABASE = {
    lectureVideo: {},
    pastPaper: {},
    lecturePresenNote: {},
    shortNote: {},
    studentHandbook: {},
    otherDocuments: {}
};

import { HIDDEN_TABLES, MAX_ROWS, maskRows, validateQuery } from './dev-console.js';

export function createPortalStore({ PoolClass = Pool } = {}) {
    let pool;
    let importPromise;
    let platformSchemaPromise;
    const memoStore = new Map(); // key -> { value, expires }

    // Remembers a read for a short time so repeated page loads do not all hit the database.
    async function memo(key, seconds, load) {
        const hit = memoStore.get(key);
        if (hit && hit.expires > Date.now()) return hit.value;
        const value = await load();
        memoStore.set(key, { value, expires: Date.now() + seconds * 1000 });
        if (memoStore.size > 500) memoStore.clear();
        return value;
    }
    const clearMemo = () => memoStore.clear();

    function getPool() {
        const connectionString = process.env.SUPABASE_DB_CONNECTION_STRING
            || process.env.SUPABASE_DB_URL
            || process.env.DATABASE_URL;
        if (!connectionString) {
            const error = new Error('Supabase PostgreSQL connection is not configured. Set SUPABASE_DB_CONNECTION_STRING, SUPABASE_DB_URL, or DATABASE_URL.');
            error.code = 'PORTAL_DATABASE_NOT_CONFIGURED';
            throw error;
        }

        if (!pool) {
            const ssl = process.env.NODE_ENV !== 'production' && process.env.DB_SSL === 'off' ? false : { rejectUnauthorized: true };
            // Supabase signs its database certificates with its own CA, which Node does not trust by default.
            // The CA can come from pasted environment text or a local certificate file.
            if (ssl && (process.env.SUPABASE_DB_CA_CERT || process.env.SUPABASE_DB_CA_CERT_FILE)) {
                let certificateText = process.env.SUPABASE_DB_CA_CERT || '';
                if (!certificateText && process.env.SUPABASE_DB_CA_CERT_FILE) {
                    try {
                        certificateText = readFileSync(process.env.SUPABASE_DB_CA_CERT_FILE, 'utf8');
                    } catch (error) {
                        console.error('[db] Could not read SUPABASE_DB_CA_CERT_FILE:', error.code || error.message);
                    }
                }
                const ca = normalizeCaCertificate(certificateText);
                if (ca) ssl.ca = ca;
                else console.warn('[db] Supabase CA certificate is missing or unreadable.');
            } else if (ssl && /supabase\.(co|com)/i.test(connectionString)) {
                console.warn('[db] SUPABASE_DB_CA_CERT is not set; the TLS connection to Supabase may be refused.');
            }
            pool = new PoolClass({
                connectionString,
                ssl,
                // Keep this small on serverless hosts (every instance opens its own pool). Raise DB_POOL_MAX on a long-running server.
                max: Math.min(Math.max(Number(process.env.DB_POOL_MAX) || 3, 1), 20),
                idleTimeoutMillis: 10000,
                connectionTimeoutMillis: 10000
            });
        }
        return pool;
    }

    async function ensureLegacyImport() {
        if (!isRedisConfigured()) return;
        if (!importPromise) {
            importPromise = importLegacyRedisDatabase().catch(error => {
                importPromise = null;
                throw error;
            });
        }
        await importPromise;
    }

    async function ensurePlatformSchema() {
        if (!platformSchemaPromise) {
            platformSchemaPromise = (async () => {
                let released = false;
                const client = await getPool().connect();
                try {
                    // Fast path: this database was already prepared by this version of the code.
                    const done = await client.query(
                        `SELECT to_regclass('public.portal_migrations') IS NOT NULL
                            AND EXISTS (SELECT 1 FROM public.portal_migrations WHERE migration_id = $1) AS ready`,
                        [PLATFORM_SCHEMA_VERSION]
                    ).catch(() => ({ rows: [{ ready: false }] }));
                    if (done.rows[0]?.ready) { client.release(); released = true; return; }
                    await client.query('BEGIN');
                    await client.query("SELECT pg_advisory_xact_lock(hashtext('uovt-handle-platform-settings-v1'))");
                    await client.query(
                        `ALTER TABLE public.portal_users
                         ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE,
                         ADD COLUMN IF NOT EXISTS account_approved BOOLEAN NOT NULL DEFAULT TRUE`
                    );
                    await client.query(
                        'ALTER TABLE public.portal_users ALTER COLUMN email_verified SET DEFAULT FALSE'
                    );
                    await client.query(
                        `ALTER TABLE public.portal_users
                         ADD COLUMN IF NOT EXISTS account_active BOOLEAN NOT NULL DEFAULT TRUE,
                         ADD COLUMN IF NOT EXISTS account_locked BOOLEAN NOT NULL DEFAULT FALSE,
                         ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
                         ADD COLUMN IF NOT EXISTS lock_reason TEXT,
                         ADD COLUMN IF NOT EXISTS locked_device_hash TEXT,
                         ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0,
                         ADD COLUMN IF NOT EXISTS last_failed_login_at TIMESTAMPTZ`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_notifications (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            audience TEXT NOT NULL CHECK (audience IN ('admin', 'developer')),
                            kind TEXT NOT NULL,
                            severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
                            title TEXT NOT NULL,
                            message TEXT NOT NULL,
                            dedupe_key TEXT,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            read_at TIMESTAMPTZ
                        )`
                    );
                    await client.query(
                        `CREATE INDEX IF NOT EXISTS portal_notifications_audience_created
                         ON public.portal_notifications (audience, created_at DESC)`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_workspace_messages (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'developer')),
                            sender_name TEXT NOT NULL,
                            body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
                            admin_read_at TIMESTAMPTZ,
                            developer_read_at TIMESTAMPTZ,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `ALTER TABLE public.portal_workspace_messages
                         ADD COLUMN IF NOT EXISTS admin_read_at TIMESTAMPTZ,
                         ADD COLUMN IF NOT EXISTS developer_read_at TIMESTAMPTZ`
                    );
                    await client.query(
                        `CREATE INDEX IF NOT EXISTS portal_workspace_messages_created
                         ON public.portal_workspace_messages (created_at DESC, id DESC)`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_security_events (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            event_type TEXT NOT NULL,
                            severity TEXT NOT NULL DEFAULT 'info',
                            actor TEXT,
                            subject TEXT,
                            device_hash TEXT,
                            detail TEXT,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE INDEX IF NOT EXISTS portal_security_events_created
                         ON public.portal_security_events (created_at DESC)`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_system_settings (
                            setting_key TEXT PRIMARY KEY,
                            setting_value TEXT NOT NULL,
                            updated_by TEXT,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_email_verifications (
                            token_hash TEXT PRIMARY KEY,
                            username TEXT NOT NULL UNIQUE REFERENCES public.portal_users(username) ON DELETE CASCADE,
                            expires_at TIMESTAMPTZ NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE INDEX IF NOT EXISTS portal_email_verifications_expiry
                         ON public.portal_email_verifications (expires_at)`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_developer_login_challenges (
                            challenge_hash TEXT PRIMARY KEY,
                            code_hash TEXT NOT NULL,
                            expires_at TIMESTAMPTZ NOT NULL,
                            attempts SMALLINT NOT NULL DEFAULT 0,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_auth_throttles (
                            identity_hash TEXT PRIMARY KEY,
                            scope TEXT NOT NULL,
                            failure_count INTEGER NOT NULL DEFAULT 0,
                            first_failure_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            blocked_until TIMESTAMPTZ,
                            last_failure_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_blocked_devices (
                            device_hash TEXT PRIMARY KEY,
                            reason TEXT NOT NULL DEFAULT 'Manual security block',
                            blocked_by TEXT NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `ALTER TABLE public.portal_blocked_devices
                         ADD COLUMN IF NOT EXISTS auto_blocked BOOLEAN NOT NULL DEFAULT FALSE,
                         ADD COLUMN IF NOT EXISTS last_username TEXT`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_request_limits (
                            identity_hash TEXT NOT NULL,
                            scope TEXT NOT NULL,
                            window_started_at TIMESTAMPTZ NOT NULL,
                            request_count INTEGER NOT NULL DEFAULT 1,
                            PRIMARY KEY (identity_hash, scope)
                        )`
                    );
                    await client.query(
                        `DO $$
                         DECLARE constraint_row RECORD;
                         BEGIN
                             FOR constraint_row IN
                                 SELECT conname FROM pg_constraint
                                 WHERE conrelid = 'public.portal_sessions'::regclass
                                   AND contype = 'c'
                                   AND pg_get_constraintdef(oid) LIKE '%session_type%'
                             LOOP
                                 EXECUTE format('ALTER TABLE public.portal_sessions DROP CONSTRAINT %I', constraint_row.conname);
                             END LOOP;
                             ALTER TABLE public.portal_sessions
                                 ADD CONSTRAINT portal_sessions_session_type_check
                                 CHECK (session_type IN ('student', 'admin', 'developer', 'staff'));
                         END $$`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_resource_categories (
                            slug TEXT PRIMARY KEY,
                            label TEXT NOT NULL,
                            icon TEXT NOT NULL DEFAULT '▤',
                            sort_order INTEGER NOT NULL DEFAULT 100,
                            active BOOLEAN NOT NULL DEFAULT TRUE,
                            system_category BOOLEAN NOT NULL DEFAULT FALSE,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `INSERT INTO public.portal_resource_categories (slug, label, icon, sort_order, system_category)
                         VALUES
                         ('lectureVideo', 'Lecture videos', '▶', 10, TRUE),
                         ('pastPaper', 'Past papers', '▤', 20, TRUE),
                         ('lecturePresenNote', 'Lecture notes', '▧', 30, TRUE),
                         ('shortNote', 'Short notes', '▤', 40, TRUE),
                         ('studentHandbook', 'Student handbook', '▣', 50, TRUE),
                         ('otherDocuments', 'Other documents', '▥', 60, TRUE)
                         ON CONFLICT (slug) DO NOTHING`
                    );
                    await client.query(
                         `CREATE TABLE IF NOT EXISTS public.portal_resource_feedback (
                             resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
                             username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE,
                             helpful BOOLEAN NOT NULL,
                             updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                             PRIMARY KEY (resource_id, username)
                         )`
                    );
                    await client.query(
                         `CREATE TABLE IF NOT EXISTS public.portal_user_pins (
                             username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE,
                             resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
                             created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                             PRIMARY KEY (username, resource_id)
                         )`
                    );
                    await client.query(
                         'CREATE INDEX IF NOT EXISTS portal_user_pins_username ON public.portal_user_pins (username, created_at DESC)'
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_resource_clicks (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
                            username TEXT REFERENCES public.portal_users(username) ON DELETE SET NULL,
                            clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_resource_clicks_resource_date ON public.portal_resource_clicks (resource_id, clicked_at DESC)'
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_announcements (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'critical')),
                            title TEXT NOT NULL,
                            message TEXT NOT NULL,
                            active BOOLEAN NOT NULL DEFAULT TRUE,
                            starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            expires_at TIMESTAMPTZ,
                            created_by TEXT,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_announcement_dismissals (
                            announcement_id BIGINT NOT NULL REFERENCES public.portal_announcements(id) ON DELETE CASCADE,
                            username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE,
                            dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            PRIMARY KEY (announcement_id, username)
                        )`
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_announcements_active ON public.portal_announcements (active, starts_at, expires_at)'
                    );
                    await client.query(
                        `ALTER TABLE public.portal_resources
                         DROP CONSTRAINT IF EXISTS portal_resources_category_check`
                    );
                    await client.query('ALTER TABLE public.portal_users ADD COLUMN IF NOT EXISTS display_name TEXT');
                    await client.query(
                        `ALTER TABLE public.portal_users
                            ADD COLUMN IF NOT EXISTS self_deactivated_at TIMESTAMPTZ,
                            ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
                            ADD COLUMN IF NOT EXISTS previous_login_at TIMESTAMPTZ,
                            ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_site_content (
                            content_key TEXT PRIMARY KEY,
                            content JSONB NOT NULL,
                            updated_by TEXT,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `ALTER TABLE public.portal_translations
                         ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_site_languages (
                            code TEXT PRIMARY KEY,
                            name TEXT NOT NULL,
                            enabled BOOLEAN NOT NULL DEFAULT FALSE,
                            updated_by TEXT,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            CHECK (code ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})*$')
                        )`
                    );
                    await client.query(
                        `INSERT INTO public.portal_site_languages (code, name, enabled)
                         VALUES ('en', 'English', TRUE), ('si', 'Sinhala', FALSE)
                         ON CONFLICT (code) DO NOTHING`
                    );
                    await client.query(
                        `UPDATE public.portal_site_languages
                         SET enabled = TRUE, name = 'English', updated_at = NOW()
                         WHERE code = 'en'`
                    );
                    await client.query(`DO $$
                    DECLARE
                        legacy_phrase RECORD;
                        matching_phrase_id BIGINT;
                    BEGIN
                        FOR legacy_phrase IN
                            SELECT id,
                                   BTRIM(COALESCE(NULLIF(translations ->> 'en', ''), NULLIF(english_text, ''))) AS english_phrase,
                                   COALESCE(NULLIF(translations ->> 'si', ''), NULLIF(sinhala_text, ''), source_text) AS sinhala_phrase
                            FROM public.portal_translations
                            WHERE source_text ~ U&'[\\0D80-\\0DFF]'
                              AND COALESCE(NULLIF(translations ->> 'en', ''), NULLIF(english_text, '')) IS NOT NULL
                              AND source_text <> BTRIM(COALESCE(NULLIF(translations ->> 'en', ''), NULLIF(english_text, '')))
                            ORDER BY id
                        LOOP
                            SELECT id INTO matching_phrase_id
                            FROM public.portal_translations
                            WHERE LOWER(BTRIM(source_text)) = LOWER(BTRIM(legacy_phrase.english_phrase))
                              AND id <> legacy_phrase.id
                            LIMIT 1;

                            IF matching_phrase_id IS NULL THEN
                                UPDATE public.portal_translations
                                SET source_text = legacy_phrase.english_phrase,
                                    english_text = legacy_phrase.english_phrase,
                                    sinhala_text = legacy_phrase.sinhala_phrase,
                                    translations = COALESCE(translations, '{}'::jsonb) ||
                                        jsonb_build_object('en', legacy_phrase.english_phrase, 'si', legacy_phrase.sinhala_phrase),
                                    updated_at = NOW()
                                WHERE id = legacy_phrase.id;
                            ELSE
                                UPDATE public.portal_translations
                                SET english_text = legacy_phrase.english_phrase,
                                    sinhala_text = COALESCE(NULLIF(sinhala_text, ''), legacy_phrase.sinhala_phrase),
                                    translations = COALESCE(translations, '{}'::jsonb) ||
                                        jsonb_build_object(
                                            'en', legacy_phrase.english_phrase,
                                            'si', COALESCE(NULLIF(translations ->> 'si', ''), NULLIF(sinhala_text, ''), legacy_phrase.sinhala_phrase)
                                        ),
                                    updated_at = NOW()
                                WHERE id = matching_phrase_id;

                                DELETE FROM public.portal_translations WHERE id = legacy_phrase.id;
                            END IF;
                        END LOOP;
                    END $$`);
                    await insertSitePhrases(client, SITE_PHRASES);
                    await client.query(
                        `ALTER TABLE public.portal_sessions
                         ADD COLUMN IF NOT EXISTS user_agent TEXT,
                         ADD COLUMN IF NOT EXISTS ip_hash TEXT`
                    );
                    await applyHardening(client);
                    await client.query('COMMIT');
                } catch (error) {
                    await client.query('ROLLBACK').catch(() => {});
                    platformSchemaPromise = null;
                    throw error;
                } finally {
                    if (!released) client.release();
                }
            })().catch(error => {
                platformSchemaPromise = null;
                throw error;
            });
        }
        await platformSchemaPromise;
    }

    // Indexes, range checks and Row Level Security. Safe to run many times.
    async function applyHardening(client) {
        await client.query(`CREATE TABLE IF NOT EXISTS public.portal_migrations (
            migration_id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        const statements = [
            'CREATE INDEX IF NOT EXISTS portal_sessions_username_type ON public.portal_sessions (username, session_type)',
            'CREATE INDEX IF NOT EXISTS portal_users_created_at ON public.portal_users (created_at DESC)',
            'CREATE INDEX IF NOT EXISTS portal_users_organization_request ON public.portal_users (organization_request_id) WHERE organization_request_id IS NOT NULL',
            'CREATE INDEX IF NOT EXISTS portal_users_locked ON public.portal_users (locked_at DESC) WHERE account_locked',
            'CREATE INDEX IF NOT EXISTS portal_faculties_university_id ON public.portal_faculties (university_id)',
            'CREATE INDEX IF NOT EXISTS portal_departments_faculty_id ON public.portal_departments (faculty_id)',
            'CREATE INDEX IF NOT EXISTS portal_resources_active_lookup ON public.portal_resources (category, semester) WHERE active',
            'CREATE INDEX IF NOT EXISTS portal_auth_throttles_last_failure ON public.portal_auth_throttles (last_failure_at)',
            'CREATE INDEX IF NOT EXISTS portal_request_limits_window ON public.portal_request_limits (window_started_at)',
            'CREATE INDEX IF NOT EXISTS portal_blocked_devices_created ON public.portal_blocked_devices (created_at DESC)',
            'CREATE INDEX IF NOT EXISTS portal_notifications_unread ON public.portal_notifications (audience) WHERE read_at IS NULL',
            'CREATE INDEX IF NOT EXISTS portal_announcement_dismissals_user ON public.portal_announcement_dismissals (username)'
        ];
        for (const statement of statements) await client.query(statement);
        // The original CREATE TABLE had these checks, but databases made by older versions (ADD COLUMN) did not.
        await client.query(`DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_users_semester_range' AND conrelid = 'public.portal_users'::regclass) THEN
                ALTER TABLE public.portal_users ADD CONSTRAINT portal_users_semester_range
                    CHECK (current_semester IS NULL OR current_semester BETWEEN 1 AND 8) NOT VALID;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_users_gender_values' AND conrelid = 'public.portal_users'::regclass) THEN
                ALTER TABLE public.portal_users ADD CONSTRAINT portal_users_gender_values
                    CHECK (gender IS NULL OR gender IN ('female', 'male', 'other', 'prefer_not_to_say')) NOT VALID;
            END IF;
        END $$`);
        for (const table of PROTECTED_TABLES) {
            await client.query(`ALTER TABLE IF EXISTS public.${table} ENABLE ROW LEVEL SECURITY`);
        }
        await client.query(
            'INSERT INTO public.portal_migrations (migration_id) VALUES ($1) ON CONFLICT DO NOTHING',
            [PLATFORM_SCHEMA_VERSION]
        );
    }

    async function importLegacyRedisDatabase() {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('uovt-handle-redis-import-v1'))");

            const migration = await client.query(
                'SELECT 1 FROM portal_migrations WHERE migration_id = $1',
                [REDIS_IMPORT_ID]
            );
            if (migration.rowCount > 0) {
                await client.query('COMMIT');
                return;
            }

            const legacy = await redisCommand('GET', 'portal_database');
            const database = parseLegacyDatabase(legacy);
            const departmentResult = await client.query(
                `SELECT department.id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE UPPER(department.name) = 'BST'
                   AND LOWER(faculty.name) = 'engineering technology'
                   AND university.is_uovt = TRUE`
            );
            if (departmentResult.rowCount !== 1) {
                throw new Error('The BST department under UoVT Engineering Technology is missing. Run supabase/schema.sql before importing legacy resources.');
            }
            const bstDepartmentId = departmentResult.rows[0].id;
            for (const [category, semesters] of Object.entries(database)) {
                if (!['lectureVideo', 'pastPaper', 'lecturePresenNote', 'shortNote', 'studentHandbook', 'otherDocuments'].includes(category)) continue;
                for (const [semester, subjects] of Object.entries(semesters || {})) {
                    if (!/^[1-8]$/.test(semester) || !Array.isArray(subjects)) continue;
                    for (const subject of subjects) {
                        if (!subject || typeof subject.title !== 'string' || !Array.isArray(subject.links)) continue;
                        for (const link of subject.links) {
                            if (!isValidResourceLink(link)) continue;
                            const resourceResult = await client.query(
                                `INSERT INTO portal_resources
                                    (category, semester, subject_title, link_type, link_label, link_url, visible_to_all_departments)
                                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                                 ON CONFLICT DO NOTHING
                                 RETURNING id`,
                                [category, Number(semester), subject.title, link.type, link.label, link.url, false]
                            );
                            let resourceId = resourceResult.rows[0]?.id;
                            if (!resourceId) {
                                const existing = await client.query(
                                    `SELECT id FROM portal_resources
                                     WHERE category = $1 AND semester = $2
                                       AND LOWER(subject_title) = LOWER($3) AND link_url = $4`,
                                    [category, Number(semester), subject.title, link.url]
                                );
                                resourceId = existing.rows[0]?.id;
                            }
                            if (resourceId) {
                                await client.query(
                                    `INSERT INTO portal_resource_departments (resource_id, department_id)
                                     VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                                    [resourceId, bstDepartmentId]
                                );
                            }
                        }
                    }
                }
            }

            await client.query(
                'INSERT INTO portal_migrations (migration_id) VALUES ($1) ON CONFLICT DO NOTHING',
                [REDIS_IMPORT_ID]
            );
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    function getPortalDatabase(departmentId = null) {
        return memo('resources:' + departmentId, MEMO_SECONDS.resources, () => loadPortalDatabase(departmentId));
    }

    async function loadPortalDatabase(departmentId) {
        await ensureLegacyImport();
        const result = await getPool().query(
            `SELECT resource.id, resource.category, resource.semester, resource.subject_title,
                    resource.link_type, resource.link_label, resource.link_url
             FROM portal_resources AS resource
             JOIN portal_resource_categories AS category
               ON category.slug = resource.category AND category.active = TRUE
            WHERE resource.active = TRUE
              AND (resource.visible_to_all_departments = TRUE
               OR EXISTS (
                   SELECT 1
                   FROM portal_resource_departments AS access
                   WHERE access.resource_id = resource.id AND access.department_id = $1
               ))
             ORDER BY resource.category, resource.semester, LOWER(resource.subject_title), resource.id`,
            [departmentId]
        );
        const categories = await getResourceCategories();
        const database = Object.fromEntries(categories.map(category => [category.slug, {}]));
        for (const row of result.rows) {
            const semester = String(row.semester);
            const subjects = database[row.category][semester] ||= [];
            let subject = subjects.find(item => item.title.toLowerCase() === row.subject_title.toLowerCase());
            if (!subject) {
                subject = { title: row.subject_title, links: [] };
                subjects.push(subject);
            }
            subject.links.push({
                id: row.id,
                type: row.link_type,
                label: row.link_label,
                url: row.link_url
            });
        }

        return database;
    }

    async function rateResource(resourceId, username, helpful) {
        const result = await getPool().query(
            `INSERT INTO portal_resource_feedback (resource_id, username, helpful)
             SELECT $1, $2, $3
             WHERE EXISTS (SELECT 1 FROM portal_resources WHERE id = $1 AND active = TRUE)
             ON CONFLICT (resource_id, username)
             DO UPDATE SET helpful = EXCLUDED.helpful, updated_at = NOW()
             RETURNING resource_id, helpful`,
            [resourceId, username, helpful]
        );
        return result.rows[0] || null;
    }

    async function getResourceRating(resourceId) {
        const result = await getPool().query(
            `SELECT COUNT(*) FILTER (WHERE helpful) AS helpful,
                    COUNT(*) FILTER (WHERE NOT helpful) AS not_helpful,
                    COUNT(*) AS total
             FROM portal_resource_feedback WHERE resource_id = $1`,
            [resourceId]
        );
        return result.rows[0] || { helpful: '0', not_helpful: '0', total: '0' };
    }

    async function recordResourceClick(resourceId, username = null) {
        const result = await getPool().query(
            `INSERT INTO portal_resource_clicks (resource_id, username)
             SELECT resource.id, $2
             FROM portal_resources AS resource
             WHERE resource.id = $1 AND resource.active = TRUE
             RETURNING resource_id`,
            [resourceId, username]
        );
        return result.rows[0] || null;
    }

    async function getResourceAnalytics({ limit = 10, days = 30 } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT resource.id AS resource_id, resource.category, resource.semester,
                    resource.subject_title, resource.link_label, resource.link_url,
                    COUNT(click.id)::INT AS clicks,
                    COUNT(click.id) FILTER (WHERE click.clicked_at >= NOW() - INTERVAL '30 days')::INT AS recent_clicks
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_clicks AS click
               ON click.resource_id = resource.id
              AND click.clicked_at >= NOW() - ($2::INT * INTERVAL '1 day')
             GROUP BY resource.id
             ORDER BY clicks DESC, recent_clicks DESC, resource.id
             LIMIT $1`,
            [Math.min(Math.max(Number(limit) || 10, 1), 100), Math.min(Math.max(Number(days) || 30, 1), 365)]
        );
        return result.rows;
    }

    async function getStudentAnnouncements(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT announcement.id, announcement.severity, announcement.title, announcement.message,
                    announcement.created_at, announcement.expires_at
             FROM portal_announcements AS announcement
             WHERE announcement.active = TRUE
               AND announcement.starts_at <= NOW()
               AND (announcement.expires_at IS NULL OR announcement.expires_at > NOW())
               AND NOT EXISTS (
                   SELECT 1 FROM portal_announcement_dismissals AS dismissal
                   WHERE dismissal.announcement_id = announcement.id AND dismissal.username = $1
               )
             ORDER BY announcement.created_at DESC, announcement.id DESC
             LIMIT 10`,
            [username]
        );
        return result.rows;
    }

    async function getAdminAnnouncements({ includeInactive = true } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT id, severity, title, message, active, starts_at, expires_at, created_by, created_at
             FROM portal_announcements
             ${includeInactive ? '' : 'WHERE active = TRUE'}
             ORDER BY active DESC, created_at DESC, id DESC
             LIMIT 100`
        );
        return result.rows;
    }

    async function createAnnouncement({ severity = 'info', title, message, expiresAt = null, createdBy = null }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_announcements (severity, title, message, expires_at, created_by)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, severity, title, message, active, starts_at, expires_at, created_at`,
            [severity, String(title).trim().slice(0, 160), String(message).trim().slice(0, 2000), expiresAt || null, createdBy]
        );
        return result.rows[0] || null;
    }

    async function setAnnouncementActive(id, active) {
        const result = await getPool().query(
            'UPDATE portal_announcements SET active = $2 WHERE id = $1 RETURNING id, active',
            [id, active]
        );
        return result.rows[0] || null;
    }

    async function dismissAnnouncement(id, username) {
        const result = await getPool().query(
            `INSERT INTO portal_announcement_dismissals (announcement_id, username)
             SELECT $1, $2
             WHERE EXISTS (
                 SELECT 1 FROM portal_announcements
                 WHERE id = $1 AND active = TRUE
             )
             ON CONFLICT (announcement_id, username)
             DO UPDATE SET dismissed_at = NOW()
             RETURNING announcement_id`,
            [id, username]
        );
        return result.rows[0] || null;
    }

    async function getResourceCategories({ includeInactive = false } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT slug, label, icon, sort_order, active, system_category
             FROM portal_resource_categories
             ${includeInactive ? '' : 'WHERE active = TRUE'}
             ORDER BY sort_order, LOWER(label), slug`
        );
        return result.rows;
    }

    async function getStudentPins(username, departmentId) {
        const result = await getPool().query(
            `SELECT pin.resource_id, pin.created_at, resource.category, resource.semester,
                    resource.subject_title, resource.link_type, resource.link_label, resource.link_url,
                    category.label AS category_label, category.icon AS category_icon
             FROM portal_user_pins AS pin
             JOIN portal_resources AS resource ON resource.id = pin.resource_id AND resource.active = TRUE
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             WHERE pin.username = $1
               AND (resource.visible_to_all_departments = TRUE OR EXISTS (
                    SELECT 1 FROM portal_resource_departments AS access
                    WHERE access.resource_id = resource.id AND access.department_id = $2
               ))
             ORDER BY pin.created_at DESC
             LIMIT 5`,
            [username, departmentId]
        );
        return result.rows;
    }

    async function pinStudentResource(username, resourceId, departmentId) {
        const result = await getPool().query(
            `WITH allowed AS (
                SELECT resource.id
                FROM portal_resources AS resource
                WHERE resource.id = $2 AND resource.active = TRUE
                  AND (resource.visible_to_all_departments = TRUE OR EXISTS (
                    SELECT 1 FROM portal_resource_departments AS access
                    WHERE access.resource_id = resource.id AND access.department_id = $3
                  ))
            ), capacity AS (
                SELECT COUNT(*)::INT AS total FROM portal_user_pins WHERE username = $1
            )
            INSERT INTO portal_user_pins (username, resource_id)
            SELECT $1, allowed.id FROM allowed, capacity WHERE capacity.total < 5
            ON CONFLICT DO NOTHING
            RETURNING resource_id`,
            [username, resourceId, departmentId]
        );
        return result.rows[0] || null;
    }

    async function unpinStudentResource(username, resourceId) {
        const result = await getPool().query(
            'DELETE FROM portal_user_pins WHERE username = $1 AND resource_id = $2 RETURNING resource_id',
            [username, resourceId]
        );
        return result.rows[0] || null;
    }

    async function addResourceCategory(label, icon = '▤') {
        await ensurePlatformSchema();
        const cleanLabel = String(label || '').trim().replace(/\s+/g, ' ');
        const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
        if (!slug || cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const result = await getPool().query(
            `INSERT INTO portal_resource_categories (slug, label, icon, sort_order)
             VALUES ($1, $2, $3, COALESCE((SELECT MAX(sort_order) + 10 FROM portal_resource_categories), 10))
             ON CONFLICT (slug) DO NOTHING
             RETURNING slug, label, icon, sort_order, active, system_category`,
            [slug, cleanLabel, String(icon || '▤').slice(0, 4)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    async function updateResourceCategory(slug, label, icon) {
        const cleanLabel = String(label || '').trim().replace(/\s+/g, ' ');
        if (cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET label = $2, icon = $3
             WHERE slug = $1 AND active = TRUE
             RETURNING slug, label, icon, sort_order, active, system_category`,
            [slug, cleanLabel, String(icon || '▤').slice(0, 4)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    async function setResourceCategoryActive(slug, active) {
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET active = $2
             WHERE slug = $1 AND system_category = FALSE
             RETURNING slug`,
            [slug, active]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    async function saveResource(category, semester, resource, visibility) {
        await ensureLegacyImport();
        const departmentIds = validateVisibility(visibility);
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (!visibility.all) {
                const departments = await client.query(
                    `SELECT department.id
                     FROM portal_departments AS department
                     JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                     JOIN portal_universities AS university ON university.id = faculty.university_id
                     WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                       AND department.id = ANY($1::BIGINT[])`,
                    [departmentIds]
                );
                if (departments.rowCount !== departmentIds.length) {
                    throw new Error('One or more selected departments are not active.');
                }
            }
            const result = await client.query(
                `INSERT INTO portal_resources
                    (category, semester, subject_title, link_type, link_label, link_url, visible_to_all_departments)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (category, semester, (LOWER(subject_title)), link_url)
                 DO UPDATE SET
                    link_type = EXCLUDED.link_type,
                    link_label = EXCLUDED.link_label,
                       visible_to_all_departments = EXCLUDED.visible_to_all_departments,
                       active = TRUE
                 RETURNING id`,
                [
                    category, Number(semester), resource.title, resource.link.type,
                    resource.link.label, resource.link.url, visibility.all
                ]
            );
            const resourceId = result.rows[0].id;
            await client.query('DELETE FROM portal_resource_departments WHERE resource_id = $1', [resourceId]);
            if (!visibility.all) {
                for (const departmentId of departmentIds) {
                    await client.query(
                        `INSERT INTO portal_resource_departments (resource_id, department_id)
                         VALUES ($1, $2)`,
                        [resourceId, departmentId]
                    );
                }
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
        return true;
    }

    async function bulkSaveResources(entries, visibility) {
        const validEntries = Array.isArray(entries) ? entries : [];
        if (!validEntries.length || validEntries.length > 1000) return { imported: 0, failed: 0, errors: ['Import must contain between 1 and 1,000 rows.'] };
        let imported = 0;
        const errors = [];
        for (let index = 0; index < validEntries.length; index += 1) {
            const entry = validEntries[index];
            try {
                if (!entry || !entry.category || !/^[1-8]$/.test(String(entry.semester))
                    || !entry.title || !entry.link?.label || !entry.link?.url) {
                    throw new Error('Missing category, semester, title, label, or URL.');
                }
                await saveResource(entry.category, String(entry.semester), {
                    title: entry.title,
                    link: entry.link
                }, visibility);
                imported += 1;
            } catch (error) {
                errors.push(`Row ${index + 2}: ${error.message || 'could not be saved.'}`);
            }
        }
        return { imported, failed: errors.length, errors: errors.slice(0, 25) };
    }

    function getActiveDepartments() {
        return memo('departments', MEMO_SECONDS.departments, loadActiveDepartments);
    }

    async function loadActiveDepartments() {
        const result = await getPool().query(
            `SELECT department.id, department.name, faculty.name AS faculty,
                    university.id AS university_id, university.name AS university,
                    university.is_uovt
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
             ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name), department.id`
        );
        return result.rows;
    }

    function getSignupOrganizationOptions() {
        return memo('signup-options', MEMO_SECONDS.departments, loadSignupOrganizationOptions);
    }

    async function loadSignupOrganizationOptions() {
        const [universities, faculties, departments] = await Promise.all([
            getPool().query(
                `SELECT id, name, is_uovt
                 FROM portal_universities
                 WHERE active = TRUE
                 ORDER BY is_uovt DESC, LOWER(name)`
            ),
            getPool().query(
                `SELECT faculty.id, faculty.name, faculty.university_id
                 FROM portal_faculties AS faculty
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE faculty.active = TRUE AND university.active = TRUE
                 ORDER BY LOWER(faculty.name)`
            ),
            getPool().query(
                `SELECT department.id, department.name, department.faculty_id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 ORDER BY LOWER(department.name)`
            )
        ]);
        return {
            universities: universities.rows,
            faculties: faculties.rows,
            departments: departments.rows
        };
    }

    async function getPendingOrganizationRequests() {
        const result = await getPool().query(
            `SELECT request.id, request.university_name, request.faculty_name, request.department_name,
                    request.submitted_by, request.created_at,
                    COUNT(student.username)::INT AS student_count
             FROM portal_organization_requests AS request
             LEFT JOIN portal_users AS student ON student.organization_request_id = request.id
             WHERE request.status = 'pending'
             GROUP BY request.id
             ORDER BY request.created_at, request.id`
        );
        return result.rows;
    }

    async function getTranslations({
        language = 'si', sourceSearch = '', translationSearch = '', search = '',
        status = 'all', sort = 'alphabetical', limit = 25, offset = 0
    } = {}) {
        const values = [];
        const filters = [];
        const translatedValue = `COALESCE(NULLIF(phrase.translations ->> $1::text, ''),
            CASE WHEN $1 = 'en' THEN NULLIF(phrase.english_text, '')
                 WHEN $1 = 'si' THEN NULLIF(phrase.sinhala_text, '')
                 ELSE NULL END)`;
        const normalizedSourceSearch = (typeof sourceSearch === 'string' && sourceSearch
            ? sourceSearch
            : typeof search === 'string' ? search : '').trim().slice(0, 200);
        const normalizedTranslationSearch = (typeof translationSearch === 'string' ? translationSearch : '').trim().slice(0, 200);
        if (normalizedSourceSearch || normalizedTranslationSearch || status !== 'all') values.push(language);
        if (normalizedSourceSearch) {
            values.push(`%${normalizedSourceSearch}%`);
            filters.push(`phrase.source_text ILIKE $${values.length}::text`);
        }
        if (normalizedTranslationSearch) {
            values.push(`%${normalizedTranslationSearch}%`);
            filters.push(`(${translatedValue}) ILIKE $${values.length}::text`);
        }
        if (status === 'missing') filters.push(`${translatedValue} IS NULL`);
        if (status === 'translated') filters.push(`${translatedValue} IS NOT NULL`);
        filters.unshift(`phrase.source_text !~ U&'[\\0D80-\\0DFF]'`);
        const where = `WHERE ${filters.join(' AND ')}`;
        const count = await getPool().query(
            `SELECT COUNT(*)::INT AS total FROM portal_translations AS phrase ${where}`,
            values
        );
        const pageValues = [
            ...values,
            Math.min(Math.max(Number(limit) || 25, 1), 100),
            Math.max(Number(offset) || 0, 0)
        ];
        const orderBy = {
            alphabetical: 'LOWER(phrase.source_text), phrase.id',
            recent: 'phrase.updated_at DESC, phrase.id DESC',
            oldest: 'phrase.updated_at ASC, phrase.id ASC'
        }[sort] || 'LOWER(phrase.source_text), phrase.id';
        const result = await getPool().query(
            `SELECT phrase.id, phrase.source_text, phrase.english_text, phrase.sinhala_text,
                    phrase.combined_text, phrase.translations, phrase.updated_at
             FROM portal_translations AS phrase
             ${where}
             ORDER BY ${orderBy}
             LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
            pageValues
        );
        return {
            total: count.rows[0]?.total || 0,
            items: result.rows.map(row => ({
                ...row,
                translations: {
                    ...(row.translations || {}),
                    en: row.translations?.en || row.english_text || '',
                    si: row.translations?.si || row.sinhala_text || ''
                }
            }))
        };
    }

    async function getTranslationStats(language = 'si') {
        const translatedValue = `COALESCE(NULLIF(translations ->> $1::text, ''),
            CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                 WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                 ELSE NULL END)`;
        const result = await getPool().query(
            `SELECT COUNT(*)::INT AS total,
                    COUNT(*) FILTER (WHERE ${translatedValue} IS NOT NULL)::INT AS translated
             FROM portal_translations AS phrase
             WHERE phrase.source_text !~ U&'[\\0D80-\\0DFF]'`,
            [language]
        );
        const total = result.rows[0]?.total || 0;
        const translated = result.rows[0]?.translated || 0;
        return {
            total,
            translated,
            pending: Math.max(total - translated, 0),
            percentage: total ? Math.round((translated / total) * 100) : 0
        };
    }

    function getTranslationMap(locale = 'en') {
        return memo('translations:' + locale, MEMO_SECONDS.translations, () => loadTranslationMap(locale));
    }

    async function loadTranslationMap(locale) {
        const result = await getPool().query(
            `SELECT source_text,
                    COALESCE(NULLIF(translations ->> $1::text, ''),
                        CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                             WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                             ELSE NULL END) AS translated_text
             FROM portal_translations
             WHERE COALESCE(NULLIF(translations ->> $1::text, ''),
                    CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                         WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                         ELSE NULL END) IS NOT NULL`,
            [locale]
        );
        return result.rows;
    }

    async function getSiteLanguages({ includeDisabled = true } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT code, name, enabled, created_at, updated_at
             FROM portal_site_languages
             ${includeDisabled ? '' : 'WHERE enabled = TRUE'}
             ORDER BY CASE WHEN code = 'en' THEN 0 ELSE 1 END, LOWER(name), code`
        );
        return result.rows;
    }

    async function saveSiteLanguage({ code, name }, updatedBy) {
        const result = await getPool().query(
            `INSERT INTO portal_site_languages (code, name, enabled, updated_by)
             VALUES ($1, $2, TRUE, $3)
             ON CONFLICT (code) DO NOTHING
             RETURNING code`,
            [code, name, updatedBy]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function setSiteLanguageEnabled(code, enabled, updatedBy) {
        if (code === 'en' && !enabled) return false;
        const result = await getPool().query(
            `UPDATE portal_site_languages
             SET enabled = $2, updated_by = $3, updated_at = NOW()
             WHERE code = $1
             RETURNING code`,
            [code, enabled, updatedBy]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function saveTranslation({ sourceText, translations }, updatedBy) {
        const values = { en: sourceText, ...(translations || {}) };
        const hasSinhala = Object.prototype.hasOwnProperty.call(values, 'si');
        const result = await getPool().query(
            `INSERT INTO portal_translations
                (source_text, english_text, sinhala_text, combined_text, translations, updated_by)
             VALUES ($1, $1, CASE WHEN $4 THEN COALESCE($2::jsonb ->> 'si', '') ELSE '' END, '', $2::jsonb, $3)
             ON CONFLICT (LOWER(BTRIM(source_text)))
             DO UPDATE SET english_text = EXCLUDED.english_text,
                           sinhala_text = CASE WHEN $4 THEN EXCLUDED.sinhala_text ELSE portal_translations.sinhala_text END,
                           combined_text = CASE WHEN $4 THEN EXCLUDED.sinhala_text ELSE portal_translations.combined_text END,
                           translations = COALESCE(portal_translations.translations, '{}'::jsonb) || EXCLUDED.translations,
                           updated_by = EXCLUDED.updated_by,
                           updated_at = NOW()
             RETURNING id`,
            [sourceText, JSON.stringify(values), updatedBy, hasSinhala]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    async function deleteOtherStudentSessions(username, keepToken) {
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash <> $2`,
            [username, hashSessionToken(keepToken || '')]
        );
        return result.rowCount;
    }

    async function deleteTranslation(id) {
        const result = await getPool().query(
            'DELETE FROM portal_translations WHERE id = $1 RETURNING id',
            [id]
        );
        return result.rowCount === 1;
    }

    async function deleteTranslations(ids) {
        const uniqueIds = [...new Set((Array.isArray(ids) ? ids : [])
            .filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 100);
        if (!uniqueIds.length) return 0;
        const result = await getPool().query(
            'DELETE FROM portal_translations WHERE id = ANY($1::bigint[]) RETURNING id',
            [uniqueIds]
        );
        return result.rowCount;
    }

    async function reviewOrganizationRequest(id, approved, reviewedBy) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const requestResult = await client.query(
                `SELECT id, university_name, faculty_name, department_name
                 FROM portal_organization_requests
                 WHERE id = $1 AND status = 'pending'
                 FOR UPDATE`,
                [id]
            );
            if (!requestResult.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            const request = requestResult.rows[0];
            let universityId = null;
            let facultyId = null;
            let departmentId = null;
            if (approved) {
                universityId = await getOrCreateOrganizationId(
                    client,
                    'portal_universities',
                    null,
                    request.university_name
                );
                facultyId = await getOrCreateOrganizationId(
                    client,
                    'portal_faculties',
                    universityId,
                    request.faculty_name
                );
                departmentId = await getOrCreateOrganizationId(
                    client,
                    'portal_departments',
                    facultyId,
                    request.department_name
                );
                await client.query(
                    `UPDATE portal_users
                     SET university_id = university.id, university_name = university.name,
                         faculty = faculty.name, department_id = department.id,
                         department = department.name, organization_request_id = NULL
                     FROM portal_universities AS university,
                          portal_faculties AS faculty,
                          portal_departments AS department
                     WHERE portal_users.organization_request_id = $1
                       AND university.id = $2 AND faculty.id = $3 AND department.id = $4`,
                    [id, universityId, facultyId, departmentId]
                );
            }
            await client.query(
                `UPDATE portal_organization_requests
                 SET status = $2, resolved_university_id = $3, resolved_faculty_id = $4,
                     resolved_department_id = $5, reviewed_by = $6, reviewed_at = NOW()
                 WHERE id = $1`,
                [id, approved ? 'approved' : 'rejected', universityId, facultyId, departmentId, reviewedBy]
            );
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function getUniversities() {
        const result = await getPool().query(
            `SELECT university.id, university.name, university.is_uovt, university.active,
                    (SELECT COUNT(*) FROM portal_faculties AS faculty WHERE faculty.university_id = university.id) AS faculty_count,
                    (SELECT COUNT(*) FROM portal_users AS student WHERE student.university_id = university.id) AS student_count
             FROM portal_universities AS university
             ORDER BY university.is_uovt DESC, university.active DESC, LOWER(university.name)`
        );
        return result.rows;
    }

    async function addUniversity(name) {
        const result = await getPool().query(
            `INSERT INTO portal_universities (name)
             VALUES ($1) ON CONFLICT DO NOTHING RETURNING id`,
            [name]
        );
        return result.rowCount === 1;
    }

    async function setUniversityActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_universities
             SET active = $2
             WHERE id = $1 AND (is_uovt = FALSE OR $2 = TRUE)
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteUniversity(id) {
        const result = await getPool().query(
            `DELETE FROM portal_universities AS university
             WHERE university.id = $1 AND university.is_uovt = FALSE
               AND NOT EXISTS (SELECT 1 FROM portal_faculties AS faculty WHERE faculty.university_id = university.id)
               AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE student.university_id = university.id)
             RETURNING id`,
            [id]
        );
        return result.rowCount === 1;
    }

    async function getDepartments() {
        const result = await getPool().query(
            `SELECT department.id, department.name, department.active, department.faculty_id,
                    faculty.name AS faculty, faculty.active AS faculty_active, faculty.university_id,
                    university.name AS university, university.active AS university_active,
                    university.is_uovt,
                    (SELECT COUNT(*) FROM portal_users AS student WHERE student.department_id = department.id) AS student_count,
                    (SELECT COUNT(*) FROM portal_resource_departments AS access WHERE access.department_id = department.id) AS resource_count
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             ORDER BY university.is_uovt DESC, university.active DESC, LOWER(university.name),
                      faculty.active DESC, LOWER(faculty.name), department.active DESC, LOWER(department.name)`
        );
        return result.rows;
    }

    async function getFaculties() {
        const result = await getPool().query(
            `SELECT faculty.id, faculty.name, faculty.active, faculty.university_id,
                    university.name AS university, university.active AS university_active, university.is_uovt,
                    (SELECT COUNT(*) FROM portal_departments AS department WHERE department.faculty_id = faculty.id) AS department_count
             FROM portal_faculties AS faculty
             JOIN portal_universities AS university ON university.id = faculty.university_id
             ORDER BY university.is_uovt DESC, university.active DESC, LOWER(university.name),
                      faculty.active DESC, LOWER(faculty.name)`
        );
        return result.rows;
    }

    async function addFaculty(name, universityId) {
        const result = await getPool().query(
            `INSERT INTO portal_faculties (name, university_id)
             SELECT $1, university.id
             FROM portal_universities AS university
             WHERE university.id = $2 AND university.active = TRUE
             ON CONFLICT DO NOTHING RETURNING id`,
            [name, universityId]
        );
        return result.rowCount === 1;
    }

    async function setFacultyActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_faculties
             SET active = $2
             WHERE id = $1
               AND EXISTS (SELECT 1 FROM portal_universities AS university
                           WHERE university.id = portal_faculties.university_id AND university.active = TRUE)
               AND ($2 = TRUE OR EXISTS (
                    SELECT 1
                    FROM portal_faculties AS other_faculty
                    JOIN portal_universities AS university ON university.id = other_faculty.university_id
                    WHERE other_faculty.id <> $1
                      AND other_faculty.active = TRUE
                      AND university.active = TRUE
               ))
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteFaculty(id) {
        const result = await getPool().query(
            `DELETE FROM portal_faculties AS faculty
             WHERE faculty.id = $1
               AND NOT EXISTS (SELECT 1 FROM portal_departments AS department WHERE department.faculty_id = faculty.id)
             RETURNING id`,
            [id]
        );
        return result.rowCount === 1;
    }

    async function addDepartment(name, facultyId) {
        const result = await getPool().query(
            `INSERT INTO portal_departments (name, faculty_id)
             SELECT $1, faculty.id
             FROM portal_faculties AS faculty
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE faculty.id = $2 AND faculty.active = TRUE AND university.active = TRUE
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [name, facultyId]
        );
        return result.rowCount === 1;
    }

    async function setDepartmentActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_departments
             SET active = $2
             WHERE id = $1
               AND EXISTS (SELECT 1 FROM portal_faculties AS faculty
                           JOIN portal_universities AS university ON university.id = faculty.university_id
                           WHERE faculty.id = portal_departments.faculty_id
                             AND faculty.active = TRUE AND university.active = TRUE)
               AND ($2 = TRUE OR EXISTS (
                    SELECT 1
                    FROM portal_departments AS other_department
                    JOIN portal_faculties AS faculty ON faculty.id = other_department.faculty_id
                    JOIN portal_universities AS university ON university.id = faculty.university_id
                    WHERE other_department.id <> $1
                      AND other_department.active = TRUE
                      AND faculty.active = TRUE
                      AND university.active = TRUE
               ))
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteDepartment(id) {
        const result = await getPool().query(
            `DELETE FROM portal_departments AS department
             WHERE department.id = $1
               AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE student.department_id = department.id)
               AND NOT EXISTS (SELECT 1 FROM portal_resource_departments AS access WHERE access.department_id = department.id)
             RETURNING id`,
            [id]
        );
        return result.rowCount === 1;
    }

    async function getAdminResources() {
        const result = await getPool().query(
            `SELECT resource.id, resource.category, resource.semester, resource.subject_title,
                    resource.link_type, resource.link_label, resource.link_url,
                    resource.visible_to_all_departments, resource.active,
                    COALESCE(
                        ARRAY_AGG(department.id ORDER BY LOWER(department.name))
                            FILTER (WHERE department.id IS NOT NULL),
                        ARRAY[]::BIGINT[]
                    ) AS department_ids,
                    COALESCE(
                        ARRAY_AGG(university.name || ' → ' || faculty.name || ' → ' || department.name
                                  ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name))
                            FILTER (WHERE department.id IS NOT NULL),
                        ARRAY[]::TEXT[]
                    ) AS department_names
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
             LEFT JOIN portal_departments AS department ON department.id = access.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
             GROUP BY resource.id
             ORDER BY resource.category, resource.semester, LOWER(resource.subject_title), resource.id`
        );
        return result.rows;
    }

    async function updateResourceDetails(resourceId, { subjectTitle, linkType, linkLabel, linkUrl }) {
        const result = await getPool().query(
            `UPDATE portal_resources
             SET subject_title = $2, link_type = $3, link_label = $4, link_url = $5
             WHERE id = $1
             RETURNING id`,
            [resourceId, subjectTitle, linkType, linkLabel, linkUrl]
        );
        return result.rowCount === 1;
    }

    async function setResourceActive(resourceId, active) {
        const result = await getPool().query(
            `UPDATE portal_resources
             SET active = $2
             WHERE id = $1
             RETURNING id`,
            [resourceId, active]
        );
        return result.rowCount === 1;
    }

    async function deleteResource(resourceId) {
        const result = await getPool().query(
            `DELETE FROM portal_resources
             WHERE id = $1
             RETURNING id`,
            [resourceId]
        );
        return result.rowCount === 1;
    }

    async function getAdminDashboardStats() {
        await ensurePlatformSchema();
        const [
            totals,
            universities,
            departments,
            faculties,
            registrations,
            analytics
        ] = await Promise.all([
            getPool().query(
                `SELECT COUNT(*)::INT AS total_users,
                        COUNT(*) FILTER (WHERE university.is_uovt = TRUE)::INT AS uovt_users,
                        COUNT(*) FILTER (WHERE university.is_uovt = FALSE)::INT AS other_university_users,
                        COUNT(*) FILTER (WHERE student.account_active = TRUE)::INT AS active_users,
                        COUNT(*) FILTER (WHERE student.account_active = FALSE)::INT AS disabled_users,
                        COUNT(*) FILTER (WHERE student.email_verified = TRUE)::INT AS verified_users,
                        COUNT(*) FILTER (WHERE student.email_verified = FALSE)::INT AS unverified_users,
                        COUNT(*) FILTER (WHERE student.account_approved = FALSE AND student.account_locked = FALSE)::INT AS pending_account_approvals,
                        COUNT(*) FILTER (WHERE student.account_locked = TRUE)::INT AS locked_users,
                        COUNT(*) FILTER (WHERE student.organization_request_id IS NOT NULL)::INT AS pending_organization_users,
                        COUNT(*) FILTER (WHERE student.created_at >= NOW() - INTERVAL '30 days')::INT AS new_users_30_days,
                        COUNT(*) FILTER (WHERE student.created_at >= NOW() - INTERVAL '7 days')::INT AS new_users_7_days,
                        (SELECT COUNT(*)::INT FROM portal_universities WHERE active = TRUE) AS active_universities,
                        (SELECT COUNT(*)::INT
                         FROM portal_faculties AS faculty
                         JOIN portal_universities AS university ON university.id = faculty.university_id
                         WHERE faculty.active = TRUE AND university.active = TRUE) AS active_faculties,
                        (SELECT COUNT(*)::INT
                         FROM portal_departments AS department
                         JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                         JOIN portal_universities AS university ON university.id = faculty.university_id
                         WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE) AS active_departments,
                        (SELECT COUNT(*)::INT FROM portal_resources) AS total_resources
                 FROM portal_users AS student
                 LEFT JOIN portal_universities AS university ON university.id = student.university_id`
            ),
            getPool().query(
                `SELECT university.id, university.name, university.is_uovt, university.active,
                       COUNT(student.username)::INT AS user_count
                FROM portal_universities AS university
                LEFT JOIN portal_users AS student ON student.university_id = university.id
                 GROUP BY university.id
                 ORDER BY user_count DESC, LOWER(university.name)`
            ),
            getPool().query(
                `SELECT department.id, department.name, faculty.name AS faculty,
                        university.name AS university, COUNT(student.username)::INT AS user_count
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 LEFT JOIN portal_users AS student ON student.department_id = department.id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 GROUP BY department.id, faculty.name, university.name
                 ORDER BY user_count DESC, LOWER(department.name)
                 LIMIT 15`
            ),
            getPool().query(
                `SELECT faculty.id, faculty.name, university.name AS university,
                        COUNT(student.username)::INT AS user_count
                 FROM portal_faculties AS faculty
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 LEFT JOIN portal_departments AS department ON department.faculty_id = faculty.id
                 LEFT JOIN portal_users AS student ON student.department_id = department.id
                 WHERE faculty.active = TRUE AND university.active = TRUE
                 GROUP BY faculty.id, university.name
                 ORDER BY user_count DESC, LOWER(faculty.name)
                 LIMIT 12`
            ),
            getPool().query(
                `SELECT TO_CHAR(day::DATE, 'YYYY-MM-DD') AS date,
                        COUNT(student.username)::INT AS user_count
                 FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS day
                 LEFT JOIN portal_users AS student ON student.created_at::DATE = day::DATE
                 GROUP BY day
                 ORDER BY day`
            ),
            getResourceAnalytics({ limit: 10, days: 30 })
        ]);
        return {
            totals: totals.rows[0],
            universities: universities.rows,
            departments: departments.rows,
            faculties: faculties.rows,
            registrations: registrations.rows,
            analytics
        };
    }

    async function getSystemSettings() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT setting_key, setting_value FROM portal_system_settings'
        );
        const settings = {
            emailVerificationRequired: true,
            maintenanceMode: false,
            maintenanceMessage: 'Student Learning Space is temporarily unavailable while we carry out maintenance. Please check back soon.',
            requireAdminApproval: false,
            adminUserLimit: 0,
            developerUserLimit: 0
            ,featureRegistrations: true
            ,featureSubmissions: true
            ,featureResourceDownloads: true
            ,supportBotEnabled: true
            ,rateLimitApi: 120
            ,rateLimitWindowSeconds: 60
        };
        for (const row of result.rows) {
            if (row.setting_key === 'email_verification_required') {
                settings.emailVerificationRequired = row.setting_value === 'true';
            } else if (row.setting_key === 'maintenance_mode') {
                settings.maintenanceMode = row.setting_value === 'true';
            } else if (row.setting_key === 'maintenance_message') {
                settings.maintenanceMessage = row.setting_value;
            } else if (row.setting_key === 'require_admin_approval') {
                settings.requireAdminApproval = row.setting_value === 'true';
            } else if (row.setting_key === 'admin_user_limit') {
                settings.adminUserLimit = Number(row.setting_value) || 0;
            } else if (row.setting_key === 'developer_user_limit') {
                settings.developerUserLimit = Number(row.setting_value) || 0;
            } else if (row.setting_key === 'feature_registrations') {
                settings.featureRegistrations = row.setting_value !== 'false';
            } else if (row.setting_key === 'feature_submissions') {
                settings.featureSubmissions = row.setting_value !== 'false';
            } else if (row.setting_key === 'feature_resource_downloads') {
                settings.featureResourceDownloads = row.setting_value !== 'false';
            } else if (row.setting_key === 'support_bot_enabled') {
                settings.supportBotEnabled = row.setting_value !== 'false';
            } else if (row.setting_key === 'rate_limit_api') {
                settings.rateLimitApi = Math.min(Math.max(Number(row.setting_value) || 120, 10), 10000);
            } else if (row.setting_key === 'rate_limit_window_seconds') {
                settings.rateLimitWindowSeconds = Math.min(Math.max(Number(row.setting_value) || 60, 10), 3600);
            }

        }
        return settings;
    }

    async function pingDatabase() {
        await getPool().query('SELECT 1');
    }

    async function updateSystemSettings(settings, updatedBy) {
        await ensurePlatformSchema();
        const values = [
            ...(typeof settings.emailVerificationRequired === 'boolean'
                ? [['email_verification_required', String(settings.emailVerificationRequired)]] : []),
            ...(typeof settings.maintenanceMode === 'boolean'
                ? [['maintenance_mode', String(settings.maintenanceMode)]] : []),
            ...(typeof settings.maintenanceMessage === 'string'
                ? [['maintenance_message', settings.maintenanceMessage]] : []),
            ...(typeof settings.requireAdminApproval === 'boolean'
                ? [['require_admin_approval', String(settings.requireAdminApproval)]] : []),
            ...(typeof settings.featureRegistrations === 'boolean'
                ? [['feature_registrations', String(settings.featureRegistrations)]] : []),
            ...(typeof settings.featureSubmissions === 'boolean'
                ? [['feature_submissions', String(settings.featureSubmissions)]] : []),
            ...(typeof settings.featureResourceDownloads === 'boolean'
                ? [['feature_resource_downloads', String(settings.featureResourceDownloads)]] : []),
            ...(typeof settings.supportBotEnabled === 'boolean'
                ? [['support_bot_enabled', String(settings.supportBotEnabled)]] : []),
            ...(Number.isInteger(Number(settings.rateLimitApi))
                ? [['rate_limit_api', String(Math.min(Math.max(Number(settings.rateLimitApi), 10), 10000))]] : []),
            ...(Number.isInteger(Number(settings.rateLimitWindowSeconds))
                ? [['rate_limit_window_seconds', String(Math.min(Math.max(Number(settings.rateLimitWindowSeconds), 10), 3600))]] : [])
        ];
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            for (const [key, value] of values) {
                await client.query(
                    `INSERT INTO portal_system_settings (setting_key, setting_value, updated_by)
                     VALUES ($1, $2, $3)
                     ON CONFLICT (setting_key) DO UPDATE
                     SET setting_value = EXCLUDED.setting_value,
                         updated_by = EXCLUDED.updated_by,
                         updated_at = NOW()`,
                    [key, value, updatedBy]
                );
            }
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    function normalizeLimit(limit) {
        const value = Number(limit);
        if (!Number.isInteger(value) || value < 0 || value > 10000000) {
            throw new TypeError('The account limit must be a whole number from 0 to 10,000,000 (0 means no limit).');
        }
        return value;
    }

    async function updateAdminUserLimit(limit, updatedBy) {
        await ensurePlatformSchema();
        const value = normalizeLimit(limit);
        const settings = await getSystemSettings();
        if (settings.developerUserLimit > 0) {
            const error = new Error('The developer-enforced account limit can only be changed by a developer.');
            error.code = 'PORTAL_DEVELOPER_LIMIT_LOCKED';
            throw error;
        }
        await saveSystemSetting('admin_user_limit', String(value), updatedBy);
        await recordSecurityEvent({
            eventType: 'admin_limit_changed', actor: updatedBy,
            detail: `Admin set the student account limit to ${value || 'unlimited'}.`
        });
        await createNotification({
            audience: 'developer', kind: 'limit-changed', severity: 'info',
            title: 'Admin changed the account limit',
            message: `${updatedBy} set the student account limit to ${value || 'unlimited'}.`
        });
    }

    async function updateDeveloperUserLimit(limit, updatedBy) {
        await ensurePlatformSchema();
        const value = normalizeLimit(limit);
        await saveSystemSetting('developer_user_limit', String(value), updatedBy);
        await recordSecurityEvent({
            eventType: 'developer_limit_changed', actor: updatedBy,
            detail: `Developer set the enforced student account limit to ${value || 'unlimited'}.`
        });
        await createNotification({
            audience: 'admin', kind: 'limit-changed', severity: value ? 'warning' : 'info',
            title: value ? 'Account limit set by the developer' : 'Developer account limit removed',
            message: value
                ? `The developer limited the platform to ${value} student accounts. Admins cannot change this limit.`
                : 'The developer removed the enforced account limit. You can set your own limit again.'
        });
    }

    async function getUserCapacity() {
        await ensurePlatformSchema();
        const [settings, count] = await Promise.all([
            getSystemSettings(),
            getPool().query('SELECT COUNT(*)::INT AS total FROM portal_users')
        ]);
        const positive = [settings.developerUserLimit, settings.adminUserLimit].filter(value => value > 0);
        const effectiveLimit = positive.length ? Math.min(...positive) : 0;
        return {
            total: count.rows[0].total,
            adminLimit: settings.adminUserLimit,
            developerLimit: settings.developerUserLimit,
            effectiveLimit,
            lockedByDeveloper: settings.developerUserLimit > 0,
            remaining: effectiveLimit ? Math.max(0, effectiveLimit - count.rows[0].total) : null
        };
    }

    // ---- Notifications and security audit trail ----
    async function createNotification({ audience, kind, severity = 'info', title, message, dedupeKey = null }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_notifications (audience, kind, severity, title, message, dedupe_key)
             SELECT $1, $2, $3, $4, $5, $6
             WHERE $6::TEXT IS NULL OR NOT EXISTS (
                 SELECT 1 FROM portal_notifications
                 WHERE audience = $1 AND dedupe_key = $6 AND read_at IS NULL
             )
             RETURNING id`,
            [audience, kind, severity, String(title).slice(0, 200), String(message).slice(0, 1000), dedupeKey]
        );
        return result.rowCount === 1;
    }

    async function getNotifications(audience, { limit = 50, unreadOnly = false } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT id, kind, severity, title, message, created_at, read_at
             FROM portal_notifications
             WHERE audience = $1 AND ($2 = FALSE OR read_at IS NULL)
             ORDER BY created_at DESC, id DESC LIMIT $3`,
            [audience, unreadOnly, Math.min(Math.max(Number(limit) || 50, 1), 200)]
        );
        return result.rows;
    }

    async function countUnreadNotifications(audience) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT COUNT(*)::INT AS total FROM portal_notifications WHERE audience = $1 AND read_at IS NULL',
            [audience]
        );
        return result.rows[0].total;
    }

    async function markNotificationsRead(audience, ids = null) {
        await ensurePlatformSchema();
        if (Array.isArray(ids) && ids.length) {
            await getPool().query(
                `UPDATE portal_notifications SET read_at = NOW()
                 WHERE audience = $1 AND read_at IS NULL AND id = ANY($2::BIGINT[])`,
                [audience, ids.map(Number).filter(Number.isSafeInteger)]
            );
        } else {
            await getPool().query(
                'UPDATE portal_notifications SET read_at = NOW() WHERE audience = $1 AND read_at IS NULL',
                [audience]
            );
        }
        // Keep the free-tier database small: drop read notifications older than 60 days.
        await getPool().query(
            "DELETE FROM portal_notifications WHERE read_at IS NOT NULL AND read_at < NOW() - INTERVAL '60 days'"
        );
    }

    async function listWorkspaceMessages({ after = 0, limit = 100 } = {}) {
        await ensurePlatformSchema();
        const cursor = Number(after);
        const count = Math.min(Math.max(Number(limit) || 100, 1), 100);
        const result = await getPool().query(
            `SELECT id, sender_role, sender_name, body, created_at
             FROM (
                 SELECT id, sender_role, sender_name, body, created_at
                 FROM portal_workspace_messages
                 WHERE id > $1
                 ORDER BY id DESC
                 LIMIT $2
             ) AS recent
             ORDER BY id ASC`,
            [Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0, count]
        );
        return result.rows;
    }

    async function countUnreadWorkspaceMessages(role) {
        if (!['admin', 'developer'].includes(role)) throw new TypeError('Choose a valid workspace role.');
        await ensurePlatformSchema();
        const readColumn = role === 'admin' ? 'admin_read_at' : 'developer_read_at';
        const result = await getPool().query(
            `SELECT COUNT(*)::INT AS total FROM portal_workspace_messages
             WHERE sender_role <> $1 AND ${readColumn} IS NULL`,
            [role]
        );
        return result.rows[0].total;
    }

    async function markWorkspaceMessagesRead(role, throughId) {
        if (!['admin', 'developer'].includes(role)) throw new TypeError('Choose a valid workspace role.');
        const cursor = Number(throughId);
        if (!Number.isSafeInteger(cursor) || cursor < 1) return 0;
        await ensurePlatformSchema();
        const readColumn = role === 'admin' ? 'admin_read_at' : 'developer_read_at';
        const result = await getPool().query(
            `UPDATE portal_workspace_messages SET ${readColumn} = NOW()
             WHERE sender_role <> $1 AND ${readColumn} IS NULL AND id <= $2`,
            [role, cursor]
        );
        return result.rowCount;
    }

    async function addWorkspaceMessage({ senderRole, senderName, body }) {
        if (!['admin', 'developer'].includes(senderRole)) throw new TypeError('Choose a valid workspace role.');
        const name = String(senderName ?? '').trim().slice(0, 120);
        const message = typeof body === 'string' ? body.trim() : '';
        if (!name || !message || message.length > 2000) throw new TypeError('Messages must contain 1 to 2,000 characters.');
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_workspace_messages (sender_role, sender_name, body)
             VALUES ($1, $2, $3)
             RETURNING id, sender_role, sender_name, body, created_at`,
            [senderRole, name, message]
        );
        return result.rows[0];
    }

    async function recordSecurityEvent({ eventType, severity = 'info', actor = null, subject = null, deviceHash = null, detail = null }) {
        try {
            await ensurePlatformSchema();
            await getPool().query(
                `INSERT INTO portal_security_events (event_type, severity, actor, subject, device_hash, detail)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [eventType, severity, actor, subject, deviceHash, detail ? String(detail).slice(0, 500) : null]
            );
            if (Math.random() < 0.02) {
                await getPool().query(
                    "DELETE FROM portal_security_events WHERE created_at < NOW() - INTERVAL '90 days'"
                );
            }
        } catch (error) {
            // An audit-log failure must never break a login or an admin action.
            console.error('Security event could not be recorded:', error.code || error.message);
        }
    }

    async function getSecurityEvents(limit = 100, filters = {}) {
        await ensurePlatformSchema();
        const clauses = [];
        const values = [];
        const add = (sql, value) => { values.push(value); clauses.push(sql.replace('?', '$' + values.length)); };
        if (filters.actor) {
            const actor = `%${String(filters.actor).slice(0, 100)}%`;
            values.push(actor, actor);
            clauses.push(`(COALESCE(actor, '') ILIKE $${values.length - 1} OR COALESCE(subject, '') ILIKE $${values.length})`);
        }
        if (filters.eventType) add('event_type = ?', String(filters.eventType).slice(0, 100));
        if (filters.severity) add('severity = ?', String(filters.severity));
        if (filters.from && !Number.isNaN(new Date(filters.from).getTime())) add('created_at >= ?', new Date(filters.from).toISOString());
        if (filters.to && !Number.isNaN(new Date(filters.to).getTime())) add('created_at < ?', new Date(filters.to).toISOString());
        const result = await getPool().query(
            `SELECT id, event_type, severity, actor, subject, device_hash, detail, created_at
             FROM portal_security_events ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
             ORDER BY created_at DESC, id DESC LIMIT $${values.length + 1}`,
            [...values, Math.min(Math.max(Number(limit) || 100, 1), 500)]
        );
        return result.rows;
    }

    async function exportTable(table, { limit = 10000 } = {}) {
        await ensurePlatformSchema();
        const allowed = new Set([
            'portal_users', 'portal_resources', 'portal_sessions', 'portal_system_settings',
            'portal_security_events', 'portal_resource_clicks', 'portal_notifications',
            'portal_request_limits', 'portal_auth_throttles'
        ]);
        if (!allowed.has(table)) {
            const error = new Error('That table is not available for export.');
            error.code = 'PORTAL_EXPORT_TABLE_REJECTED';
            throw error;
        }
        const result = await getPool().query(`SELECT * FROM ${table} LIMIT $1`, [Math.min(Math.max(Number(limit) || 10000, 1), 10000)]);
        const columns = result.fields.map(field => field.name);
        return { columns, rows: maskRows(columns, result.rows.map(row => Object.fromEntries(columns.map(column => [column, row[column]])))) };
    }

    async function saveSystemSetting(key, value, updatedBy) {
        await ensurePlatformSchema();
        await getPool().query(
            `INSERT INTO portal_system_settings (setting_key, setting_value, updated_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (setting_key) DO UPDATE
             SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [key, value, updatedBy]
        );
    }

    async function getDatabaseMetrics() {
        await ensurePlatformSchema();
        const [summary, tables] = await Promise.all([
            getPool().query(
                `SELECT current_database() AS database_name,
                        version() AS server_version,
                        pg_database_size(current_database())::BIGINT AS database_size_bytes,
                        pg_size_pretty(pg_database_size(current_database())) AS database_size_pretty,
                        (SELECT setting::INT FROM pg_settings WHERE name = 'max_connections') AS max_connections,
                        (SELECT COUNT(*)::INT FROM pg_stat_activity WHERE datname = current_database()) AS current_connections,
                        EXTRACT(EPOCH FROM (NOW() - pg_postmaster_start_time()))::BIGINT AS uptime_seconds,
                        (SELECT COUNT(*)::INT FROM portal_users) AS account_count,
                        (SELECT COUNT(*)::INT FROM portal_resources) AS resource_count,
                        (SELECT COUNT(*)::INT FROM portal_sessions WHERE expires_at > NOW()) AS active_session_count,
                        (SELECT COUNT(*)::INT FROM pg_tables WHERE schemaname = 'public') AS public_table_count,
                        COALESCE((SELECT SUM(pg_total_relation_size(c.oid))::BIGINT
                                  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                                  WHERE n.nspname = 'public' AND c.relname IN
                                    ('portal_users', 'portal_sessions', 'portal_email_verifications',
                                     'portal_password_resets', 'portal_auth_throttles', 'portal_request_limits')), 0) AS per_user_bytes`
            ),
            getPool().query(
                `SELECT c.relname AS table_name,
                        pg_total_relation_size(c.oid)::BIGINT AS total_bytes,
                        COALESCE(s.n_live_tup, 0)::BIGINT AS estimated_rows
                 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
                 WHERE n.nspname = 'public' AND c.relkind = 'r'
                 ORDER BY total_bytes DESC LIMIT 15`
            )
        ]);
        return { ...summary.rows[0], tables: tables.rows };
    }

    async function consumeRequestLimit(scope, identityHash, maximum, windowSeconds) {
        await ensurePlatformSchema();
        if (Math.random() < 0.02) {
            // Housekeeping so request counters and old failure records never fill the free-tier database.
            await getPool().query("DELETE FROM portal_request_limits WHERE window_started_at < NOW() - INTERVAL '1 day'");
            await getPool().query(
                "DELETE FROM portal_auth_throttles WHERE last_failure_at < NOW() - INTERVAL '7 days' AND (blocked_until IS NULL OR blocked_until < NOW())"
            );
        }
        const result = await getPool().query(
            `INSERT INTO portal_request_limits (identity_hash, scope, window_started_at, request_count)
             VALUES ($1, $2, NOW(), 1)
             ON CONFLICT (identity_hash, scope) DO UPDATE
             SET window_started_at = CASE
                     WHEN portal_request_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN NOW()
                     ELSE portal_request_limits.window_started_at
                 END,
                 request_count = CASE
                     WHEN portal_request_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN 1
                     ELSE portal_request_limits.request_count + 1
                 END
             RETURNING request_count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (
                 window_started_at + ($3 * INTERVAL '1 second') - NOW()
             )))::INT) AS retry_after`,
            [identityHash, scope, windowSeconds]
        );
        const row = result.rows[0];
    
    return {
            allowed: row.request_count <= maximum,
            retryAfter: row.retry_after
        };
    }

    async function getAuthThrottle(identityHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT failure_count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (blocked_until - NOW())))::INT) AS retry_after
             FROM portal_auth_throttles
             WHERE identity_hash = $1 AND blocked_until > NOW()`,
            [identityHash]
        );
        return result.rows[0] || null;
    }

    async function recordAuthFailure(scope, identityHash, threshold = 5) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_auth_throttles (identity_hash, scope, failure_count)
             VALUES ($1, $2, 1)
             ON CONFLICT (identity_hash) DO UPDATE
             SET scope = EXCLUDED.scope,
                 failure_count = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN 1
                     ELSE portal_auth_throttles.failure_count + 1
                 END,
                 first_failure_at = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN NOW()
                     ELSE portal_auth_throttles.first_failure_at
                 END,
                 blocked_until = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN NULL
                     WHEN portal_auth_throttles.failure_count + 1 < $3::INT THEN portal_auth_throttles.blocked_until
                     ELSE NOW() + LEAST(
                         86400,
                         (300 * POWER(2, LEAST(portal_auth_throttles.failure_count + 1 - $3::INT, 8)))::INT
                     ) * INTERVAL '1 second'
                 END,
                 last_failure_at = NOW()
             RETURNING failure_count,
                       GREATEST(0, CEIL(EXTRACT(EPOCH FROM (blocked_until - NOW())))::INT) AS retry_after`,
            [identityHash, scope, Math.max(1, Math.floor(threshold))]
        );
        return result.rows[0];
    }

    async function clearAuthThrottles(identityHashes) {
        if (!identityHashes.length) return;
        await ensurePlatformSchema();
        await getPool().query(
            'DELETE FROM portal_auth_throttles WHERE identity_hash = ANY($1::TEXT[])',
            [identityHashes]
        );
    }

    async function getSecurityOverview() {
        await ensurePlatformSchema();
        const [throttles, blocks, locked] = await Promise.all([
            getPool().query(
                `SELECT identity_hash, scope, failure_count, last_failure_at,
                        GREATEST(0, CEIL(EXTRACT(EPOCH FROM (blocked_until - NOW())))::INT) AS retry_after
                 FROM portal_auth_throttles
                 WHERE failure_count > 0
                 ORDER BY last_failure_at DESC LIMIT 100`
            ),
            getPool().query(
                `SELECT device_hash, reason, blocked_by, created_at, auto_blocked, last_username
                 FROM portal_blocked_devices ORDER BY created_at DESC LIMIT 200`
            ),
            getPool().query(
                `SELECT username, university_email, locked_at, lock_reason, failed_login_count, locked_device_hash
                 FROM portal_users WHERE account_locked = TRUE
                 ORDER BY locked_at DESC NULLS LAST LIMIT 200`
            )
        ]);
        return { throttles: throttles.rows, blockedDevices: blocks.rows, lockedAccounts: locked.rows };
    }

    // Hacker hall: who triggered the hacker trap (lib/hacker-trap.js). Uses the existing security events table.
    async function getTrapHall(days = 30) {
        await ensurePlatformSchema();
        const d = Math.min(90, Math.max(1, Math.floor(Number(days)) || 30));
        const where = "event_type = 'trap_hit' AND created_at > NOW() - ($1::INT * INTERVAL '1 day')";
        const [sources, paths, totals] = await Promise.all([
            getPool().query(
                `SELECT subject AS source, COUNT(*)::INT AS hits, COUNT(DISTINCT device_hash)::INT AS devices,
                        MIN(created_at) AS first_seen, MAX(created_at) AS last_seen,
                        (ARRAY_AGG(detail ORDER BY created_at DESC))[1:4] AS samples,
                        (ARRAY_AGG(device_hash ORDER BY created_at DESC))[1] AS last_device
                 FROM portal_security_events WHERE ${where} GROUP BY subject ORDER BY hits DESC, last_seen DESC LIMIT 50`, [d]),
            getPool().query(
                `SELECT split_part(detail, ' ', 2) AS path, COUNT(*)::INT AS hits FROM portal_security_events
                 WHERE ${where} GROUP BY 1 ORDER BY hits DESC, path LIMIT 15`, [d]),
            getPool().query(
                `SELECT (SELECT COUNT(*)::INT FROM portal_security_events WHERE event_type = 'trap_hit' AND created_at > NOW() - INTERVAL '24 hours') AS hits_24h,
                        (SELECT COUNT(*)::INT FROM portal_security_events WHERE ${where}) AS hits_period,
                        (SELECT COUNT(DISTINCT subject)::INT FROM portal_security_events WHERE ${where}) AS sources,
                        (SELECT COUNT(*)::INT FROM portal_blocked_devices WHERE auto_blocked AND reason LIKE 'Trap:%') AS blocked`, [d])
        ]);
        return { days: d, sources: sources.rows, paths: paths.rows, totals: totals.rows[0] };
    }

    async function setDeviceBlocked(deviceHash, blocked, reason, blockedBy, { auto = false, username = null } = {}) {
        await ensurePlatformSchema();
        if (blocked) {
            await getPool().query(
                `INSERT INTO portal_blocked_devices (device_hash, reason, blocked_by, auto_blocked, last_username)
                 VALUES ($1, $2, $3, $4, $5) ON CONFLICT (device_hash) DO UPDATE
                 SET reason = EXCLUDED.reason, blocked_by = EXCLUDED.blocked_by,
                     auto_blocked = EXCLUDED.auto_blocked, last_username = EXCLUDED.last_username,
                     created_at = NOW()`,
                [deviceHash, String(reason || 'Manual security block').slice(0, 300), blockedBy, auto, username]
            );
        } else {
            await getPool().query('DELETE FROM portal_blocked_devices WHERE device_hash = $1', [deviceHash]);
        }
    }

    async function isDeviceBlocked(deviceHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT 1 FROM portal_blocked_devices
             WHERE device_hash = $1 AND NOT (auto_blocked AND created_at < NOW() - make_interval(hours => $2::INT))`,
            [deviceHash, AUTO_BLOCK_HOURS]
        );
        return result.rowCount > 0;
    }

    async function clearAllDeviceBlocks() {
        await ensurePlatformSchema();
        const result = await getPool().query('DELETE FROM portal_blocked_devices');
        return result.rowCount;
    }

    async function getSystemOverview() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT
                (SELECT COUNT(*)::INT FROM portal_users) AS total_users,
                (SELECT COUNT(*)::INT FROM portal_users WHERE account_locked) AS locked_users,
                (SELECT COUNT(*)::INT FROM portal_users WHERE NOT account_approved AND NOT account_locked) AS awaiting_approval_users,
                (SELECT COUNT(*)::INT FROM portal_users WHERE NOT account_active) AS disabled_users,
                (SELECT COUNT(*)::INT FROM portal_users WHERE NOT email_verified) AS unverified_users,
                (SELECT COUNT(*)::INT FROM portal_sessions WHERE expires_at > NOW() AND session_type = 'student') AS student_sessions,
                (SELECT COUNT(*)::INT FROM portal_sessions WHERE expires_at > NOW() AND session_type = 'admin') AS admin_sessions,
                (SELECT COUNT(*)::INT FROM portal_sessions WHERE expires_at > NOW() AND session_type = 'developer') AS developer_sessions,
                (SELECT COUNT(*)::INT FROM portal_resources WHERE active) AS active_resources,
                (SELECT COUNT(*)::INT FROM portal_resources WHERE NOT active) AS inactive_resources,
                (SELECT COUNT(*)::INT FROM portal_blocked_devices) AS blocked_devices,
                (SELECT COUNT(*)::INT FROM portal_auth_throttles WHERE blocked_until > NOW()) AS throttled_identities,
                (SELECT COUNT(*)::INT FROM portal_organization_requests WHERE status = 'pending') AS pending_org_requests,
                (SELECT COUNT(*)::INT FROM portal_translations) AS translations,
                (SELECT COUNT(*)::INT FROM portal_notifications WHERE audience = 'admin' AND read_at IS NULL) AS unread_admin_notifications,
                (SELECT COUNT(*)::INT FROM portal_notifications WHERE audience = 'developer' AND read_at IS NULL) AS unread_developer_notifications,
                (SELECT COUNT(*)::INT FROM portal_security_events WHERE created_at > NOW() - INTERVAL '24 hours') AS events_24h,
                (SELECT COUNT(*)::INT FROM portal_security_events
                 WHERE created_at > NOW() - INTERVAL '24 hours' AND event_type LIKE '%failed%') AS failed_logins_24h`
        );
        return result.rows[0];
    }

    async function getDeveloperUsers({ query = '', status = 'all' } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT student.username, student.university_email, student.university_index_no,
                    COALESCE(university.name, student.university_name) AS university,
                    student.department, student.created_at, student.account_active,
                    student.account_approved, student.account_locked, student.email_verified,
                    student.failed_login_count, student.last_failed_login_at, student.locked_at,
                    student.lock_reason, student.locked_device_hash
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             WHERE ($1::TEXT = '' OR student.username ILIKE '%' || $1 || '%'
                    OR COALESCE(student.university_email, '') ILIKE '%' || $1 || '%'
                    OR COALESCE(student.university_index_no, '') ILIKE '%' || $1 || '%')
               AND ($2::TEXT = 'all'
                    OR ($2 = 'locked' AND student.account_locked)
                    OR ($2 = 'awaiting' AND NOT student.account_approved AND NOT student.account_locked)
                    OR ($2 = 'disabled' AND NOT student.account_active)
                    OR ($2 = 'unverified' AND NOT student.email_verified))
             ORDER BY student.created_at DESC LIMIT 500`,
            [String(query).trim().slice(0, 100), status]
        );
        return result.rows;
    }

    // ---- Student login lockout ----
    // Automatic lock-outs (too many wrong passwords) are temporary so a stranger cannot disable a student's account for good.
    // Locks set by an administrator have a different lock_reason and never expire by themselves.
    const AUTO_LOCK_MINUTES = Math.min(Math.max(Number(process.env.AUTO_LOCK_MINUTES) || 15, 1), 1440);
    const AUTO_BLOCK_HOURS = Math.min(Math.max(Number(process.env.AUTO_BLOCK_HOURS) || 2, 1), 168);
    async function releaseExpiredAutoLock(username) {
        await getPool().query(
            `UPDATE portal_users
             SET account_locked = FALSE, failed_login_count = 0, last_failed_login_at = NULL,
                 locked_at = NULL, lock_reason = NULL, locked_device_hash = NULL
             WHERE username = $1 AND account_locked AND lock_reason LIKE 'Locked after%'
               AND locked_at < NOW() - make_interval(mins => $2::INT)`,
            [username, AUTO_LOCK_MINUTES]
        );
    }

    async function recordLoginFailure(username, deviceHash, maxAttempts) {
        await ensurePlatformSchema();
        await releaseExpiredAutoLock(username);
        const result = await getPool().query(
            `WITH before AS (
                SELECT username, account_locked AS was_locked,
                       CASE WHEN last_failed_login_at IS NULL
                                 OR last_failed_login_at < NOW() - INTERVAL '24 hours'
                            THEN 0 ELSE failed_login_count END AS base_count
                FROM portal_users WHERE username = $1 FOR UPDATE
             )
             UPDATE portal_users AS student
             SET failed_login_count = before.base_count + 1,
                 last_failed_login_at = NOW(),
                 account_locked = before.was_locked OR before.base_count + 1 >= $3::INT,
                 locked_at = CASE WHEN NOT before.was_locked AND before.base_count + 1 >= $3::INT
                                  THEN NOW() ELSE student.locked_at END,
                 lock_reason = CASE WHEN NOT before.was_locked AND before.base_count + 1 >= $3::INT
                                    THEN 'Locked after ' || $3::INT::TEXT || ' failed login attempts'
                                    ELSE student.lock_reason END,
                 locked_device_hash = CASE WHEN NOT before.was_locked AND before.base_count + 1 >= $3::INT
                                           THEN $2 ELSE student.locked_device_hash END
             FROM before
             WHERE student.username = before.username
             RETURNING student.failed_login_count AS failed_count,
                       student.account_locked AS locked,
                       (NOT before.was_locked AND student.account_locked) AS newly_locked`,
            [username, deviceHash, maxAttempts]
        );
        const row = result.rows[0];
        if (!row) return { found: false, failedCount: 0, locked: false, newlyLocked: false };
        if (row.newly_locked) {
            await getPool().query(
                "DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'",
                [username]
            );
        }
        return { found: true, failedCount: row.failed_count, locked: row.locked, newlyLocked: row.newly_locked };
    }

    async function clearLoginFailures(username) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_users SET failed_login_count = 0, last_failed_login_at = NULL
             WHERE username = $1 AND failed_login_count > 0 AND NOT account_locked`,
            [username]
        );
    }

    // Admin (or developer) approval: re-activates a locked or awaiting-approval account.
    async function approveUserAccount(username, approvedBy = 'admin', { unblockDevice = false } = {}) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const before = await client.query(
                'SELECT locked_device_hash FROM portal_users WHERE username = $1 FOR UPDATE',
                [username]
            );
            if (!before.rowCount) {
                await client.query('ROLLBACK');
                return { approved: false, deviceUnblocked: false };
            }
            await client.query(
                `UPDATE portal_users
                 SET account_approved = TRUE, account_active = TRUE, account_locked = FALSE,
                     failed_login_count = 0, last_failed_login_at = NULL,
                     locked_at = NULL, lock_reason = NULL, locked_device_hash = NULL
                 WHERE username = $1`,
                [username]
            );
            let deviceUnblocked = false;
            const deviceHash = before.rows[0].locked_device_hash;
            if (unblockDevice && deviceHash) {
                const removed = await client.query(
                    'DELETE FROM portal_blocked_devices WHERE device_hash = $1', [deviceHash]
                );
                deviceUnblocked = removed.rowCount > 0;
                await client.query(
                    'DELETE FROM portal_auth_throttles WHERE identity_hash = $1',
                    ['device:student:' + deviceHash]
                );
            }
            await client.query('COMMIT');
            await recordSecurityEvent({
                eventType: 'account_approved', actor: approvedBy, subject: username,
                deviceHash: deviceUnblocked ? deviceHash : null,
                detail: deviceUnblocked ? 'Account approved and its locking device unblocked.' : 'Account approved.'
            });
            return { approved: true, deviceUnblocked };
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function createDeveloperLoginChallenge(challengeHash, codeHash, ttlSeconds) {
        await ensurePlatformSchema();
        await getPool().query('DELETE FROM portal_developer_login_challenges WHERE expires_at <= NOW()');
        await getPool().query(
            `INSERT INTO portal_developer_login_challenges (challenge_hash, code_hash, expires_at)
             VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
            [challengeHash, codeHash, ttlSeconds]
        );
    }

    async function verifyDeveloperLoginChallenge(challengeHash, codeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `DELETE FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5
               AND code_hash = $2 RETURNING challenge_hash`,
            [challengeHash, codeHash]
        );
        if (!result.rowCount) {
            await getPool().query(
                `UPDATE portal_developer_login_challenges SET attempts = attempts + 1
                 WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
                [challengeHash]
            );
        }
        return result.rowCount === 1;
    }

    async function failDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_developer_login_challenges SET attempts = attempts + 1
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
            [challengeHash]
        );
    }

    async function isDeveloperLoginChallengeOpen(challengeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT 1 FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
            [challengeHash]
        );
        return result.rowCount === 1;
    }

    async function consumeDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `DELETE FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5
             RETURNING challenge_hash`,
            [challengeHash]
        );
        return result.rowCount === 1;
    }

    async function deleteDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        await getPool().query(
            'DELETE FROM portal_developer_login_challenges WHERE challenge_hash = $1',
            [challengeHash]
        );
    }

    async function getAdminUsers({ query = '', scope = 'all', universityId = null, departmentId = null } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT student.username, student.university_index_no, student.university_email,
                    student.created_at, student.current_semester, student.account_active,
                    student.account_approved, student.email_verified,
                    student.account_locked, student.lock_reason, student.locked_at,
                    student.failed_login_count, LEFT(student.locked_device_hash, 8) AS locked_device_ref,
                    (student.locked_device_hash IS NOT NULL AND EXISTS (
                        SELECT 1 FROM portal_blocked_devices AS blocked
                        WHERE blocked.device_hash = student.locked_device_hash)) AS locked_device_blocked,
                    university.id AS university_id, COALESCE(university.name, student.university_name) AS university,
                    university.is_uovt, student.organization_request_id,
                    faculty.name AS faculty, department.id AS department_id, department.name AS department
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             LEFT JOIN portal_departments AS department ON department.id = student.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             WHERE ($1::TEXT = '' OR
                    student.username ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_index_no, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_email, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(university.name, student.university_name, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(department.name, '') ILIKE '%' || $1 || '%')
               AND ($2::TEXT = 'all'
                    OR ($2 = 'uovt' AND university.is_uovt = TRUE)
                    OR ($2 = 'other' AND university.is_uovt = FALSE)
                    OR ($2 = 'disabled' AND student.account_active = FALSE)
                    OR ($2 = 'approval-pending' AND student.account_approved = FALSE AND student.account_locked = FALSE)
                    OR ($2 = 'locked' AND student.account_locked = TRUE)
                    OR ($2 = 'pending' AND student.organization_request_id IS NOT NULL))
               AND ($3::BIGINT IS NULL OR student.university_id = $3)
               AND ($4::BIGINT IS NULL OR student.department_id = $4)
             ORDER BY student.created_at DESC
             LIMIT 1000`,
            [query.trim().slice(0, 100), scope, universityId, departmentId]
        );
        return result.rows;
    }

    async function setUserAccountActive(username, active) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                'UPDATE portal_users SET account_active = $2, self_deactivated_at = NULL WHERE username = $1 RETURNING username',
                [username, active]
            );
            if (result.rowCount === 1 && !active) {
                await client.query(
                    "DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'",
                    [username]
                );
            }
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // ---- Student self-service: pause (deactivate) account, sign-in history ----
    // A student who pauses their own account can come back by signing in again; an account an admin disabled cannot.
    async function selfDeactivateAccount(username) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_users SET account_active = FALSE, self_deactivated_at = NOW()
                 WHERE username = $1 AND account_active = TRUE RETURNING username`,
                [username]
            );
            await client.query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'", [username]);
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function reactivateSelfDeactivated(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_users SET account_active = TRUE, self_deactivated_at = NULL
             WHERE username = $1 AND account_active = FALSE AND self_deactivated_at IS NOT NULL
             RETURNING username`,
            [username]
        );
        return result.rowCount === 1;
    }

    async function recordStudentLogin(username) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_users
             SET previous_login_at = last_login_at, last_login_at = NOW(), login_count = login_count + 1
             WHERE username = $1`,
            [username]
        );
    }

    async function getStudentActivity(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT created_at, previous_login_at, last_login_at, login_count
             FROM portal_users WHERE username = $1`,
            [username]
        );
        return result.rows[0] || null;
    }

    async function deleteUser(username) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query('DELETE FROM portal_sessions WHERE username = $1 AND session_type = $2', [username, 'student']);
            await client.query('DELETE FROM portal_password_resets WHERE username = $1', [username]);
            const result = await client.query('DELETE FROM portal_users WHERE username = $1 RETURNING username', [username]);
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function updateResourceVisibility(resourceId, visibility) {
        const departmentIds = validateVisibility(visibility);
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (!visibility.all) {
                const departments = await client.query(
                    `SELECT department.id
                     FROM portal_departments AS department
                     JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                     WHERE department.active = TRUE AND faculty.active = TRUE
                       AND department.id = ANY($1::BIGINT[])`,
                    [departmentIds]
                );
                if (departments.rowCount !== departmentIds.length) {
                    throw new Error('One or more selected departments are not active.');
                }
            }
            const result = await client.query(
                `UPDATE portal_resources
                 SET visible_to_all_departments = $2
                 WHERE id = $1
                 RETURNING id`,
                [resourceId, visibility.all]
            );
            if (result.rowCount !== 1) {
                await client.query('ROLLBACK');
                return false;
            }
            await client.query('DELETE FROM portal_resource_departments WHERE resource_id = $1', [resourceId]);
            if (!visibility.all) {
                for (const departmentId of departmentIds) {
                    await client.query(
                        `INSERT INTO portal_resource_departments (resource_id, department_id)
                         VALUES ($1, $2)`,
                        [resourceId, departmentId]
                    );
                }
            }
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function findUser(username) {
        await ensurePlatformSchema();
        await releaseExpiredAutoLock(username);
        const result = await getPool().query(
            `SELECT username, password_salt AS salt, password_hash AS "passwordHash",
                    account_active, account_approved AS "accountApproved",
                    account_locked AS "accountLocked",
                    self_deactivated_at AS "selfDeactivatedAt",
                    university_email AS email, email_verified AS "emailVerified"
             FROM portal_users WHERE username = $1`,
            [username]
        );
        if (result.rows[0]) return result.rows[0];

        if (!isRedisConfigured()) return null;
        const legacy = await redisCommand('GET', legacyUserKey(username));
        if (!legacy) return null;
        const user = JSON.parse(legacy);
        if (user.username !== username || typeof user.salt !== 'string' || typeof user.passwordHash !== 'string') {
            throw new Error('Stored legacy account record has an invalid format.');
        }
        return { ...user, legacy: true };
    }

    async function findUserByUniversityEmail(email) {
        const result = await getPool().query(
            `SELECT username, university_email
             FROM portal_users
             WHERE LOWER(university_email) = $1`,
            [email]
        );
        return result.rows[0] || null;
    }

    async function getStudentProfile(username) {
        const result = await getPool().query(
            `SELECT student.university_index_no, student.department, student.faculty,
                    student.university_name, student.organization_request_id,
                    request.status AS organization_request_status,
                    student.university_id, student.department_id, university.name AS university,
                    student.current_semester, student.gender, to_char(student.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                    student.username, student.university_email, student.terms_accepted_at, student.terms_version,
                    student.display_name, student.telephone
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             LEFT JOIN portal_organization_requests AS request ON request.id = student.organization_request_id
             WHERE student.username = $1`,
            [username]
        );
        return result.rows[0] || null;
    }

    async function createUser(user) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        let limitReached = null;
        let created = false;
        let capacityAfter = null;
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('uovt-handle-student-account-limit-v1'))");
            const settingRows = await client.query(
                `SELECT setting_key, setting_value FROM portal_system_settings
                 WHERE setting_key IN ('admin_user_limit', 'developer_user_limit', 'require_admin_approval')`
            );
            const settings = Object.fromEntries(settingRows.rows.map(row => [row.setting_key, row.setting_value]));
            const positiveLimits = [Number(settings.developer_user_limit) || 0, Number(settings.admin_user_limit) || 0]
                .filter(value => value > 0);
            const limit = positiveLimits.length ? Math.min(...positiveLimits) : 0;
            const count = await client.query('SELECT COUNT(*)::INT AS total FROM portal_users');
            const total = count.rows[0].total;
            // Accounts migrated from the legacy Redis store already existed, so they are never refused.
            if (limit > 0 && user.legacy !== true && total >= limit) {
                limitReached = { limit, total, byDeveloper: Number(settings.developer_user_limit) > 0 };
            } else {
                const organization = await resolveOrganization(client, user, user.username);
                const result = await client.query(
                    `INSERT INTO portal_users (
                        username, password_salt, password_hash, university_index_no, university_id,
                        university_name, department, faculty, department_id, organization_request_id,
                        current_semester, gender, date_of_birth, telephone, university_email,
                        email_verified, account_approved, terms_accepted_at, terms_version
                     )
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
                     ON CONFLICT DO NOTHING
                     RETURNING username`,
                    [
                        user.username, user.salt, user.passwordHash, user.universityIndexNo || null,
                        organization.universityId, organization.universityName, organization.departmentName,
                        organization.facultyName, organization.departmentId, organization.requestId,
                        user.currentSemester || null, user.gender || null, user.dateOfBirth || null,
                        user.telephone || null, user.universityEmail || null,
                        user.legacy === true || user.emailVerified === true,
                        user.legacy === true || (settings.require_admin_approval !== 'true' && user.requireApproval !== true),
                        user.termsAcceptedAt || null, user.termsVersion || null
                    ]
                );
                created = result.rowCount === 1;
                if (created && limit > 0) capacityAfter = { limit, total: total + 1 };
            }
            if (limitReached || !created) await client.query('ROLLBACK');
            else await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }

        if (limitReached) {
            await createNotification({
                audience: 'admin', kind: 'user-limit-reached', severity: 'critical',
                title: 'Student account limit reached',
                message: `Sign-ups are being refused because the platform reached its limit of ${limitReached.limit} accounts.`
                    + (limitReached.byDeveloper
                        ? ' The limit was set by the developer; only the developer can raise it.'
                        : ' You can raise it from the admin dashboard.'),
                dedupeKey: 'user-limit-reached'
            });
            await createNotification({
                audience: 'developer', kind: 'user-limit-reached', severity: 'warning',
                title: 'Student account limit reached',
                message: `A new student was refused: ${limitReached.total} of ${limitReached.limit} accounts are in use.`,
                dedupeKey: 'user-limit-reached'
            });
            const error = new Error('The student account limit has been reached. Please contact the site administrators.');
            error.code = 'PORTAL_USER_LIMIT_REACHED';
            throw error;
        }
        if (capacityAfter && capacityAfter.total >= Math.ceil(capacityAfter.limit * 0.9)) {
            const atLimit = capacityAfter.total >= capacityAfter.limit;
            for (const audience of ['admin', 'developer']) {
                await createNotification({
                    audience, kind: atLimit ? 'user-limit-reached' : 'user-limit-near',
                    severity: atLimit ? 'critical' : 'warning',
                    title: atLimit ? 'Student account limit reached' : 'Student account limit almost reached',
                    message: `${capacityAfter.total} of ${capacityAfter.limit} student accounts are now in use.`,
                    dedupeKey: atLimit ? 'user-limit-reached' : 'user-limit-near'
                });
            }
        }
        return created;
    }

    async function updateStudentProfile(username, profile) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const organization = await resolveOrganization(client, profile, username);
            const result = await client.query(
                `UPDATE portal_users
                 SET university_index_no = $2, university_id = $3, university_name = $4,
                     department = $5, faculty = $6, department_id = $7, organization_request_id = $8,
                     current_semester = $9, gender = $10, date_of_birth = $11, telephone = $12,
                     email_verified = CASE
                         WHEN LOWER(COALESCE(university_email, '')) <> LOWER($13) THEN FALSE
                         ELSE email_verified
                     END,
                     university_email = $13, terms_accepted_at = $14, terms_version = $15,
                     display_name = CASE WHEN $16::boolean THEN $17 ELSE display_name END
                 WHERE username = $1
                 RETURNING username`,
                [
                    username, profile.universityIndexNo, organization.universityId,
                    organization.universityName, organization.departmentName, organization.facultyName,
                    organization.departmentId, organization.requestId, profile.currentSemester,
                    profile.gender, profile.dateOfBirth, profile.telephone || null,
                    profile.universityEmail, profile.termsAcceptedAt, profile.termsVersion,
                    profile.displayName !== undefined, profile.displayName || null
                ]
            );
            await client.query('DELETE FROM portal_email_verifications WHERE username = $1', [username]);
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // ---- Student password change (settings page) ----
    async function changeStudentPassword(username, salt, passwordHash, keepToken) {
        const result = await getPool().query(
            `WITH updated_user AS (
                UPDATE portal_users SET password_salt = $2, password_hash = $3
                WHERE username = $1 RETURNING username
             ),
             removed_sessions AS (
                DELETE FROM portal_sessions
                USING updated_user
                WHERE portal_sessions.username = updated_user.username
                  AND portal_sessions.session_type = 'student'
                  AND portal_sessions.token_hash <> $4
                RETURNING portal_sessions.token_hash
             )
             SELECT username FROM updated_user`,
            [username, salt, passwordHash, hashSessionToken(keepToken || '')]
        );
        return result.rowCount === 1;
    }

    // ---- Editable public pages (About / Services / Contact) ----
    async function getSiteContentRow(key) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT content, updated_at FROM portal_site_content WHERE content_key = $1', [key]
        );
        const row = result.rows[0];
        return row ? { content: row.content, version: new Date(row.updated_at).toISOString() } : null;
    }

    async function saveSiteContentRow(key, content, updatedBy) {
        await ensurePlatformSchema();
        await insertSitePhrases(getPool(), collectSiteContentPhrases(content));
        const result = await getPool().query(
            `INSERT INTO portal_site_content (content_key, content, updated_by)
             VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (content_key) DO UPDATE
             SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = NOW()
             RETURNING updated_at`,
            [key, JSON.stringify(content), updatedBy || null]
        );
        return { version: new Date(result.rows[0].updated_at).toISOString() };
    }

    async function insertSitePhrases(database, phrases) {
        const uniquePhrases = [...new Set(phrases.filter(phrase => typeof phrase === 'string' && phrase.trim()))];
        if (!uniquePhrases.length) return;
        await database.query(
            `INSERT INTO public.portal_translations
                (source_text, english_text, sinhala_text, combined_text, translations)
             SELECT phrase, phrase, '', '', jsonb_build_object('en', phrase)
             FROM unnest($1::text[]) AS phrases(phrase)
             ON CONFLICT (LOWER(BTRIM(source_text))) DO NOTHING`,
            [uniquePhrases]
        );
    }

    async function deleteSiteContentRow(key) {
        await ensurePlatformSchema();
        await getPool().query('DELETE FROM portal_site_content WHERE content_key = $1', [key]);
    }

    async function getSiteContentMeta() {
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT content_key, updated_by, updated_at FROM portal_site_content');
        return Object.fromEntries(result.rows.map(row => [row.content_key, { updatedBy: row.updated_by, updatedAt: row.updated_at }]));
    }

    // How many active resources each category holds. Counts only; no links or titles leave the database.
    async function getPublicResourceCounts() {
        const result = await getPool().query(
            'SELECT category, COUNT(*)::int AS total FROM portal_resources WHERE active GROUP BY category'
        );
        return Object.fromEntries(result.rows.map(row => [row.category, row.total]));
    }

    async function createPasswordReset(token, username, ttlSeconds) {
        const result = await getPool().query(
            `INSERT INTO portal_password_resets (token_hash, username, expires_at)
             VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))
             ON CONFLICT (username) DO UPDATE
             SET token_hash = EXCLUDED.token_hash,
                 expires_at = EXCLUDED.expires_at,
                 created_at = NOW()
             WHERE portal_password_resets.created_at < NOW() - INTERVAL '1 minute'
             RETURNING username`,
            [hashSessionToken(token), username, ttlSeconds]
        );
        return result.rowCount === 1;
    }

    async function createEmailVerification(token, username, ttlSeconds) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_email_verifications (token_hash, username, expires_at)
             VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))
             ON CONFLICT (username) DO UPDATE
             SET token_hash = EXCLUDED.token_hash,
                 expires_at = EXCLUDED.expires_at,
                 created_at = NOW()
             WHERE portal_email_verifications.created_at < NOW() - INTERVAL '1 minute'
             RETURNING username`,
            [hashSessionToken(token), username, ttlSeconds]
        );
        return result.rowCount === 1;
    }

    async function deleteEmailVerification(token) {
        await getPool().query(
            'DELETE FROM portal_email_verifications WHERE token_hash = $1',
            [hashSessionToken(token)]
        );
    }

    async function getEmailVerificationUsername(token) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT username FROM portal_email_verifications
             WHERE token_hash = $1 AND expires_at > NOW()`,
            [hashSessionToken(token)]
        );
        return result.rows[0]?.username || null;
    }

    async function verifyEmail(token) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `WITH used_token AS (
                DELETE FROM portal_email_verifications
                WHERE token_hash = $1 AND expires_at > NOW()
                RETURNING username
             )
             UPDATE portal_users
             SET email_verified = TRUE
             FROM used_token
             WHERE portal_users.username = used_token.username
             RETURNING portal_users.username`,
            [hashSessionToken(token)]
        );
        return result.rows[0]?.username || null;
    }

    async function deletePasswordReset(token) {
        await getPool().query(
            'DELETE FROM portal_password_resets WHERE token_hash = $1',
            [hashSessionToken(token)]
        );
    }

    async function getPasswordResetUsername(token) {
        const result = await getPool().query(
            `SELECT username
             FROM portal_password_resets
             WHERE token_hash = $1 AND expires_at > NOW()`,
            [hashSessionToken(token)]
        );
        return result.rows[0]?.username || null;
    }

    async function updatePasswordFromReset(token, salt, passwordHash) {
        const result = await getPool().query(
            `WITH used_token AS (
                DELETE FROM portal_password_resets
                WHERE token_hash = $1 AND expires_at > NOW()
                RETURNING username
             ),
             updated_user AS (
                UPDATE portal_users
                SET password_salt = $2, password_hash = $3,
                    failed_login_count = 0, last_failed_login_at = NULL,
                    account_locked = CASE WHEN account_locked AND lock_reason LIKE 'Locked after%' THEN FALSE ELSE account_locked END,
                    locked_at = CASE WHEN account_locked AND lock_reason LIKE 'Locked after%' THEN NULL ELSE locked_at END,
                    locked_device_hash = CASE WHEN account_locked AND lock_reason LIKE 'Locked after%' THEN NULL ELSE locked_device_hash END,
                    lock_reason = CASE WHEN account_locked AND lock_reason LIKE 'Locked after%' THEN NULL ELSE lock_reason END
                FROM used_token
                WHERE portal_users.username = used_token.username
                RETURNING portal_users.username
             ),
             removed_sessions AS (
                DELETE FROM portal_sessions
                USING updated_user
                WHERE portal_sessions.username = updated_user.username
                  AND portal_sessions.session_type = 'student'
                RETURNING portal_sessions.token_hash
             )
             SELECT username FROM updated_user`,
            [hashSessionToken(token), salt, passwordHash]
        );
        return result.rowCount === 1;
    }

    async function createSession(token, username, sessionType, ttlSeconds, metadata = {}) {
        await ensurePlatformSchema();
        if (Math.random() < 0.05) {
            await getPool().query('DELETE FROM portal_sessions WHERE expires_at < NOW()');
        }
        await getPool().query(
            `INSERT INTO portal_sessions (token_hash, username, session_type, expires_at, user_agent, ip_hash)
             VALUES ($1, $2, $3, NOW() + ($4 * INTERVAL '1 second'), $5, $6)`,
            [hashSessionToken(token), username, sessionType, ttlSeconds,
                String(metadata.userAgent || '').slice(0, 500) || null, String(metadata.ipHash || '').slice(0, 128) || null]
        );
    }

    async function getSession(token, sessionType) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT session.username FROM portal_sessions AS session
             LEFT JOIN portal_users AS student
               ON session.session_type = 'student' AND student.username = session.username
             WHERE session.token_hash = $1 AND session.session_type = $2 AND session.expires_at > NOW()
               AND (session.session_type <> 'student' OR (
                   student.account_active = TRUE AND student.account_approved = TRUE
                   AND student.account_locked = FALSE
               ))`,
            [hashSessionToken(token), sessionType]
        );
        return result.rows[0]?.username || null;
    }

    async function deleteSessionsFor(username, sessionType) {
        await getPool().query(
            'DELETE FROM portal_sessions WHERE username = $1 AND session_type = $2',
            [username, sessionType]
        );
    }

    async function deleteSession(token, sessionType) {
        await getPool().query(
            'DELETE FROM portal_sessions WHERE token_hash = $1 AND session_type = $2',
            [hashSessionToken(token), sessionType]
        );
    }

    async function getStudentSessions(username, currentToken = '') {
        const result = await getPool().query(
            `SELECT token_hash, created_at, expires_at, user_agent,
                    token_hash = $2 AS is_current
             FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND expires_at > NOW()
             ORDER BY created_at DESC`,
            [username, hashSessionToken(currentToken)]
        );
        return result.rows;
    }

    async function getPanelSessions(sessionType, username, currentToken = '') {
        if (!['admin', 'developer'].includes(sessionType)) return [];
        const result = await getPool().query(
            `SELECT token_hash, username, created_at, expires_at, user_agent, ip_hash,
                    token_hash = $3 AS is_current
             FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND expires_at > NOW()
             ORDER BY created_at DESC`,
            [username, sessionType, hashSessionToken(currentToken)]
        );
        return result.rows;
    }

    async function deletePanelSessionHash(sessionType, username, tokenHash) {
        if (!['admin', 'developer'].includes(sessionType) || !/^[a-f0-9]{64}$/.test(tokenHash)) return false;
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND token_hash = $3
             RETURNING token_hash`,
            [username, sessionType, tokenHash]
        );
        return result.rowCount === 1;
    }

    async function deleteOtherPanelSessions(sessionType, username, currentToken) {
        if (!['admin', 'developer'].includes(sessionType)) return 0;
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND token_hash <> $3`,
            [username, sessionType, hashSessionToken(currentToken)]
        );
        return result.rowCount;
    }

    async function deleteStudentSession(username, token) {
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash = $2
             RETURNING token_hash`,
            [username, hashSessionToken(token)]
        );
        return result.rowCount === 1;
    }

    async function deleteStudentSessionHash(username, tokenHash) {
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash = $2
             RETURNING token_hash`,
            [username, tokenHash]
        );
        return result.rowCount === 1;
    }

    async function redisCommand(...command) {
        const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
        const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
        if (!redisUrl || !redisToken) {
            throw new Error('Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.');
        }

        const response = await fetch(redisUrl.replace(/\/+$/, ''), {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + redisToken,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(command)
        });
        if (!response.ok) throw new Error('Redis request failed with status ' + response.status + '.');
        const result = await response.json();
        if (result.error) throw new Error('Redis command failed: ' + result.error);
        return result.result;
    }

    // ---- Developer console (read-only SQL) -------------------------------------------------------------------
    // Runs one validated statement inside a READ ONLY transaction with a timeout, then always rolls back.
    async function runReadOnlyQuery(input, { limit = 200, timeoutMs = 5000 } = {}) {
        const checked = validateQuery(input);
        if (!checked.ok) {
            const error = new Error(checked.error);
            error.code = 'PORTAL_QUERY_REJECTED';
            throw error;
        }
        const rowLimit = Math.min(Math.max(Number(limit) || 200, 1), MAX_ROWS);
        const text = checked.kind === 'select' || checked.kind === 'with'
            ? `SELECT * FROM (${checked.sql}) AS developer_console_query LIMIT ${rowLimit + 1}`
            : checked.sql;
        const client = await getPool().connect();
        const started = Date.now();
        try {
            await client.query('BEGIN READ ONLY');
            await client.query(`SET LOCAL statement_timeout = ${Math.min(Math.max(Number(timeoutMs) || 5000, 500), 15000)}`);
            const result = await client.query({ text, rowMode: 'array' });
            const columns = result.fields.map(field => field.name);
            const asObjects = result.rows.map(values => Object.fromEntries(columns.map((name, index) => [name, values[index]])));
            const truncated = asObjects.length > rowLimit;
            return {
                columns,
                rows: maskRows(columns, truncated ? asObjects.slice(0, rowLimit) : asObjects),
                truncated,
                rowLimit,
                milliseconds: Date.now() - started
            };
        } finally {
            await client.query('ROLLBACK').catch(() => {});
            client.release();
        }
    }

    // Table and column names for the console's code suggestions (login-secret tables are left out).
    async function getConsoleSchema() {
        const result = await getPool().query(
            `SELECT table_name, column_name
             FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name <> ALL($1::text[])
             ORDER BY table_name, ordinal_position`,
            [HIDDEN_TABLES]
        );
        const schema = {};
        for (const row of result.rows) (schema[row.table_name] ||= []).push(row.column_name);
        return schema;
    }



    const api = {
        initialize: async () => {
            await ensurePlatformSchema();
            // The old Upstash import is optional. If it fails (missing BST department, bad Redis URL/token, ...)
            // log the real reason and keep the site / developer console running instead of returning a 500.
            try {
                await ensureLegacyImport();
            } catch (error) {
                console.error('Legacy Redis import skipped because it failed:', error.message);
            }
        },
        getPortalDatabase,
        getResourceCategories,
        getStudentPins,
        pinStudentResource,
        unpinStudentResource,
        addResourceCategory,
        updateResourceCategory,
        setResourceCategoryActive,
        saveResource,
        getActiveDepartments,
        getSignupOrganizationOptions,
        getPendingOrganizationRequests,
        reviewOrganizationRequest,
        getTranslations,
        getTranslationStats,
        getTranslationMap,
        getSiteLanguages,
        saveSiteLanguage,
        setSiteLanguageEnabled,
        saveTranslation,
        deleteTranslation,
        deleteTranslations,
        getUniversities,
        addUniversity,
        setUniversityActive,
        deleteUniversity,
        getDepartments,
        getFaculties,
        addFaculty,
        setFacultyActive,
        deleteFaculty,
        addDepartment,
        setDepartmentActive,
        deleteDepartment,
        getAdminResources,
        getAdminDashboardStats,
        getSystemSettings,
        pingDatabase,
        updateSystemSettings,
        runReadOnlyQuery,
        getConsoleSchema,
        updateAdminUserLimit,
        updateDeveloperUserLimit,
        getUserCapacity,
        getDatabaseMetrics,
        getSystemOverview,
        getDeveloperUsers,
        createNotification,
        getNotifications,
        countUnreadNotifications,
        markNotificationsRead,
        listWorkspaceMessages,
        countUnreadWorkspaceMessages,
        markWorkspaceMessagesRead,
        addWorkspaceMessage,
        recordSecurityEvent,
        getSecurityEvents,
        clearAllDeviceBlocks,
        deleteSessionsFor,
        consumeRequestLimit,
        getAuthThrottle,
        exportTable,
        recordAuthFailure,
        clearAuthThrottles,
        getSecurityOverview,
        getTrapHall,
        setDeviceBlocked,
        isDeviceBlocked,
        createDeveloperLoginChallenge,
        verifyDeveloperLoginChallenge,
        deleteDeveloperLoginChallenge,
        failDeveloperLoginChallenge,
        isDeveloperLoginChallengeOpen,
        consumeDeveloperLoginChallenge,
        getAdminUsers,
        setUserAccountActive,
        approveUserAccount,
        recordLoginFailure,
        clearLoginFailures,
        deleteUser,
        selfDeactivateAccount,
        reactivateSelfDeactivated,
        recordStudentLogin,
        getStudentActivity,
        updateResourceVisibility,
        updateResourceDetails,
        setResourceActive,
        deleteResource,
        findUser,
        findUserByUniversityEmail,
        getStudentProfile,
        createUser,
        updateStudentProfile,
        createPasswordReset,
        deletePasswordReset,
        getPasswordResetUsername,
        updatePasswordFromReset,
        changeStudentPassword,
        getSiteContentRow,
        saveSiteContentRow,
        deleteSiteContentRow,
        getSiteContentMeta,
        getPublicResourceCounts,
        createEmailVerification,
        deleteEmailVerification,
        getEmailVerificationUsername,
        verifyEmail,
        createSession,
        getSession,
        getPool, ensurePlatformSchema,
        deleteSession, deleteOtherStudentSessions, getStudentSessions, deleteStudentSession, deleteStudentSessionHash,
        getPanelSessions, deletePanelSessionHash, deleteOtherPanelSessions, rateResource, getResourceRating,
        recordResourceClick, getResourceAnalytics, getStudentAnnouncements, getAdminAnnouncements,
        createAnnouncement, setAnnouncementActive, dismissAnnouncement, bulkSaveResources,
        redisCommand
    };

    // Any change to organizations, resources or translations empties the short-lived read cache.
    const CACHE_BREAKERS = [
        'saveResource', 'updateResourceDetails', 'setResourceActive', 'deleteResource', 'updateResourceVisibility',
        'saveTranslation', 'deleteTranslation', 'deleteTranslations', 'reviewOrganizationRequest', 'addUniversity', 'setUniversityActive',
        'deleteUniversity', 'addFaculty', 'setFacultyActive', 'deleteFaculty', 'addDepartment', 'setDepartmentActive',
        'deleteDepartment', 'createUser', 'updateStudentProfile'
    ];
    for (const name of CACHE_BREAKERS) {
        const original = api[name];
        api[name] = async (...args) => {
            try { return await original(...args); } finally { clearMemo(); }
        };
    }
    return api;
}

async function resolveOrganization(client, profile, submittedBy) {
    if (profile.universityId && profile.departmentId) {
        const selected = await client.query(
            `SELECT university.id AS university_id, university.name AS university_name,
                    faculty.id AS faculty_id, faculty.name AS faculty_name,
                    department.id AS department_id, department.name AS department_name
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE university.id = $1 AND department.id = $2
               AND university.active = TRUE AND faculty.active = TRUE AND department.active = TRUE`,
            [profile.universityId, profile.departmentId]
        );
        if (!selected.rowCount) throw new Error('The selected campus, faculty, or department is no longer active.');
        return {
            universityId: selected.rows[0].university_id,
            universityName: selected.rows[0].university_name,
            facultyName: selected.rows[0].faculty_name,
            departmentId: selected.rows[0].department_id,
            departmentName: selected.rows[0].department_name,
            requestId: null
        };
    }

    const universityName = normalizeOrganizationName(profile.universityName);
    const facultyName = normalizeOrganizationName(profile.facultyName);
    const departmentName = normalizeOrganizationName(profile.departmentName);
    if (!universityName || !facultyName || !departmentName) {
        throw new TypeError('A campus, faculty, and department are required for an organization request.');
    }

    const existing = await client.query(
        `SELECT university.id AS university_id, university.name AS university_name,
                faculty.name AS faculty_name, department.id AS department_id,
                department.name AS department_name
         FROM portal_universities AS university
         JOIN portal_faculties AS faculty ON faculty.university_id = university.id
         JOIN portal_departments AS department ON department.faculty_id = faculty.id
         WHERE LOWER(REGEXP_REPLACE(BTRIM(university.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($1), '[[:space:]]+', ' ', 'g'))
           AND LOWER(REGEXP_REPLACE(BTRIM(faculty.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($2), '[[:space:]]+', ' ', 'g'))
           AND LOWER(REGEXP_REPLACE(BTRIM(department.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($3), '[[:space:]]+', ' ', 'g'))
           AND university.active = TRUE AND faculty.active = TRUE AND department.active = TRUE`,
        [universityName, facultyName, departmentName]
    );
    if (existing.rowCount) {
        return {
            universityId: existing.rows[0].university_id,
            universityName: existing.rows[0].university_name,
            facultyName: existing.rows[0].faculty_name,
            departmentId: existing.rows[0].department_id,
            departmentName: existing.rows[0].department_name,
            requestId: null
        };
    }

    const request = await client.query(
        `INSERT INTO portal_organization_requests (university_name, faculty_name, department_name, submitted_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (
             LOWER(REGEXP_REPLACE(BTRIM(university_name), '[[:space:]]+', ' ', 'g')),
             LOWER(REGEXP_REPLACE(BTRIM(faculty_name), '[[:space:]]+', ' ', 'g')),
             LOWER(REGEXP_REPLACE(BTRIM(department_name), '[[:space:]]+', ' ', 'g'))
         ) WHERE status = 'pending'
         DO UPDATE SET university_name = portal_organization_requests.university_name
         RETURNING id`,
        [universityName, facultyName, departmentName, submittedBy]
    );
    return {
        universityId: null,
        universityName,
        facultyName,
        departmentId: null,
        departmentName,
        requestId: request.rows[0].id
    };
}

async function getOrCreateOrganizationId(client, table, parentId, name) {
    const normalizedName = normalizeOrganizationName(name);
    if (!normalizedName) throw new TypeError('Organization names must contain 1-100 characters.');
    if (table === 'portal_universities') {
        await client.query(
            `INSERT INTO portal_universities (name) VALUES ($1)
             ON CONFLICT DO NOTHING`,
            [normalizedName]
        );
        const result = await client.query(
            `SELECT id FROM portal_universities
             WHERE LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($1), '[[:space:]]+', ' ', 'g'))
             ORDER BY active DESC, id LIMIT 1`,
            [normalizedName]
        );
        if (!result.rowCount) throw new Error('Could not resolve the approved university.');
        await client.query('UPDATE portal_universities SET active = TRUE WHERE id = $1', [result.rows[0].id]);
        return result.rows[0].id;
    }

    const parentColumn = table === 'portal_faculties' ? 'university_id' : 'faculty_id';
    await client.query(
        `INSERT INTO ${table} (${parentColumn}, name) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [parentId, normalizedName]
    );
    const result = await client.query(
        `SELECT id FROM ${table}
         WHERE ${parentColumn} = $1
           AND LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')) =
               LOWER(REGEXP_REPLACE(BTRIM($2), '[[:space:]]+', ' ', 'g'))
         ORDER BY active DESC, id LIMIT 1`,
        [parentId, normalizedName]
    );
    if (!result.rowCount) throw new Error('Could not resolve the approved faculty or department.');
    await client.query(`UPDATE ${table} SET active = TRUE WHERE id = $1`, [result.rows[0].id]);
    return result.rows[0].id;
}

function normalizeOrganizationName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length >= 2 && name.length <= 100 && !/[\r\n<>]/.test(name) ? name : null;
}

function isRedisConfigured() {
    return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

function hashSessionToken(token) {
    return createHash('sha256').update(token).digest('hex');
}

function parseLegacyDatabase(value) {
    if (!value) return DEFAULT_DATABASE;
    let database = value;
    for (let attempt = 0; attempt < 2 && typeof database === 'string'; attempt++) {
        database = JSON.parse(database);
    }
    if (!database || typeof database !== 'object' || Array.isArray(database)) {
        throw new Error('Redis portal_database has an invalid format; refusing to import it.');
    }
    return database;
}

function isValidResourceLink(link) {
    return link
        && ['yt', 'telegram', 'drive', 'whatsapp', 'default'].includes(link.type)
        && typeof link.label === 'string'
        && typeof link.url === 'string'
        && /^https:\/\//.test(link.url);
}

function validateVisibility(visibility) {
    if (!visibility || typeof visibility.all !== 'boolean' || !Array.isArray(visibility.departmentIds)) {
        throw new TypeError('Resource visibility must include an all-departments choice and a department list.');
    }
    if (visibility.all) return [];
    const ids = [...new Set(visibility.departmentIds.map(Number))];
    if (ids.length === 0 || ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
        throw new TypeError('Choose at least one valid active department for this resource.');
    }
    return ids;
}

function legacyUserKey(username) {
    return `portal_user:${Buffer.from(username).toString('base64url')}`;
}
