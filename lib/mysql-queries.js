// Hand-written MySQL / MariaDB versions of the few statements the PostgreSQL text cannot be translated for
// (a WITH that changes data, ON CONFLICT ... WHERE, unnest(), pg_stat views ...). Everything else is translated automatically (database/dialect).
//
// How a statement gets here: its PostgreSQL text starts with a marker comment  /*mysql:name*/ . PostgreSQL ignores the comment and runs the text as it is;
// the MySQL pool finds the marker and calls overrides[name](ctx, params) instead of translating. ctx (see database/engines/mysql.js):
//   ctx.query(pgText, params)   PostgreSQL text, translated like any statement          ctx.run(mysqlText, params)  MySQL text with $1 placeholders, as it is
//   ctx.transaction(work)       one transaction (joins the caller's when there is one)  ctx.literal(value)           a value as SQL text
// An override answers { rows, rowCount } exactly like the PostgreSQL statement did. tests/mysql-queries.test.js checks that every marker has an override and back.
import { visibleToStudentSql } from './resource-scope.js';

const isUnique = error => error?.code === '23505';
const none = { rows: [], rowCount: 0 };
const rowsOf = rows => ({ rows, rowCount: rows.length });

// ---- conditional upserts:  INSERT ... ON CONFLICT (key) DO UPDATE ... WHERE <condition>  ----
// MySQL cannot say "update only when". So: UPDATE the row when the condition holds, otherwise INSERT, and a duplicate means "left as it was".
function tokenUpsert(table) {
    return async (ctx, [tokenHash, username, ttlSeconds]) => {
        const updated = await ctx.run(
            `UPDATE ${table} SET token_hash = $1, expires_at = NOW() + INTERVAL ($3) SECOND, created_at = NOW()
             WHERE username = $2 AND created_at < NOW() - INTERVAL 1 MINUTE`, [tokenHash, username, ttlSeconds]);
        if (updated.rowCount > 0) return rowsOf([{ username }]);
        try {
            await ctx.run(`INSERT INTO ${table} (token_hash, username, expires_at) VALUES ($1, $2, NOW() + INTERVAL ($3) SECOND)`, [tokenHash, username, ttlSeconds]);
            return rowsOf([{ username }]);
        } catch (error) {
            if (isUnique(error)) return none;
            throw error;
        }
    };
}

async function insertOrNone(ctx, text, params, row) {
    try {
        const result = await ctx.run(text, params);
        return result.rowCount > 0 ? rowsOf([row]) : none;
    } catch (error) {
        if (isUnique(error)) return none;
        throw error;
    }
}

// ---- trash (Recycle bin): the delete and its copy, in one transaction ----
const pad = (value, size = 2) => String(value).padStart(size, '0');
/** "2026-11-28T10:00:00.000Z" (what the bin stores) -> "2026-11-28 10:00:00.000000" (what a DATETIME column takes). */
function mysqlDateTime(value) {
    const date = new Date(value);
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}000`;
}
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

/** Writes one snapshot row back into its table (the MySQL form of INSERT ... SELECT (jsonb_populate_record(NULL::table, snapshot)).*). */
export async function insertSnapshotRow(ctx, table, row) {
    const columns = (await ctx.meta(table)).columns;
    const names = Object.keys(row).filter(name => columns.includes(name));
    const values = names.map(name => {
        const value = row[name];
        if (value === null || value === undefined) return 'NULL';
        if (typeof value === 'string' && ISO_DATE_TIME.test(value)) return ctx.literal(mysqlDateTime(value));
        if (typeof value === 'object') return ctx.literal(JSON.stringify(value));
        return ctx.literal(value);
    });
    await ctx.exec(`INSERT INTO \`${table}\` (${names.map(name => `\`${name}\``).join(', ')}) VALUES (${values.join(', ')})`);
}

async function copyToTrash(ctx, kind, label, snapshot) {
    await ctx.run('INSERT INTO portal_trash (kind, label, snapshot) VALUES ($1, $2, $3)', [kind, String(label ?? '').slice(0, 200), JSON.stringify(snapshot)]);
}

/** `DELETE ... RETURNING *` plus the bin copy for one table (the simple sites; see deleteIntoTrash in lib/trash-sql.js). */
export function deleteIntoTrashMysql(ctx, { table, alias, where, params, kind, label }) {
    return ctx.transaction(async () => {
        const doomed = await ctx.query(`SELECT ${alias}.* FROM ${table} AS ${alias} WHERE ${where} FOR UPDATE`, params);
        if (!doomed.rows.length) return none;
        const deleted = await ctx.query(`DELETE FROM ${table} AS ${alias} WHERE ${where}`, params);
        if (!deleted.rowCount) return none;
        for (const row of doomed.rows) await copyToTrash(ctx, kind, label(row), row);
        return rowsOf(doomed.rows.map(row => ({ id: row.id })));
    });
}

const overrides = {
    'password-reset-token': tokenUpsert('portal_password_resets'),
    'email-verification-token': tokenUpsert('portal_email_verifications'),

    // Use a token once: delete it, then change the account it belongs to.
    'email-verify': (ctx, [tokenHash]) => ctx.transaction(async () => {
        const used = await ctx.query('DELETE FROM portal_email_verifications WHERE token_hash = $1 AND expires_at > NOW() RETURNING username', [tokenHash]);
        if (!used.rows.length) return none;
        return ctx.query('UPDATE portal_users SET email_verified = TRUE WHERE username = $1 RETURNING username', [used.rows[0].username]);
    }),

    'password-reset-use': (ctx, [tokenHash, salt, hash]) => ctx.transaction(async () => {
        const used = await ctx.query('DELETE FROM portal_password_resets WHERE token_hash = $1 AND expires_at > NOW() RETURNING username', [tokenHash]);
        if (!used.rows.length) return none;
        const { username } = used.rows[0];
        // A lock that the failed sign-ins caused is lifted by a new password; a lock an admin set stays. Decided first, so the assignments below do not read each other.
        const state = await ctx.query(`SELECT (account_locked AND lock_reason LIKE 'Locked after%') AS lifts FROM portal_users WHERE username = $1 FOR UPDATE`, [username]);
        if (!state.rows.length) return none;
        const lifts = Boolean(state.rows[0].lifts);
        const updated = await ctx.query(
            `UPDATE portal_users SET password_salt = $2, password_hash = $3, failed_login_count = 0, last_failed_login_at = NULL,
                    account_locked = CASE WHEN $4 THEN FALSE ELSE account_locked END, locked_at = CASE WHEN $4 THEN NULL ELSE locked_at END,
                    locked_device_hash = CASE WHEN $4 THEN NULL ELSE locked_device_hash END, lock_reason = CASE WHEN $4 THEN NULL ELSE lock_reason END
             WHERE username = $1 RETURNING username`, [username, salt, hash, lifts]);
        await ctx.query(`DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'`, [username]);
        return updated;
    }),

    'password-change': (ctx, [username, salt, hash, keepTokenHash]) => ctx.transaction(async () => {
        const updated = await ctx.query('UPDATE portal_users SET password_salt = $2, password_hash = $3 WHERE username = $1 RETURNING username', [username, salt, hash]);
        if (!updated.rows.length) return none;
        await ctx.query(`DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student' AND token_hash <> $2`, [username, keepTokenHash]);
        return updated;
    }),

    // A failed sign-in: count it, lock the account at the limit. The old values are read first (locked), then the new ones written in one UPDATE.
    'login-failure': (ctx, [username, deviceHash, limit]) => ctx.transaction(async () => {
        const before = await ctx.query(
            `SELECT account_locked AS was_locked,
                    CASE WHEN last_failed_login_at IS NULL OR last_failed_login_at < NOW() - INTERVAL '24 hours' THEN 0 ELSE failed_login_count END AS base_count
             FROM portal_users WHERE username = $1 FOR UPDATE`, [username]);
        if (!before.rows.length) return none;
        const wasLocked = Boolean(before.rows[0].was_locked);
        const count = Number(before.rows[0].base_count) + 1;
        const lockNow = !wasLocked && count >= Number(limit);
        await ctx.query(
            `UPDATE portal_users SET failed_login_count = $2, last_failed_login_at = NOW(), account_locked = $3,
                    locked_at = CASE WHEN $4 THEN NOW() ELSE locked_at END,
                    lock_reason = CASE WHEN $4 THEN $5 ELSE lock_reason END,
                    locked_device_hash = CASE WHEN $4 THEN $6 ELSE locked_device_hash END
             WHERE username = $1`, [username, count, wasLocked || count >= Number(limit), lockNow, `Locked after ${Number(limit)} failed login attempts`, deviceHash]);
        return rowsOf([{ failed_count: count, locked: wasLocked || count >= Number(limit), newly_locked: lockNow }]);
    }),

    // Pin a resource to a student's list: the student must be allowed to see it and have fewer than 5 pins; pinning twice changes nothing.
    'pin-resource': (ctx, [username, resourceId, departmentId, degreeCourseId]) => ctx.transaction(async () => {
        const allowed = await ctx.query(
            `SELECT resource.id FROM portal_resources AS resource WHERE resource.id = $2 AND resource.active = TRUE AND ${visibleToStudentSql('resource', '$3', '$4')}`,
            [username, resourceId, departmentId, degreeCourseId]);
        if (!allowed.rows.length) return none;
        const capacity = await ctx.run('SELECT COUNT(*) AS total FROM portal_user_pins WHERE username = $1', [username]);
        if (Number(capacity.rows[0].total) >= 5) return none;
        return insertOrNone(ctx, 'INSERT INTO portal_user_pins (username, resource_id) VALUES ($1, $2)', [username, allowed.rows[0].id], { resource_id: allowed.rows[0].id });
    }),

    'link-report': async (ctx, [resourceId, username]) => ctx.transaction(async () => {
        // A report that was closed (fixed / ignored) opens again; an open one is left alone; a new one is added for an active link.
        const reopened = await ctx.run(
            `UPDATE portal_link_reports SET status = 'open', created_at = NOW(), decided_at = NULL, decided_by = NULL, seen_at = NULL
             WHERE resource_id = $1 AND username = $2 AND status IN ('fixed', 'ignored') AND EXISTS (SELECT 1 FROM portal_resources WHERE id = $1 AND active = TRUE)`, [resourceId, username]);
        if (reopened.rowCount > 0) return rowsOf([{ resource_id: resourceId }]);
        return insertOrNone(ctx, `INSERT INTO portal_link_reports (resource_id, username) SELECT resource.id, $2 FROM portal_resources AS resource WHERE resource.id = $1 AND resource.active = TRUE`,
            [resourceId, username], { resource_id: resourceId });
    }),

    'representative-request': async (ctx, [username, departmentId, degreeCourseId]) => ctx.transaction(async () => {
        // A rejected request can be sent again; a pending or approved one stays as it is.
        const again = await ctx.run(
            `UPDATE portal_representative_requests SET department_id = $2, degree_course_id = $3, status = 'pending', requested_at = NOW(), reviewed_by = NULL, reviewed_at = NULL
             WHERE username = $1 AND status = 'rejected'`, [username, departmentId, degreeCourseId]);
        if (again.rowCount > 0) return rowsOf([{ status: 'pending' }]);
        return insertOrNone(ctx, `INSERT INTO portal_representative_requests (username, department_id, degree_course_id, status) VALUES ($1, $2, $3, 'pending')`,
            [username, departmentId, degreeCourseId], { status: 'pending' });
    }),

    // The students' sign-ups of the last 14 days, one row per day (days without a sign-up count 0).
    'signups-by-day': async (ctx, [requested = 13] = []) => {
        const backDays = [6, 13, 29, 89].includes(Number(requested)) ? Number(requested) : 13;
        const result = await ctx.run(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS user_count FROM portal_users WHERE created_at >= CURRENT_DATE - INTERVAL ${backDays} DAY GROUP BY 1`, []);
        const counts = new Map(result.rows.map(row => [row.date, Number(row.user_count)]));
        const rows = [];
        for (let back = backDays; back >= 0; back -= 1) {
            const day = new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
            rows.push({ date: day, user_count: counts.get(day) || 0 });
        }
        return rowsOf(rows);
    },

    // Database size, connections and the biggest tables (Developer > Database).
    'database-metrics': async ctx => {
        const one = async text => (await ctx.run(text, [])).rows[0] || {};
        const size = await one('SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes, COUNT(*) AS tables FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = \'BASE TABLE\'');
        const perUser = await one(`SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes FROM information_schema.tables WHERE table_schema = DATABASE()
            AND table_name IN ('portal_users', 'portal_sessions', 'portal_email_verifications', 'portal_password_resets', 'portal_auth_throttles', 'portal_request_limits')`);
        const connections = (await ctx.run('SHOW STATUS LIKE \'Threads_connected\'', [])).rows[0] || {};
        const uptime = (await ctx.run('SHOW GLOBAL STATUS LIKE \'Uptime\'', [])).rows[0] || {};
        const limit = (await ctx.run('SELECT @@max_connections AS value', [])).rows[0] || {};
        const counts = await one(`SELECT (SELECT COUNT(*) FROM portal_users) AS account_count, (SELECT COUNT(*) FROM portal_resources) AS resource_count,
            (SELECT COUNT(*) FROM portal_sessions WHERE expires_at > NOW()) AS active_session_count`);
        const bytes = Number(size.bytes);
        const unit = bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
        return rowsOf([{
            database_name: (await one('SELECT DATABASE() AS name')).name, server_version: (await one('SELECT VERSION() AS v')).v,
            database_size_bytes: String(bytes), database_size_pretty: unit,
            max_connections: Number(limit.value), current_connections: Number(connections.Value ?? connections.value ?? 0), uptime_seconds: String(Number(uptime.Value ?? uptime.value ?? 0)),
            account_count: Number(counts.account_count), resource_count: Number(counts.resource_count), active_session_count: Number(counts.active_session_count),
            public_table_count: Number(size.tables), per_user_bytes: String(Number(perUser.bytes))
        }]);
    },
    'database-tables': async ctx => {
        const result = await ctx.run(`SELECT table_name AS table_name, data_length + index_length AS total_bytes, table_rows AS estimated_rows
            FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY total_bytes DESC LIMIT 15`, []);
        return rowsOf(result.rows.map(row => ({ table_name: row.table_name ?? row.TABLE_NAME, total_bytes: String(Number(row.total_bytes ?? row.TOTAL_BYTES)), estimated_rows: String(Number(row.estimated_rows ?? row.ESTIMATED_ROWS ?? 0)) })));
    },
    'storage-size': async ctx => rowsOf([{ bytes: String(Number(((await ctx.run('SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes FROM information_schema.tables WHERE table_schema = DATABASE()', [])).rows[0] || {}).bytes) || 0) }]),
    // The size of the support chat tables (Admin > Data & storage, when the chat is kept in the main database).
    'support-chat-size': async ctx => rowsOf([{ bytes: String(Number(((await ctx.run("SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE 'portal\\_support\\_%'", [])).rows[0] || {}).bytes) || 0) }]),
    'storage-tables': async ctx => {
        const result = await ctx.run(`SELECT table_name AS name, table_rows AS row_count, data_length + index_length AS bytes FROM information_schema.tables
            WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY bytes DESC LIMIT 12`, []);
        return rowsOf(result.rows.map(row => ({ name: row.name ?? row.NAME, rows: String(Number(row.row_count ?? row.ROW_COUNT ?? 0)), bytes: String(Number(row.bytes ?? row.BYTES)) })));
    },

    // Hacker hall: the sources of the trap hits with their latest details.
    'trap-sources': async (ctx, [days]) => {
        const result = await ctx.query(
            `SELECT subject AS source, COUNT(*) AS hits, COUNT(DISTINCT device_hash) AS devices, MIN(created_at) AS first_seen, MAX(created_at) AS last_seen,
                    SUBSTRING_INDEX(GROUP_CONCAT(detail ORDER BY created_at DESC SEPARATOR '\u001f'), '\u001f', 4) AS samples,
                    SUBSTRING_INDEX(GROUP_CONCAT(device_hash ORDER BY created_at DESC SEPARATOR '\u001f'), '\u001f', 1) AS last_device
             FROM portal_security_events WHERE event_type = 'trap_hit' AND created_at > NOW() - ($1 * INTERVAL '1 day')
             GROUP BY subject ORDER BY hits DESC, last_seen DESC LIMIT 50`, [days]);
        return rowsOf(result.rows.map(row => ({ ...row, hits: Number(row.hits), devices: Number(row.devices), samples: row.samples == null ? null : String(row.samples).split('\u001f') })));
    },

    // The representative videos waiting for the admin; the names of the degrees they are meant for are looked up here (no array columns in MySQL).
    'pending-submissions': async ctx => {
        const result = await ctx.query(
            `SELECT submission.id, submission.username, COALESCE(NULLIF(student.display_name, ''), student.username) AS representative_name,
                    submission.department_id, department.name AS department, submission.degree_course_id, degree_course.name AS degree_course,
                    submission.title, submission.course, submission.semester, submission.link_url, submission.note, submission.status,
                    submission.category, submission.link_type, submission.audience_mode, submission.batch, submission.audience_course_ids,
                    submission.admin_note, submission.created_at
             FROM portal_representative_submissions AS submission
             JOIN portal_users AS student ON student.username = submission.username
             JOIN portal_departments AS department ON department.id = submission.department_id
             LEFT JOIN portal_degree_courses AS degree_course ON degree_course.id = submission.degree_course_id
             WHERE submission.status = 'pending' ORDER BY submission.created_at, submission.id LIMIT 200`);
        const wanted = [...new Set(result.rows.flatMap(row => (Array.isArray(row.audience_course_ids) ? row.audience_course_ids : []).map(String)))];
        const names = new Map();
        if (wanted.length) for (const row of (await ctx.query('SELECT id, name FROM portal_degree_courses WHERE id = ANY($1::BIGINT[])', [wanted])).rows) names.set(String(row.id), row.name);
        return rowsOf(result.rows.map(({ audience_course_ids: ids, ...row }) => ({
            ...row, audience_course_names: (Array.isArray(ids) ? ids : []).map(id => names.get(String(id))).filter(Boolean).sort((a, b) => a.localeCompare(b))
        })));
    },

    // Admin drags the category rows: every listed slug gets 10, 20, 30 ... in the order sent.
    'category-order': (ctx, [slugs]) => ctx.transaction(async () => {
        const existing = (await ctx.query('SELECT slug FROM portal_resource_categories ORDER BY slug FOR UPDATE')).rows;
        if (existing.length !== slugs.length || existing.some(row => !slugs.includes(row.slug))) return { rows: [], rowCount: 0 };
        let changed = 0;
        for (let index = 0; index < slugs.length; index += 1) {
            const result = await ctx.run('UPDATE portal_resource_categories SET sort_order = $2 WHERE slug = $1', [slugs[index], (index + 1) * 10]);
            changed += result.rowCount;
        }
        return { rows: [], rowCount: changed };
    }),

    'site-phrases': async (ctx, [phrases]) => {
        let added = 0;
        for (let start = 0; start < phrases.length; start += 200) {
            const rows = phrases.slice(start, start + 200).map(phrase => `(${ctx.literal(phrase)}, ${ctx.literal(phrase)}, '', '', ${ctx.literal(JSON.stringify({ en: phrase }))})`);
            const result = await ctx.exec(`INSERT IGNORE INTO portal_translations (source_text, english_text, sinhala_text, combined_text, translations) VALUES ${rows.join(', ')}`);
            added += result.rowCount;
        }
        return { rows: [], rowCount: added };
    },

    // Admin imports a list of students with their new semester: one UPDATE per 300 students, only the ones that really change.
    'student-semesters': async (ctx, [usernames, semesters]) => {
        let changed = 0;
        for (let start = 0; start < usernames.length; start += 300) {
            const pairs = usernames.slice(start, start + 300).map((username, index) => `SELECT ${ctx.literal(username)} AS username, ${ctx.literal(Number(semesters[start + index]))} AS semester`);
            const result = await ctx.exec(`UPDATE portal_users AS student JOIN (${pairs.join(' UNION ALL ')}) AS change_to ON student.username = change_to.username
                SET student.current_semester = change_to.semester WHERE NOT (student.current_semester <=> change_to.semester)`);
            changed += result.rowCount;
        }
        return { rows: [], rowCount: changed };
    },

    // The Recycle bin: restore one row, and the audience a resource had.
    'trash-restore-row': async (ctx, [row], text) => { await insertSnapshotRow(ctx, /INSERT INTO\s+([A-Za-z0-9_]+)/.exec(text)[1], JSON.parse(row)); return { rows: [], rowCount: 1 }; },
    'resource-scopes-restore': async (ctx, [resourceId, scopesJson]) => {
        let restored = 0;
        for (const scope of JSON.parse(scopesJson)) {
            const [university, faculty, course] = ['university_id', 'faculty_id', 'degree_course_id'].map(key => (scope[key] === null || scope[key] === undefined ? null : Number(scope[key])));
            const result = await ctx.run(
                `INSERT IGNORE INTO portal_resource_scopes (resource_id, university_id, faculty_id, degree_course_id)
                 SELECT $1, $2, $3, $4 FROM DUAL
                 WHERE ($2 IS NULL OR EXISTS (SELECT 1 FROM portal_universities WHERE id = $2))
                   AND ($3 IS NULL OR EXISTS (SELECT 1 FROM portal_faculties WHERE id = $3))
                   AND ($4 IS NULL OR EXISTS (SELECT 1 FROM portal_degree_courses WHERE id = $4))`, [resourceId, university, faculty, course]);
            restored += result.rowCount;
        }
        return { rows: [], rowCount: restored };
    },

    // Deleting a resource / a category copies it (and what hangs on it) into the bin in the same transaction.
    'resource-delete': (ctx, [resourceId]) => ctx.transaction(async () => {
        const found = await ctx.query('SELECT * FROM portal_resources WHERE id = $1 FOR UPDATE', [resourceId]);
        if (!found.rows.length) return none;
        const row = found.rows[0];
        const departments = (await ctx.query('SELECT department_id FROM portal_resource_departments WHERE resource_id = $1', [resourceId])).rows.map(access => Number(access.department_id));
        const scopes = (await ctx.query('SELECT * FROM portal_resource_scopes WHERE resource_id = $1', [resourceId])).rows;
        const deleted = await ctx.query('DELETE FROM portal_resources WHERE id = $1', [resourceId]);
        if (!deleted.rowCount) return none;
        await copyToTrash(ctx, 'resource', `${row.subject_title} — ${row.link_label}`, { ...row, _departments: departments, _scopes: scopes });
        return rowsOf([{ id: row.id }]);
    }),
    'category-delete': (ctx, [slug]) => ctx.transaction(async () => {
        const found = await ctx.query('SELECT * FROM portal_resource_categories AS category WHERE category.slug = $1 AND NOT EXISTS (SELECT 1 FROM portal_resources AS resource WHERE resource.category = category.slug) FOR UPDATE', [slug]);
        if (!found.rows.length) return none;
        const deleted = await ctx.query('DELETE FROM portal_resource_categories WHERE slug = $1', [slug]);
        if (!deleted.rowCount) return none;
        await copyToTrash(ctx, 'resource_category', found.rows[0].label, found.rows[0]);
        await ctx.run('INSERT IGNORE INTO portal_removed_categories (slug) VALUES ($1)', [slug]);
        return rowsOf([{ slug }]);
    })
};

export const mysqlOverrides = overrides;
export const mysqlOverrideNames = () => Object.keys(overrides);
