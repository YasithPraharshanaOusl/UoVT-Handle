// Developer overview queries: database size and connections, security overview, hacker hall, system counters and the account list.
// Moved out of portal-store.js unchanged. They only read; the store hands in the database pool and the schema check.

export function createDeveloperOverviewStore({ getPool, ensurePlatformSchema }) {
    async function getDatabaseMetrics() {
        await ensurePlatformSchema();
        const [summary, tables] = await Promise.all([
            getPool().query(
                `/*mysql:database-metrics*/ SELECT current_database() AS database_name,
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
                `/*mysql:database-tables*/ SELECT c.relname AS table_name,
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
                `/*mysql:trap-sources*/ SELECT subject AS source, COUNT(*)::INT AS hits, COUNT(DISTINCT device_hash)::INT AS devices,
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

    return {
        getDatabaseMetrics,
        getSecurityOverview,
        getTrapHall,
        getSystemOverview,
        getDeveloperUsers
    };
}
