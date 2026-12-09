// Password reset and email verification queries (one-time tokens).
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it.

export function createAccountTokenStore({ getPool, ensurePlatformSchema, hashSessionToken }) {
    async function createPasswordReset(token, username, ttlSeconds) {
        const result = await getPool().query(
            `/*mysql:password-reset-token*/ INSERT INTO portal_password_resets (token_hash, username, expires_at)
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
            `/*mysql:email-verification-token*/ INSERT INTO portal_email_verifications (token_hash, username, expires_at)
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
            `/*mysql:email-verify*/ WITH used_token AS (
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
            `/*mysql:password-reset-use*/ WITH used_token AS (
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

    return {
        createPasswordReset,
        createEmailVerification,
        deleteEmailVerification,
        getEmailVerificationUsername,
        verifyEmail,
        deletePasswordReset,
        getPasswordResetUsername,
        updatePasswordFromReset
    };
}
