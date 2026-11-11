// Notifications (staff alerts) and workspace messages (the team chat) queries.
// Moved out of portal-store.js unchanged. The store hands in the database pool and the schema check.

export function createInboxStore({ getPool, ensurePlatformSchema }) {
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
            `SELECT id, sender_role, sender_name, body, created_at, admin_read_at
             FROM (
                 SELECT id, sender_role, sender_name, body, created_at, admin_read_at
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

    async function clearWorkspaceMessages() {
        await ensurePlatformSchema();
        const result = await getPool().query('DELETE FROM portal_workspace_messages');
        return result.rowCount;
    }

    return {
        createNotification,
        getNotifications,
        countUnreadNotifications,
        markNotificationsRead,
        listWorkspaceMessages,
        countUnreadWorkspaceMessages,
        markWorkspaceMessagesRead,
        addWorkspaceMessage,
        clearWorkspaceMessages
    };
}
