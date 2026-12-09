// Device blocks and the student login lock-out: block / unblock a device, the temporary automatic lock, failed-login counting,
// and admin approval of a locked or waiting account. Moved out of portal-store.js unchanged. The two timing settings
// (AUTO_LOCK_MINUTES, AUTO_BLOCK_HOURS) moved with them. The store hands in the database pool, the schema check and the audit-event writer.

export function createLoginLockStore({ getPool, ensurePlatformSchema, recordSecurityEvent }) {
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
            `/*mysql:login-failure*/ WITH before AS (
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

    return {
        setDeviceBlocked,
        isDeviceBlocked,
        clearAllDeviceBlocks,
        releaseExpiredAutoLock,
        recordLoginFailure,
        clearLoginFailures,
        approveUserAccount
    };
}
