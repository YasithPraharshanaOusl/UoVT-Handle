// CTL-02: per-student support chat block / unblock stored in portal_support_chat_blocks.
import { normalizeUsername } from './student-profile.js';

export function createSupportChatBlockStore({ getPool, ensurePlatformSchema }) {
    async function clearExpired() {
        await getPool().query(
            `DELETE FROM portal_support_chat_blocks
             WHERE blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()`
        );
    }

    async function getStudentChatBlock(username) {
        const clean = normalizeUsername(username);
        if (!clean) return null;
        await ensurePlatformSchema();
        await clearExpired();
        const result = await getPool().query(
            `SELECT username, blocked_until, blocked_permanent, reason, blocked_by, created_at
             FROM portal_support_chat_blocks WHERE LOWER(username) = LOWER($1)`,
            [clean]
        );
        return result.rows[0] || null;
    }

    async function blockStudentChat(username, { days = null, reason = '' } = {}, actor = 'admin') {
        const clean = normalizeUsername(username);
        if (!clean) return { ok: false, reason: 'invalid' };
        await ensurePlatformSchema();
        const userCheck = await getPool().query('SELECT username FROM portal_users WHERE LOWER(username) = LOWER($1)', [clean]);
        if (!userCheck.rowCount) return { ok: false, reason: 'missing' };
        const realUsername = userCheck.rows[0].username;
        const permanent = days === null || days === undefined || days === 'permanent';
        let until = null;
        if (!permanent) {
            const parsed = Number(days);
            if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) return { ok: false, reason: 'days' };
            until = new Date(Date.now() + parsed * 86400 * 1000).toISOString();
        }
        const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) || null : null;
        await getPool().query(
            `INSERT INTO portal_support_chat_blocks (username, blocked_until, blocked_permanent, reason, blocked_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, NOW())
             ON CONFLICT (username) DO UPDATE
             SET blocked_until = EXCLUDED.blocked_until,
                 blocked_permanent = EXCLUDED.blocked_permanent,
                 reason = EXCLUDED.reason,
                 blocked_by = EXCLUDED.blocked_by,
                 updated_at = NOW()`,
            [realUsername, until, permanent, cleanReason, actor]
        );
        return { ok: true, username: realUsername, permanent, until };
    }

    async function unblockStudentChat(username) {
        const clean = normalizeUsername(username);
        if (!clean) return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            'DELETE FROM portal_support_chat_blocks WHERE LOWER(username) = LOWER($1) RETURNING username',
            [clean]
        );
        return result.rowCount >= 1;
    }

    async function listBlockedChatStudents() {
        await ensurePlatformSchema();
        await clearExpired();
        const result = await getPool().query(
            `SELECT b.username, b.blocked_until, b.blocked_permanent, b.reason, b.blocked_by, b.created_at,
                    u.university_email, u.display_name
             FROM portal_support_chat_blocks AS b
             JOIN portal_users AS u ON u.username = b.username
             ORDER BY b.created_at DESC LIMIT 500`
        );
        return result.rows;
    }

    return { getStudentChatBlock, blockStudentChat, unblockStudentChat, listBlockedChatStudents };
}
