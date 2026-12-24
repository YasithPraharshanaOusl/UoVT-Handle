// Sign-in sessions: create, look up (with the short memory used only for read-only polling), list and remove.
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it:
// the database pool, the schema check, the token hash and the one session memory it also clears itself.

export function createSessionStore({ getPool, ensurePlatformSchema, hashSessionToken, sessionCache }) {
    async function createSession(token, username, sessionType, ttlSeconds, metadata = {}) {
        await ensurePlatformSchema();
        if (Math.random() < 0.05) {
            await getPool().query('DELETE FROM portal_sessions WHERE expires_at < NOW()');
        }
        await getPool().query(
            `INSERT INTO portal_sessions (token_hash, username, session_type, expires_at, user_agent, ip_hash)
             VALUES ($1, $2, $3, NOW() + ($4 * INTERVAL '1 second'), $5, $6)`,
            [hashSessionToken(token), username, sessionType, ttlSeconds,
                String(metadata.userAgent || '').slice(0, 500) || null, String(metadata.ipHash || '').slice(0, 128) || null]
        );
    }

    async function getSession(token, sessionType) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT session.username FROM portal_sessions AS session
             LEFT JOIN portal_users AS student
               ON session.session_type = 'student' AND student.username = session.username
             WHERE session.token_hash = $1 AND session.session_type = $2 AND session.expires_at > NOW()
               AND (session.session_type <> 'student' OR (
                   student.account_active = TRUE AND student.account_approved = TRUE
                   AND student.account_locked = FALSE
               ))`,
            [hashSessionToken(token), sessionType]
        );
        return result.rows[0]?.username || null;
    }

    // Cached answer for read-only polling (lib/session-cache.js). Never use it to allow a write.
    async function getSessionCached(token, sessionType) {
        const known = sessionCache.get(token, sessionType);
        if (known !== undefined) return known;
        const username = await getSession(token, sessionType);
        if (username) sessionCache.set(token, sessionType, username);
        return username;
    }

    async function deleteSessionsFor(username, sessionType) {
        sessionCache.clear();
        await getPool().query(
            'DELETE FROM portal_sessions WHERE username = $1 AND session_type = $2',
            [username, sessionType]
        );
    }

    async function deleteSession(token, sessionType) {
        sessionCache.forget(token, sessionType);
        await getPool().query(
            'DELETE FROM portal_sessions WHERE token_hash = $1 AND session_type = $2',
            [hashSessionToken(token), sessionType]
        );
    }

    async function getStudentSessions(username, currentToken = '') {
        const result = await getPool().query(
            `SELECT token_hash, created_at, expires_at, user_agent,
                    token_hash = $2 AS is_current
             FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND expires_at > NOW()
             ORDER BY created_at DESC`,
            [username, hashSessionToken(currentToken)]
        );
        return result.rows;
    }

    async function getPanelSessions(sessionType, username, currentToken = '') {
        if (!['admin', 'developer', 'translator'].includes(sessionType)) return [];
        const result = await getPool().query(
            `SELECT token_hash, username, created_at, expires_at, user_agent, ip_hash,
                    token_hash = $3 AS is_current
             FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND expires_at > NOW()
             ORDER BY created_at DESC`,
            [username, sessionType, hashSessionToken(currentToken)]
        );
        return result.rows;
    }

    async function deletePanelSessionHash(sessionType, username, tokenHash) {
        if (!['admin', 'developer', 'translator'].includes(sessionType) || !/^[a-f0-9]{64}$/.test(tokenHash)) return false;
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND token_hash = $3
             RETURNING token_hash`,
            [username, sessionType, tokenHash]
        );
        return result.rowCount === 1;
    }

    async function deleteOtherPanelSessions(sessionType, username, currentToken) {
        if (!['admin', 'developer', 'translator'].includes(sessionType)) return 0;
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = $2 AND token_hash <> $3`,
            [username, sessionType, hashSessionToken(currentToken)]
        );
        return result.rowCount;
    }

    async function deleteStudentSession(username, token) {
        sessionCache.forget(token, 'student');
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash = $2
             RETURNING token_hash`,
            [username, hashSessionToken(token)]
        );
        return result.rowCount === 1;
    }

    async function deleteStudentSessionHash(username, tokenHash) {
        sessionCache.clear();
        const result = await getPool().query(
            `DELETE FROM portal_sessions
             WHERE username = $1 AND session_type = 'student' AND token_hash = $2
             RETURNING token_hash`,
            [username, tokenHash]
        );
        return result.rowCount === 1;
    }

    return {
        createSession,
        getSession,
        getSessionCached,
        deleteSessionsFor,
        deleteSession,
        getStudentSessions,
        getPanelSessions,
        deletePanelSessionHash,
        deleteOtherPanelSessions,
        deleteStudentSession,
        deleteStudentSessionHash
    };
}
