// Developer sign-in challenge queries (the second step: create, check, fail, consume, delete).
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it.

export function createDeveloperLoginStore({ getPool, ensurePlatformSchema }) {
    async function createDeveloperLoginChallenge(challengeHash, codeHash, ttlSeconds) {
        await ensurePlatformSchema();
        await getPool().query('DELETE FROM portal_developer_login_challenges WHERE expires_at <= NOW()');
        await getPool().query(
            `INSERT INTO portal_developer_login_challenges (challenge_hash, code_hash, expires_at)
             VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
            [challengeHash, codeHash, ttlSeconds]
        );
    }

    async function verifyDeveloperLoginChallenge(challengeHash, codeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `DELETE FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5
               AND code_hash = $2 RETURNING challenge_hash`,
            [challengeHash, codeHash]
        );
        if (!result.rowCount) {
            await getPool().query(
                `UPDATE portal_developer_login_challenges SET attempts = attempts + 1
                 WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
                [challengeHash]
            );
        }
        return result.rowCount === 1;
    }

    async function failDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_developer_login_challenges SET attempts = attempts + 1
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
            [challengeHash]
        );
    }

    async function isDeveloperLoginChallengeOpen(challengeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT 1 FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5`,
            [challengeHash]
        );
        return result.rowCount === 1;
    }

    async function consumeDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `DELETE FROM portal_developer_login_challenges
             WHERE challenge_hash = $1 AND expires_at > NOW() AND attempts < 5
             RETURNING challenge_hash`,
            [challengeHash]
        );
        return result.rowCount === 1;
    }

    async function deleteDeveloperLoginChallenge(challengeHash) {
        await ensurePlatformSchema();
        await getPool().query(
            'DELETE FROM portal_developer_login_challenges WHERE challenge_hash = $1',
            [challengeHash]
        );
    }

    return {
        createDeveloperLoginChallenge,
        verifyDeveloperLoginChallenge,
        failDeveloperLoginChallenge,
        isDeveloperLoginChallengeOpen,
        consumeDeveloperLoginChallenge,
        deleteDeveloperLoginChallenge
    };
}
