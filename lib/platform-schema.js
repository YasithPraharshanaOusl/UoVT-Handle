// Database schema preparation: creates / alters the platform tables once per schema version, adds the indexes and range
// checks, turns on Row Level Security for the tables in PROTECTED_TABLES, and records the version in portal_migrations.
// Moved out of portal-store.js unchanged (the statements, the version number and the table list did not change).
// The store hands in the database pool and `insertSitePhrases` (from the site content piece, which is built later in the
// store, so it is handed in as a small function that looks it up when it runs). The old Redis import stays in the store.
import { SITE_PHRASES } from './site-phrases.js';
import { starterSeedStatements } from './starter-degree-seed-sql.js';
import { ensureDegreePlanColumns } from './platform-schema-degrees.js';

// Bump this number whenever you add new ALTER/CREATE statements to ensurePlatformSchema() below.
// The statements only run once per database; afterwards every cold start does one cheap SELECT instead.
const PLATFORM_SCHEMA_VERSION = 'platform-schema-v40';

// Older databases called the home-university flag by the old brand name: rename it once (does nothing on a new database).
const RENAME_HOME_FLAG_SQL = `DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'portal_universities' AND column_name = 'is_uovt')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'portal_universities' AND column_name = 'is_home') THEN
        ALTER TABLE public.portal_universities RENAME COLUMN is_uovt TO is_home;
    END IF;
END $$;`;

// Tables that must never be readable through Supabase's public REST API (the app uses its own DB connection).
const PROTECTED_TABLES = [
    'portal_organization_requests', 'portal_users', 'portal_universities', 'portal_faculties',
    'portal_departments', 'portal_translations', 'portal_site_languages', 'portal_sessions', 'portal_system_settings', 'portal_site_content',
    'portal_email_verifications', 'portal_developer_login_challenges', 'portal_auth_throttles',
    'portal_blocked_devices', 'portal_notifications', 'portal_security_events', 'portal_request_limits',
    'portal_password_resets', 'portal_resources', 'portal_resource_categories', 'portal_resource_departments', 'portal_user_pins',
    'portal_resource_feedback', 'portal_resource_clicks', 'portal_announcements', 'portal_announcement_dismissals',
    'portal_migrations', 'portal_workspace_messages', 'portal_representative_requests',
    'portal_representative_submissions', 'portal_representative_messages', 'portal_degree_courses', 'portal_resource_scopes',
    'portal_blocked_emails', 'portal_block_appeals', 'portal_link_reports', 'portal_trash', 'portal_removed_categories',
    'portal_department_change_requests', 'portal_support_chat_blocks',
    'portal_lecturers', 'portal_lecturer_assignments', 'portal_lecturer_link_sets',
    'portal_lecturer_link_set_revisions', 'portal_lecturer_link_set_items'
];

export function createPlatformSchema({ getPool, insertSitePhrases }) {
    let platformSchemaPromise;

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
                    if (getPool().custom) {
                        // MySQL / MariaDB: the tables come from database/install/mysql (npm run setup:db); the PostgreSQL upgrade steps below are not run here.
                        const error = new Error(`This database has no ULLMS tables of version ${PLATFORM_SCHEMA_VERSION} yet. Run  npm run setup:db  (it builds them from database/install/mysql), then start the app again.`);
                        error.code = 'PORTAL_DATABASE_NOT_READY';
                        throw error;
                    }
                    await client.query('BEGIN');
                    await client.query("SELECT pg_advisory_xact_lock(hashtext('ullms-platform-settings-v1'))");
                    await client.query(RENAME_HOME_FLAG_SQL);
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
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_notifications (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, audience TEXT NOT NULL CHECK (audience IN ('admin', 'developer')),
                        kind TEXT NOT NULL, severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
                        title TEXT NOT NULL, message TEXT NOT NULL, dedupe_key TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), read_at TIMESTAMPTZ
                    )`);
                    await client.query('CREATE INDEX IF NOT EXISTS portal_notifications_audience_created ON public.portal_notifications (audience, created_at DESC)');
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_workspace_messages (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'developer')),
                        sender_name TEXT NOT NULL, body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
                        admin_read_at TIMESTAMPTZ, developer_read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )`);
                    await client.query('ALTER TABLE public.portal_workspace_messages ADD COLUMN IF NOT EXISTS admin_read_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS developer_read_at TIMESTAMPTZ');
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
                        `CREATE TABLE IF NOT EXISTS public.portal_staff_credentials (
                            role TEXT PRIMARY KEY CHECK (role IN ('admin', 'developer')),
                            username TEXT NOT NULL UNIQUE,
                            salt TEXT NOT NULL,
                            hash TEXT NOT NULL,
                            must_change BOOLEAN NOT NULL DEFAULT TRUE,
                            changed_by TEXT,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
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
                                 CHECK (session_type IN ('student', 'admin', 'developer', 'staff', 'manager', 'moderator', 'lecturer'));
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
                    // A deleted category is noted here so the seed below does not bring a deleted built-in category back at the next schema step.
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_removed_categories (
                            slug TEXT PRIMARY KEY,
                            removed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `INSERT INTO public.portal_resource_categories (slug, label, icon, sort_order, system_category)
                         SELECT seed.slug, seed.label, seed.icon, seed.sort_order, TRUE
                         FROM (VALUES
                             ('lectureVideo', 'Lecture videos', '▶', 10),
                             ('pastPaper', 'Past papers', '▤', 20),
                             ('lecturePresenNote', 'Lecture notes', '▧', 30),
                             ('shortNote', 'Short notes', '▤', 40),
                             ('studentHandbook', 'Student handbook', '▣', 50),
                             ('otherDocuments', 'Other documents', '▥', 60)
                         ) AS seed(slug, label, icon, sort_order)
                         WHERE NOT EXISTS (SELECT 1 FROM public.portal_removed_categories AS removed WHERE removed.slug = seed.slug)
                         ON CONFLICT (slug) DO NOTHING`
                    );
                    // Degree handbook and Timetable: ordinary (not system) categories, so the admin can rename or switch them off.
                    // A category with the same label that the admin already made by hand is left alone (no second "Timetable").
                    await client.query(
                        `INSERT INTO public.portal_resource_categories (slug, label, icon, sort_order, system_category)
                         SELECT seed.slug, seed.label, seed.icon, seed.sort_order, FALSE
                         FROM (VALUES
                             ('degreeHandbook', 'Degree handbook', '▨', 70),
                             ('timetable', 'Timetable', '◷', 80)
                         ) AS seed(slug, label, icon, sort_order)
                         WHERE NOT EXISTS (
                             SELECT 1 FROM public.portal_resource_categories AS existing
                             WHERE LOWER(existing.label) = LOWER(seed.label)
                         )
                           AND NOT EXISTS (SELECT 1 FROM public.portal_removed_categories AS removed WHERE removed.slug = seed.slug)
                         ON CONFLICT (slug) DO NOTHING`
                    );
                    // Degree courses hang under a department. A department with no active course row has one implicit course:
                    // the department itself (see lib/degree-course-store.js), so nothing is seeded.
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_degree_courses (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
                            name TEXT NOT NULL CHECK (char_length(BTRIM(name)) BETWEEN 2 AND 120),
                            code TEXT CHECK (code IS NULL OR char_length(code) <= 24),
                            duration_years SMALLINT CHECK (duration_years BETWEEN 1 AND 6),
                            sort_order INTEGER NOT NULL DEFAULT 100,
                            active BOOLEAN NOT NULL DEFAULT TRUE,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        `CREATE UNIQUE INDEX IF NOT EXISTS portal_degree_courses_department_name_unique
                         ON public.portal_degree_courses (department_id, LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')))`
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
                        `CREATE TABLE IF NOT EXISTS public.portal_representative_requests (
                            username TEXT PRIMARY KEY REFERENCES public.portal_users(username) ON DELETE CASCADE,
                            department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
                            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
                            requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            reviewed_by TEXT,
                            reviewed_at TIMESTAMPTZ
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_representative_submissions (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE,
                            department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
                            title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
                            course TEXT NOT NULL CHECK (char_length(course) BETWEEN 1 AND 160),
                            semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 8),
                            link_url TEXT NOT NULL CHECK (link_url LIKE 'https://%'),
                            note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
                            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
                            admin_note TEXT NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 500),
                            resource_id BIGINT REFERENCES public.portal_resources(id) ON DELETE SET NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            reviewed_by TEXT,
                            reviewed_at TIMESTAMPTZ
                        )`
                    );
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_representative_messages (
                            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                            username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE,
                            sender_role TEXT NOT NULL CHECK (sender_role IN ('representative', 'admin')),
                            sender_name TEXT NOT NULL,
                            body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
                            representative_read_at TIMESTAMPTZ,
                            admin_read_at TIMESTAMPTZ,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )`
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_representative_submissions_user_created ON public.portal_representative_submissions (username, created_at DESC)'
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_representative_submissions_pending ON public.portal_representative_submissions (status, created_at DESC)'
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_representative_messages_user_created ON public.portal_representative_messages (username, created_at, id)'
                    );
                    // Degree course on a student, on a representative's request and on a representative's submission. All three are
                    // optional: empty means "the department itself" (a department with fewer than two active courses asks nothing).
                    // ON DELETE RESTRICT: a course that someone belongs to cannot be deleted (it is only ever turned off).
                    await client.query(
                        `ALTER TABLE public.portal_users
                            ADD COLUMN IF NOT EXISTS degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE RESTRICT`
                    );
                    await client.query(
                        `ALTER TABLE public.portal_representative_requests
                            ADD COLUMN IF NOT EXISTS degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE RESTRICT,
                            ADD COLUMN IF NOT EXISTS updates_read_at TIMESTAMPTZ`
                    );
                    await client.query(
                        `ALTER TABLE public.portal_representative_submissions
                            ADD COLUMN IF NOT EXISTS degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE RESTRICT`
                    );
                    // Representative submissions carry the same details as an admin's "Add learning resource" form (category, any period,
                    // link type, button label, audience request), so the admin can publish them exactly as sent.
                    await client.query(`ALTER TABLE public.portal_representative_submissions
    ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'lectureVideo',
    ADD COLUMN IF NOT EXISTS link_type TEXT,
    ADD COLUMN IF NOT EXISTS audience_mode TEXT NOT NULL DEFAULT 'own',
    ADD COLUMN IF NOT EXISTS audience_course_ids BIGINT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS resent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS batch VARCHAR(20);
DO $$
DECLARE old RECORD;
BEGIN
    FOR old IN
        SELECT con.conname FROM pg_constraint AS con
        WHERE con.contype = 'c' AND con.conrelid = 'public.portal_representative_submissions'::regclass
          AND pg_get_constraintdef(con.oid) ~ 'semester' AND pg_get_constraintdef(con.oid) NOT LIKE '%<= 25%'
    LOOP
        EXECUTE format('ALTER TABLE public.portal_representative_submissions DROP CONSTRAINT %I', old.conname);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_representative_submissions_period' AND conrelid = 'public.portal_representative_submissions'::regclass) THEN
        ALTER TABLE public.portal_representative_submissions ADD CONSTRAINT portal_representative_submissions_period CHECK (semester BETWEEN 0 AND 25);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_representative_submissions_link_type' AND conrelid = 'public.portal_representative_submissions'::regclass) THEN
        ALTER TABLE public.portal_representative_submissions ADD CONSTRAINT portal_representative_submissions_link_type CHECK (link_type IS NULL OR link_type IN ('yt', 'telegram', 'drive', 'whatsapp', 'default'));
        ALTER TABLE public.portal_representative_submissions ADD CONSTRAINT portal_representative_submissions_audience CHECK (audience_mode IN ('own', 'courses', 'public'));
    END IF;
END $$;
`);
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_users_degree_course ON public.portal_users (degree_course_id) WHERE degree_course_id IS NOT NULL'
                    );
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_representative_requests_degree_course ON public.portal_representative_requests (degree_course_id) WHERE degree_course_id IS NOT NULL'
                    );
                    await ensureDegreePlanColumns(client);
                    // Lecturer identities and academic Link Sets. A published set is exposed through one portal_resources row.
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_lecturers (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                        username TEXT NOT NULL UNIQUE,
                        display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
                        email TEXT,
                        password_salt TEXT NOT NULL,
                        password_hash TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deactivated')),
                        must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
                        created_by TEXT,
                        last_login_at TIMESTAMPTZ,
                        deactivated_at TIMESTAMPTZ,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )`);
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_lecturer_assignments (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                        lecturer_id BIGINT NOT NULL REFERENCES public.portal_lecturers(id) ON DELETE CASCADE,
                        department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
                        degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE RESTRICT,
                        active BOOLEAN NOT NULL DEFAULT TRUE,
                        created_by TEXT,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )`);
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_lecturer_link_sets (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                        lecturer_id BIGINT NOT NULL REFERENCES public.portal_lecturers(id) ON DELETE CASCADE,
                        public_id VARCHAR(40) NOT NULL UNIQUE,
                        current_revision_id BIGINT,
                        published_revision_id BIGINT,
                        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published','changes_requested','archived')),
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )`);
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_lecturer_link_set_revisions (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                        set_id BIGINT NOT NULL REFERENCES public.portal_lecturer_link_sets(id) ON DELETE CASCADE,
                        revision_no INTEGER NOT NULL CHECK (revision_no >= 1),
                        assignment_id BIGINT REFERENCES public.portal_lecturer_assignments(id) ON DELETE RESTRICT,
                        department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
                        degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE RESTRICT,
                        title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
                        description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
                        subject_title TEXT NOT NULL CHECK (char_length(subject_title) BETWEEN 1 AND 160),
                        category TEXT NOT NULL,
                        semester SMALLINT NOT NULL CHECK (semester BETWEEN 0 AND 25),
                        batch VARCHAR(20),
                        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published','changes_requested','archived')),
                        review_note TEXT NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 500),
                        submitted_at TIMESTAMPTZ,
                        reviewed_at TIMESTAMPTZ,
                        reviewed_by TEXT,
                        resource_id BIGINT REFERENCES public.portal_resources(id) ON DELETE SET NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        UNIQUE (set_id, revision_no)
                    )`);
                    await client.query(`CREATE TABLE IF NOT EXISTS public.portal_lecturer_link_set_items (
                        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                        revision_id BIGINT NOT NULL REFERENCES public.portal_lecturer_link_set_revisions(id) ON DELETE CASCADE,
                        label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
                        description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
                        url TEXT NOT NULL CHECK (url LIKE 'https://%'),
                        link_type TEXT NOT NULL DEFAULT 'default' CHECK (link_type IN ('yt','telegram','drive','whatsapp','default')),
                        sort_order INTEGER NOT NULL DEFAULT 0,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )`);
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_assignments_owner ON public.portal_lecturer_assignments (lecturer_id, active)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_assignments_scope ON public.portal_lecturer_assignments (department_id, degree_course_id)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_link_sets_owner_updated ON public.portal_lecturer_link_sets (lecturer_id, updated_at DESC)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_link_sets_status ON public.portal_lecturer_link_sets (status, updated_at DESC)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_link_revisions_status ON public.portal_lecturer_link_set_revisions (status, submitted_at DESC)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_link_revisions_resource ON public.portal_lecturer_link_set_revisions (resource_id)');
                    await client.query('CREATE INDEX IF NOT EXISTS portal_lecturer_link_items_revision ON public.portal_lecturer_link_set_items (revision_id, sort_order, id)');

                    // The names a degree had before (lib/degree-names.js). A degree keeps one row for its whole life, so a rename or an
                    // extension of the name moves no past paper; the old names only help students and the starter list loader recognise it.
                    await client.query(
                        `ALTER TABLE public.portal_degree_courses
                            ADD COLUMN IF NOT EXISTS previous_names TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(previous_names) <= 10)`
                    );
                    // The starter default rows: faculties, departments and degree courses of lib/starter-degree-seed.js. Only what is missing is added
                    // (matched by name, a former name counts), nothing is changed or deleted; supabase/schema.sql carries the same text.
                    for (const statement of starterSeedStatements()) await client.query(statement);
                    // Who else sees a resource, next to "everyone" and "these departments": a whole university, a whole faculty or one
                    // degree course. Exactly one of the three columns is set on a row. A resource with no row here and no department
                    // row is seen by nobody, so deleting a course, faculty or university hides its material instead of showing it to all.
                    await client.query(
                        `CREATE TABLE IF NOT EXISTS public.portal_resource_scopes (
                            resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
                            university_id BIGINT REFERENCES public.portal_universities(id) ON DELETE CASCADE,
                            faculty_id BIGINT REFERENCES public.portal_faculties(id) ON DELETE CASCADE,
                            degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE CASCADE,
                            CONSTRAINT portal_resource_scopes_one_level CHECK (num_nonnulls(university_id, faculty_id, degree_course_id) = 1)
                        )`
                    );
                    await client.query(
                        'CREATE UNIQUE INDEX IF NOT EXISTS portal_resource_scopes_course_unique ON public.portal_resource_scopes (resource_id, degree_course_id) WHERE degree_course_id IS NOT NULL'
                    );
                    await client.query(
                        'CREATE UNIQUE INDEX IF NOT EXISTS portal_resource_scopes_faculty_unique ON public.portal_resource_scopes (resource_id, faculty_id) WHERE faculty_id IS NOT NULL'
                    );
                    await client.query(
                        'CREATE UNIQUE INDEX IF NOT EXISTS portal_resource_scopes_university_unique ON public.portal_resource_scopes (resource_id, university_id) WHERE university_id IS NOT NULL'
                    );
                    await client.query('CREATE INDEX IF NOT EXISTS portal_resource_scopes_resource ON public.portal_resource_scopes (resource_id)');
                    await client.query(
                        'CREATE INDEX IF NOT EXISTS portal_resource_scopes_course ON public.portal_resource_scopes (degree_course_id) WHERE degree_course_id IS NOT NULL'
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
                            ADD COLUMN IF NOT EXISTS announcements_read_at TIMESTAMPTZ,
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
                    CHECK (current_semester IS NULL OR current_semester BETWEEN 1 AND 25) NOT VALID;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_users_gender_values' AND conrelid = 'public.portal_users'::regclass) THEN
                ALTER TABLE public.portal_users ADD CONSTRAINT portal_users_gender_values
                    CHECK (gender IS NULL OR gender IN ('female', 'male', 'other', 'prefer_not_to_say')) NOT VALID;
            END IF;
        END $$`);
        // Tables that point at a student by username follow a username change; safe to run again (the same step is in supabase/schema.sql).
        await client.query(`DO $$
DECLARE fk RECORD;
BEGIN
    FOR fk IN
        SELECT con.conrelid::regclass AS table_name, con.conname, pg_get_constraintdef(con.oid) AS definition
        FROM pg_constraint AS con
        WHERE con.contype = 'f' AND con.confrelid = 'public.portal_users'::regclass
          AND pg_get_constraintdef(con.oid) NOT LIKE '%ON UPDATE CASCADE%'
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.table_name, fk.conname);
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s ON UPDATE CASCADE', fk.table_name, fk.conname, fk.definition);
    END LOOP;
END $$;`);
        // Announcements the admin keeps for good (the others are deleted after the number of days chosen in the admin).
        await client.query('ALTER TABLE public.portal_announcements ADD COLUMN IF NOT EXISTS keep_forever BOOLEAN NOT NULL DEFAULT FALSE');
        // Announcements for one university, department or semester only (empty = every student); an announcement may also start later.
        await client.query(
            `ALTER TABLE public.portal_announcements
             ADD COLUMN IF NOT EXISTS audience_university_id BIGINT,
             ADD COLUMN IF NOT EXISTS audience_department_id BIGINT,
             ADD COLUMN IF NOT EXISTS audience_semester SMALLINT`
        );
        // A blocked student can ask the admin to look at the block again.
        await client.query(
            `CREATE TABLE IF NOT EXISTS public.portal_block_appeals (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE ON UPDATE CASCADE,
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                decided_at TIMESTAMPTZ,
                decided_by TEXT
            )`
        );
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS portal_block_appeals_one_pending ON public.portal_block_appeals (username) WHERE status = \'pending\'');
        await client.query(`-- Library periods: semester 0 = COM (resources for every student; never a student's own semester) and 9 = Pre-academic.
-- The old 1-8 checks are replaced; who added a resource is kept; a student can give the date of campus registration.
DO $$
DECLARE old RECORD;
BEGIN
    FOR old IN
        SELECT con.conrelid::regclass AS table_name, con.conname
        FROM pg_constraint AS con
        WHERE con.contype = 'c' AND con.conrelid IN ('public.portal_users'::regclass, 'public.portal_resources'::regclass)
          AND pg_get_constraintdef(con.oid) ~ '(^|[^_a-z])(current_)?semester [>=<]'
          AND pg_get_constraintdef(con.oid) NOT LIKE '%<= 25%'
    LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', old.table_name, old.conname);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_users_semester_range' AND conrelid = 'public.portal_users'::regclass) THEN
        ALTER TABLE public.portal_users ADD CONSTRAINT portal_users_semester_range
            CHECK (current_semester IS NULL OR current_semester BETWEEN 1 AND 25) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_resources_semester_range' AND conrelid = 'public.portal_resources'::regclass) THEN
        ALTER TABLE public.portal_resources ADD CONSTRAINT portal_resources_semester_range CHECK (semester BETWEEN 0 AND 25);
    END IF;
END $$;
ALTER TABLE public.portal_resources ADD COLUMN IF NOT EXISTS added_by TEXT, ADD COLUMN IF NOT EXISTS added_role TEXT;
-- Which batch a link was made for (e.g. 20/21, 24). Optional free text, at most 20 characters; the admin's Batch filter reads the distinct values.
ALTER TABLE public.portal_resources ADD COLUMN IF NOT EXISTS batch VARCHAR(20);
CREATE INDEX IF NOT EXISTS portal_resources_batch_idx ON public.portal_resources (category, batch) WHERE batch IS NOT NULL;
ALTER TABLE public.portal_users ADD COLUMN IF NOT EXISTS campus_registered_on DATE;
-- The student's personal recovery e-mail (optional; older accounts have none). A password reset link goes here when it is set.
ALTER TABLE public.portal_users ADD COLUMN IF NOT EXISTS recovery_email TEXT;
`);
        // Link health: the last check of each link, and the "this link is broken" reports from students.
        await client.query(
            `ALTER TABLE public.portal_resources
             ADD COLUMN IF NOT EXISTS link_status TEXT,
             ADD COLUMN IF NOT EXISTS link_status_code INTEGER,
             ADD COLUMN IF NOT EXISTS link_checked_at TIMESTAMPTZ`
        );
        await client.query(
            `CREATE TABLE IF NOT EXISTS public.portal_link_reports (
                resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
                username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE ON UPDATE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY (resource_id, username)
            )`
        );
        // Recycle bin: a copy of every deleted item, kept for 30 days so it can be put back.
        await client.query(
            `CREATE TABLE IF NOT EXISTS public.portal_trash (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                kind TEXT NOT NULL,
                label TEXT NOT NULL,
                snapshot JSONB NOT NULL,
                deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )`
        );
        await client.query('CREATE INDEX IF NOT EXISTS portal_trash_kind_deleted ON public.portal_trash (kind, deleted_at DESC)');
        // Blocking a student for a while or for good, and refusing sign-ups from a blocked e-mail address.
        await client.query(
            `ALTER TABLE public.portal_users
             ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ,
             ADD COLUMN IF NOT EXISTS blocked_permanent BOOLEAN NOT NULL DEFAULT FALSE,
             ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ,
             ADD COLUMN IF NOT EXISTS block_reason TEXT`
        );
        await client.query(
            `CREATE TABLE IF NOT EXISTS public.portal_blocked_emails (
                email TEXT PRIMARY KEY,
                username TEXT,
                blocked_until TIMESTAMPTZ,
                reason TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )`
        );
        // N-07: a student asks to change the department while the admin's switch says "Approve required"; the admin approves or declines.
        await client.query(
            `CREATE TABLE IF NOT EXISTS public.portal_department_change_requests (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                username TEXT NOT NULL REFERENCES public.portal_users(username) ON DELETE CASCADE ON UPDATE CASCADE,
                change JSONB NOT NULL,
                from_label TEXT NOT NULL DEFAULT '',
                to_label TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                decided_at TIMESTAMPTZ,
                decided_by TEXT,
                seen_at TIMESTAMPTZ
            )`
        );
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS portal_department_change_one_pending ON public.portal_department_change_requests (username) WHERE status = \'pending\'');
        // N-05: a broken-link report is a small ticket: open -> reviewing -> fixed / ignored. The student is told of each decision once (seen_at).
        await client.query(
            `ALTER TABLE public.portal_link_reports
             ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open',
             ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ,
             ADD COLUMN IF NOT EXISTS decided_by TEXT,
             ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ`
        );
        await client.query(
            `DO $$ BEGIN
                ALTER TABLE public.portal_link_reports ADD CONSTRAINT portal_link_reports_status_check CHECK (status IN ('open', 'reviewing', 'fixed', 'ignored'));
            EXCEPTION WHEN duplicate_object THEN NULL; END $$`
        );
        await client.query('CREATE INDEX IF NOT EXISTS portal_link_reports_status ON public.portal_link_reports (status, created_at DESC)');
        // S-08: an optional picture for a subject (an https address or one of the sample pictures), kept on the links of that subject.
        // S-10: the clicks of one student, newest first ("continue where you left off"); portal_resource_clicks already holds the username.
        await client.query('ALTER TABLE public.portal_resources ADD COLUMN IF NOT EXISTS subject_image_url TEXT');
        await client.query('CREATE INDEX IF NOT EXISTS portal_resource_clicks_user_date ON public.portal_resource_clicks (username, clicked_at DESC)');
        // CTL-02: per-student support chat block/unblock.
        await client.query(`CREATE TABLE IF NOT EXISTS public.portal_support_chat_blocks (
            username TEXT PRIMARY KEY REFERENCES public.portal_users(username) ON DELETE CASCADE ON UPDATE CASCADE,
            blocked_until TIMESTAMPTZ, blocked_permanent BOOLEAN NOT NULL DEFAULT FALSE,
            reason TEXT, blocked_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`);
        await client.query('CREATE INDEX IF NOT EXISTS portal_support_chat_blocks_until ON public.portal_support_chat_blocks (blocked_until) WHERE blocked_until IS NOT NULL');
        // CTL-04 / CTL-05: soft-remove & unified state columns for students and representatives.
        await client.query('ALTER TABLE public.portal_users ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS removed_by TEXT, ADD COLUMN IF NOT EXISTS removed_reason TEXT');
        await client.query(`ALTER TABLE public.portal_representative_requests
            ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS blocked_permanent BOOLEAN NOT NULL DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS state_reason TEXT, ADD COLUMN IF NOT EXISTS state_by TEXT, ADD COLUMN IF NOT EXISTS state_at TIMESTAMPTZ`);
        // DEG-06 / UX-05 / UX-06: study_year, optional semester, exclusive check, admin_only visibility, category semester_wise toggle.
        await client.query('ALTER TABLE public.portal_resource_categories ADD COLUMN IF NOT EXISTS semester_wise BOOLEAN NOT NULL DEFAULT TRUE');
        await client.query('ALTER TABLE public.portal_resources ADD COLUMN IF NOT EXISTS study_year SMALLINT, ADD COLUMN IF NOT EXISTS admin_only BOOLEAN NOT NULL DEFAULT FALSE');
        await client.query('ALTER TABLE public.portal_resources ALTER COLUMN semester DROP NOT NULL');
        await client.query(`DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_resources_study_year_range' AND conrelid = 'public.portal_resources'::regclass) THEN
                ALTER TABLE public.portal_resources ADD CONSTRAINT portal_resources_study_year_range CHECK (study_year IS NULL OR study_year BETWEEN 1 AND 4);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_resources_period_exclusive' AND conrelid = 'public.portal_resources'::regclass) THEN
                ALTER TABLE public.portal_resources ADD CONSTRAINT portal_resources_period_exclusive CHECK (NOT (semester IS NOT NULL AND study_year IS NOT NULL));
            END IF;
            IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'portal_resources_unique_link' AND indexdef NOT LIKE '%study_year%') THEN
                DROP INDEX public.portal_resources_unique_link;
            END IF;
        END $$`);
        await client.query('CREATE UNIQUE INDEX IF NOT EXISTS portal_resources_unique_link ON public.portal_resources (category, COALESCE(semester, -1), COALESCE(study_year, 0), LOWER(subject_title), link_url)');
        await client.query('CREATE INDEX IF NOT EXISTS portal_resources_period_lookup ON public.portal_resources (category, semester, study_year) WHERE active');
        for (const table of PROTECTED_TABLES) await client.query(`ALTER TABLE IF EXISTS public.${table} ENABLE ROW LEVEL SECURITY`);
        await client.query('INSERT INTO public.portal_migrations (migration_id) VALUES ($1) ON CONFLICT DO NOTHING', [PLATFORM_SCHEMA_VERSION]);
    }

    return { ensurePlatformSchema };
}
