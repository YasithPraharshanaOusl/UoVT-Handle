// Blocking a student for a set time or for good. A block switches the account off (account_active = FALSE), ends every session,
// and remembers the student's e-mail address in portal_blocked_emails so nobody can open a new account with it, even after the old account is deleted.
// A temporary block ends by itself: the account is switched back on the next time it is looked up (see releaseExpiredBlock).
export const MAX_BLOCK_DAYS = 3650;

export function createStudentBlockStore({ getPool, ensurePlatformSchema }) {
    const cleanEmail = value => (typeof value === 'string' ? value.trim().toLowerCase() : '') || null;
    const cleanReason = value => (typeof value === 'string' ? value.trim().slice(0, 300) : '') || null;

    /** Block one student. `days` is a whole number of days, or null for a permanent block. Returns { ok, until } or { ok: false }. */
    async function blockStudent(username, { days = null, reason = '' } = {}) {
        await ensurePlatformSchema();
        const length = days === null ? null : Number(days);
        if (length !== null && (!Number.isInteger(length) || length < 1 || length > MAX_BLOCK_DAYS)) return { ok: false };
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_users
                 SET account_active = FALSE, self_deactivated_at = NULL, blocked_at = NOW(), block_reason = $3,
                     blocked_permanent = ($2::INT IS NULL),
                     blocked_until = CASE WHEN $2::INT IS NULL THEN NULL ELSE NOW() + ($2::INT * INTERVAL '1 day') END
                 WHERE username = $1
                 RETURNING username, university_email, blocked_until`,
                [username, length, cleanReason(reason)]
            );
            if (result.rowCount !== 1) { await client.query('ROLLBACK'); return { ok: false }; }
            const row = result.rows[0];
            await client.query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'", [username]);
            const email = cleanEmail(row.university_email);
            if (email) {
                await client.query(
                    `INSERT INTO portal_blocked_emails (email, username, blocked_until, reason)
                     VALUES ($1, $2, $3, $4)
                     ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username, blocked_until = EXCLUDED.blocked_until, reason = EXCLUDED.reason, created_at = NOW()`,
                    [email, username, row.blocked_until, cleanReason(reason)]
                );
            }
            await client.query('COMMIT');
            return { ok: true, until: row.blocked_until || null, permanent: length === null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    /** Lift the block on one student and free their e-mail address. Returns true when the account exists. */
    async function unblockStudent(username) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_users
                 SET account_active = TRUE, blocked_until = NULL, blocked_permanent = FALSE, blocked_at = NULL, block_reason = NULL
                 WHERE username = $1 RETURNING university_email`,
                [username]
            );
            if (result.rowCount !== 1) { await client.query('ROLLBACK'); return false; }
            await client.query('DELETE FROM portal_blocked_emails WHERE username = $1 OR email = $2', [username, cleanEmail(result.rows[0].university_email)]);
            // A review request is answered by lifting the block itself.
            await client.query(`UPDATE portal_block_appeals SET status = 'approved', decided_at = NOW(), decided_by = COALESCE(decided_by, 'admin') WHERE username = $1 AND status = 'pending'`, [username]);
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    /** Switch an account back on once its temporary block has run out. Returns true when it was switched on. */
    async function releaseExpiredBlock(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_users
             SET account_active = TRUE, blocked_until = NULL, blocked_at = NULL, block_reason = NULL
             WHERE username = $1 AND blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()
             RETURNING university_email`,
            [username]
        );
        if (result.rowCount !== 1) return false;
        await getPool().query('DELETE FROM portal_blocked_emails WHERE username = $1 OR email = $2', [username, cleanEmail(result.rows[0].university_email)]);
        return true;
    }

    /** True while an e-mail address may not be used to open an account (permanent, or the temporary block has not ended). */
    async function isEmailBlocked(email) {
        await ensurePlatformSchema();
        const wanted = cleanEmail(email);
        if (!wanted) return false;
        const result = await getPool().query(
            'SELECT 1 FROM portal_blocked_emails WHERE email = $1 AND (blocked_until IS NULL OR blocked_until > NOW()) LIMIT 1',
            [wanted]
        );
        return result.rowCount > 0;
    }

    /** Blocked e-mail addresses that no longer have an account (the admin deleted the student), so they can be freed again. */
    async function listOrphanBlockedEmails() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT blocked.email, blocked.username, blocked.blocked_until, blocked.reason, blocked.created_at
             FROM portal_blocked_emails AS blocked
             WHERE (blocked.blocked_until IS NULL OR blocked.blocked_until > NOW())
               AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE LOWER(student.university_email) = blocked.email)
             ORDER BY blocked.created_at DESC LIMIT 500`
        );
        return result.rows;
    }

    async function unblockEmail(email) {
        await ensurePlatformSchema();
        const result = await getPool().query('DELETE FROM portal_blocked_emails WHERE email = $1', [cleanEmail(email)]);
        return result.rowCount > 0;
    }

    return { blockStudent, unblockStudent, releaseExpiredBlock, isEmailBlocked, listOrphanBlockedEmails, unblockEmail };
}
