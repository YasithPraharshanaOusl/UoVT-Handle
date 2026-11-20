// "Ask for a review": a blocked student writes a short note, an admin approves (the block is lifted) or declines.
// One open request per student at a time. The student must prove who they are with their password before a request is stored.
export const APPEAL_MIN_LENGTH = 10;
export const APPEAL_MAX_LENGTH = 1000;

export function createBlockAppealStore({ getPool, ensurePlatformSchema, unblockStudent, createNotification }) {
    const cleanMessage = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

    /** Store one request. Returns { ok: true } or { ok: false, reason: 'short' | 'long' | 'not-blocked' | 'pending' }. */
    async function createAppeal(username, message) {
        await ensurePlatformSchema();
        const text = cleanMessage(message);
        if (text.length < APPEAL_MIN_LENGTH) return { ok: false, reason: 'short' };
        if (text.length > APPEAL_MAX_LENGTH) return { ok: false, reason: 'long' };
        const result = await getPool().query(
            `INSERT INTO portal_block_appeals (username, message)
             SELECT student.username, $2 FROM portal_users AS student
             WHERE student.username = $1 AND student.account_active = FALSE
               AND (student.blocked_permanent = TRUE OR student.blocked_until > NOW())
             ON CONFLICT (username) WHERE status = 'pending' DO NOTHING
             RETURNING id`,
            [username, text]
        );
        if (result.rowCount === 1) {
            // The bell tells the admin; a failed notice must not lose the request itself.
            if (createNotification) {
                await createNotification({
                    audience: 'admin', kind: 'block-appeal', severity: 'info',
                    title: 'A blocked student asked for a review',
                    message: `${username} wrote a note asking the admin to look at their block again. Open Students > Review requests.`,
                    dedupeKey: `block-appeal:${username}`
                }).catch(() => {});
            }
            return { ok: true };
        }
        const blocked = await getPool().query(
            `SELECT EXISTS (SELECT 1 FROM portal_block_appeals WHERE username = $1 AND status = 'pending') AS pending`,
            [username]
        );
        return { ok: false, reason: blocked.rows[0]?.pending ? 'pending' : 'not-blocked' };
    }

    /** The open request of each given student: { username: { id, message, createdAt } }. */
    async function getPendingAppeals(usernames) {
        await ensurePlatformSchema();
        const names = Array.isArray(usernames) ? usernames.filter(name => typeof name === 'string') : [];
        if (!names.length) return {};
        const result = await getPool().query(
            `SELECT id, username, message, created_at FROM portal_block_appeals WHERE status = 'pending' AND username = ANY($1::TEXT[])`,
            [names]
        );
        return Object.fromEntries(result.rows.map(row => [row.username, { id: row.id, message: row.message, createdAt: row.created_at }]));
    }

    /** Usernames that have an open request (for the "Review requests" filter). */
    async function listAppealUsernames() {
        await ensurePlatformSchema();
        const result = await getPool().query(`SELECT username FROM portal_block_appeals WHERE status = 'pending' ORDER BY created_at LIMIT 1000`);
        return result.rows.map(row => row.username);
    }

    async function countPendingAppeals() {
        await ensurePlatformSchema();
        const result = await getPool().query(`SELECT COUNT(*)::INT AS total FROM portal_block_appeals WHERE status = 'pending'`);
        return result.rows[0]?.total || 0;
    }

    /** Close the open request of one student. Approving also lifts the block. Returns true when there was an open request. */
    async function decideAppeal(username, decision, actor = 'admin') {
        await ensurePlatformSchema();
        if (decision !== 'approved' && decision !== 'declined') return false;
        const result = await getPool().query(
            `UPDATE portal_block_appeals SET status = $2, decided_at = NOW(), decided_by = $3
             WHERE username = $1 AND status = 'pending' RETURNING id`,
            [username, decision, String(actor).slice(0, 80)]
        );
        if (result.rowCount !== 1) return false;
        if (decision === 'approved') await unblockStudent(username);
        return true;
    }

    return { createAppeal, getPendingAppeals, listAppealUsernames, countPendingAppeals, decideAppeal };
}
