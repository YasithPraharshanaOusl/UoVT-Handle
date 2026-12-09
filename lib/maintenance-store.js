// Data retention clean-up, database size report, representative chat clean-up and the one-line database ping.
// Moved out of portal-store.js unchanged. The store hands in the database pool, the schema check and the cache clear.

export function createMaintenanceStore({ getPool, ensurePlatformSchema, clearMemo }) {
    // ---------- Data retention and storage (see lib/retention.js) ----------
    // Deletes in small batches so one clean-up never holds a free-tier connection for long.
    async function deleteInBatches(table, where, params = [], { batch = 5000, maxBatches = 20 } = {}) {
        let total = 0;
        for (let round = 0; round < maxBatches; round += 1) {
            // PostgreSQL has no DELETE ... LIMIT: it picks the rows by their physical address. MySQL / MariaDB can limit a DELETE directly.
            const result = await getPool().query(
                getPool().custom
                    ? `DELETE FROM ${table} WHERE ${where} LIMIT ${batch}`
                    : `WITH doomed AS (SELECT ctid FROM ${table} WHERE ${where} LIMIT ${batch})
                 DELETE FROM ${table} AS t USING doomed WHERE t.ctid = doomed.ctid`,
                params
            );
            total += result.rowCount;
            if (result.rowCount < batch) break;
        }
        return total;
    }

    async function purgeExpiredData(policy) {
        await ensurePlatformSchema();
        const days = key => Number(policy?.[key]) > 0 ? Number(policy[key]) : null;
        const older = (column, key) => [`${column} < NOW() - ($1 * INTERVAL '1 day')`, [days(key)]];
        // [result key, table, where, params]. Tokens and counters that are already useless are removed with no age limit.
        const jobs = [
            ['expiredSessions', 'portal_sessions', 'expires_at < NOW()', []],
            ['expiredPasswordResets', 'portal_password_resets', 'expires_at < NOW()', []],
            ['expiredEmailVerifications', 'portal_email_verifications', 'expires_at < NOW()', []],
            ['expiredDeveloperChallenges', 'portal_developer_login_challenges', 'expires_at < NOW()', []],
            ['requestCounters', 'portal_request_limits', "window_started_at < NOW() - INTERVAL '1 day'", []],
            ['sign-inThrottles', 'portal_auth_throttles', "last_failure_at < NOW() - INTERVAL '7 days' AND (blocked_until IS NULL OR blocked_until < NOW())", []],
            ['teamChat', 'portal_workspace_messages', ...older('created_at', 'workspaceChatDays')],
            ['representativeChat', 'portal_representative_messages', ...older('created_at', 'representativeChatDays')],
            ['rejectedVideoLinks', 'portal_representative_submissions', `status = 'rejected' AND created_at < NOW() - ($1 * INTERVAL '1 day')`, [days('rejectedSubmissionDays')]],
            ['securityEvents', 'portal_security_events', ...older('created_at', 'securityEventDays')],
            ['readNotifications', 'portal_notifications', `read_at IS NOT NULL AND read_at < NOW() - ($1 * INTERVAL '1 day')`, [days('readNotificationDays')]],
            ['oldNotifications', 'portal_notifications', ...older('created_at', 'anyNotificationDays')],
            ['resourceClicks', 'portal_resource_clicks', ...older('clicked_at', 'resourceClickDays')]
        ];
        const deleted = {};
        for (const [key, table, where, params] of jobs) {
            if (params.length && params[0] === null) continue; // limit switched off
            try {
                deleted[key] = await deleteInBatches(table, where, params);
            } catch (error) {
                // A table that does not exist yet (older schema) must not stop the rest of the clean-up.
                if (error.code !== '42P01') throw error;
            }
        }
        clearMemo();
        return deleted;
    }

    // Size of the PostgreSQL database and its biggest tables, for Admin > Data & storage.
    async function getStorageReport() {
        await ensurePlatformSchema();
        const [size, tables] = await Promise.all([
            getPool().query('/*mysql:storage-size*/ SELECT pg_database_size(current_database())::BIGINT AS bytes'),
            getPool().query(
                `/*mysql:storage-tables*/ SELECT relname AS name, n_live_tup::BIGINT AS rows, pg_total_relation_size(relid)::BIGINT AS bytes
                 FROM pg_stat_user_tables WHERE schemaname = 'public' ORDER BY bytes DESC LIMIT 12`
            )
        ]);
        const limitMb = Number(process.env.DB_STORAGE_LIMIT_MB) > 0 ? Number(process.env.DB_STORAGE_LIMIT_MB) : 500;
        return {
            usedBytes: Number(size.rows[0].bytes),
            limitBytes: limitMb * 1024 * 1024,
            tables: tables.rows.map(row => ({ name: row.name, rows: Number(row.rows), bytes: Number(row.bytes) }))
        };
    }

    // Admin-only: remove one representative's chat, or every representative chat.
    async function clearRepresentativeMessages(username = null) {
        await ensurePlatformSchema();
        const result = username
            ? await getPool().query('DELETE FROM portal_representative_messages WHERE username = $1', [username])
            : await getPool().query('DELETE FROM portal_representative_messages');
        return result.rowCount;
    }

    async function pingDatabase() {
        await getPool().query('SELECT 1');
    }

    return {
        purgeExpiredData,
        getStorageReport,
        clearRepresentativeMessages,
        pingDatabase
    };
}
