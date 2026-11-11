// Request limits and sign-in throttles (how many tries a device or user gets).
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it.

export function createThrottleStore({ getPool, ensurePlatformSchema }) {
    async function consumeRequestLimit(scope, identityHash, maximum, windowSeconds) {
        await ensurePlatformSchema();
        if (Math.random() < 0.02) {
            // Housekeeping so request counters and old failure records never fill the free-tier database.
            await getPool().query("DELETE FROM portal_request_limits WHERE window_started_at < NOW() - INTERVAL '1 day'");
            await getPool().query(
                "DELETE FROM portal_auth_throttles WHERE last_failure_at < NOW() - INTERVAL '7 days' AND (blocked_until IS NULL OR blocked_until < NOW())"
            );
        }
        const result = await getPool().query(
            `INSERT INTO portal_request_limits (identity_hash, scope, window_started_at, request_count)
             VALUES ($1, $2, NOW(), 1)
             ON CONFLICT (identity_hash, scope) DO UPDATE
             SET window_started_at = CASE
                     WHEN portal_request_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN NOW()
                     ELSE portal_request_limits.window_started_at
                 END,
                 request_count = CASE
                     WHEN portal_request_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN 1
                     ELSE portal_request_limits.request_count + 1
                 END
             RETURNING request_count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (
                 window_started_at + ($3 * INTERVAL '1 second') - NOW()
             )))::INT) AS retry_after`,
            [identityHash, scope, windowSeconds]
        );
        const row = result.rows[0];
    
    return {
            allowed: row.request_count <= maximum,
            retryAfter: row.retry_after
        };
    }

    async function getAuthThrottle(identityHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT failure_count, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (blocked_until - NOW())))::INT) AS retry_after
             FROM portal_auth_throttles
             WHERE identity_hash = $1 AND blocked_until > NOW()`,
            [identityHash]
        );
        return result.rows[0] || null;
    }

    async function recordAuthFailure(scope, identityHash, threshold = 5) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_auth_throttles (identity_hash, scope, failure_count)
             VALUES ($1, $2, 1)
             ON CONFLICT (identity_hash) DO UPDATE
             SET scope = EXCLUDED.scope,
                 failure_count = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN 1
                     ELSE portal_auth_throttles.failure_count + 1
                 END,
                 first_failure_at = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN NOW()
                     ELSE portal_auth_throttles.first_failure_at
                 END,
                 blocked_until = CASE
                     WHEN portal_auth_throttles.last_failure_at < NOW() - INTERVAL '24 hours' THEN NULL
                     WHEN portal_auth_throttles.failure_count + 1 < $3::INT THEN portal_auth_throttles.blocked_until
                     ELSE NOW() + LEAST(
                         86400,
                         (300 * POWER(2, LEAST(portal_auth_throttles.failure_count + 1 - $3::INT, 8)))::INT
                     ) * INTERVAL '1 second'
                 END,
                 last_failure_at = NOW()
             RETURNING failure_count,
                       GREATEST(0, CEIL(EXTRACT(EPOCH FROM (blocked_until - NOW())))::INT) AS retry_after`,
            [identityHash, scope, Math.max(1, Math.floor(threshold))]
        );
        return result.rows[0];
    }

    async function clearAuthThrottles(identityHashes) {
        if (!identityHashes.length) return;
        await ensurePlatformSchema();
        await getPool().query(
            'DELETE FROM portal_auth_throttles WHERE identity_hash = ANY($1::TEXT[])',
            [identityHashes]
        );
    }

    return {
        consumeRequestLimit,
        getAuthThrottle,
        recordAuthFailure,
        clearAuthThrottles
    };
}
