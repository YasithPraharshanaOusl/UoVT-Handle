// Admin and developer sign-in details kept in the database (one row per role), as a salted scrypt hash.
// The .env values (ADMIN_USERNAME / ADMIN_PASSWORD, DEV_USERNAME / DEV_PASSWORD) are only the DEFAULT used while a role has no row
// (first start, or after a reset). Nothing in this file ever stores or returns a plain password.

export function createStaffCredentialStore({ getPool, ensurePlatformSchema }) {
    async function getStaffCredential(role) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT role, username, salt, hash, must_change, updated_at FROM portal_staff_credentials WHERE role = $1',
            [role]
        );
        return result.rows[0] || null;
    }

    // First sign-in with the .env defaults: keep them as a row that MUST be changed. Never overwrites an existing row.
    async function insertStaffCredentialIfMissing(role, { username, salt, hash }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_staff_credentials (role, username, salt, hash, must_change)
             VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (role) DO NOTHING`,
            [role, username, salt, hash]
        );
        return result.rowCount === 1;
    }

    // The owner chose their own details: replace the row and clear the "must change" flag.
    async function saveStaffCredential(role, { username, salt, hash, changedBy }) {
        await ensurePlatformSchema();
        await getPool().query(
            `INSERT INTO portal_staff_credentials (role, username, salt, hash, must_change, changed_by, updated_at)
             VALUES ($1, $2, $3, $4, FALSE, $5, NOW())
             ON CONFLICT (role) DO UPDATE SET username = EXCLUDED.username, salt = EXCLUDED.salt, hash = EXCLUDED.hash,
                 must_change = FALSE, changed_by = EXCLUDED.changed_by, updated_at = NOW()`,
            [role, username, salt, hash, changedBy || username]
        );
    }

    // Reset: the role goes back to the .env defaults (which must be changed again at the next sign-in).
    async function deleteStaffCredential(role) {
        await ensurePlatformSchema();
        const result = await getPool().query('DELETE FROM portal_staff_credentials WHERE role = $1', [role]);
        return result.rowCount === 1;
    }

    return { getStaffCredential, insertStaffCredentialIfMissing, saveStaffCredential, deleteStaffCredential };
}
