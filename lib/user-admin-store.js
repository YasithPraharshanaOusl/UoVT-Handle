// Student account administration and self-service: the admin user list (plain and paged), enable / disable, the student's own
// pause and return, sign-in history, and account deletion. Moved out of portal-store.js unchanged.
// The store hands in the database pool and the schema check.

export function createUserAdminStore({ getPool, ensurePlatformSchema }) {
    async function getAdminUsers({ query = '', scope = 'all', universityId = null, departmentId = null, page = null, pageSize = 25, paged = false } = {}) {
        await ensurePlatformSchema();
        const pagedMode = paged || page !== null;
        const normalizedQuery = typeof query === 'string' ? query.trim().slice(0, 100) : '';
        const normalizedScope = ['all', 'uovt', 'other', 'disabled', 'pending', 'locked', 'approval-pending'].includes(scope) ? scope : 'all';

        if (!pagedMode) {
            const result = await getPool().query(
                `SELECT student.username, student.university_index_no, student.university_email,
                        student.created_at, student.current_semester, student.account_active,
                        student.account_approved, student.email_verified,
                        student.account_locked, student.lock_reason, student.locked_at,
                        student.failed_login_count, LEFT(student.locked_device_hash, 8) AS locked_device_ref,
                        (student.locked_device_hash IS NOT NULL AND EXISTS (
                            SELECT 1 FROM portal_blocked_devices AS blocked
                            WHERE blocked.device_hash = student.locked_device_hash)) AS locked_device_blocked,
                        university.id AS university_id, COALESCE(university.name, student.university_name) AS university,
                        university.is_uovt, student.organization_request_id,
                        faculty.name AS faculty, department.id AS department_id, department.name AS department
                 FROM portal_users AS student
                 LEFT JOIN portal_universities AS university ON university.id = student.university_id
                 LEFT JOIN portal_departments AS department ON department.id = student.department_id
                 LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 WHERE ($1::TEXT = '' OR
                        student.username ILIKE '%' || $1 || '%' OR
                        COALESCE(student.university_index_no, '') ILIKE '%' || $1 || '%' OR
                        COALESCE(student.university_email, '') ILIKE '%' || $1 || '%' OR
                        COALESCE(university.name, student.university_name, '') ILIKE '%' || $1 || '%' OR
                        COALESCE(department.name, '') ILIKE '%' || $1 || '%')
                   AND ($2::TEXT = 'all'
                        OR ($2 = 'uovt' AND university.is_uovt = TRUE)
                        OR ($2 = 'other' AND university.is_uovt = FALSE)
                        OR ($2 = 'disabled' AND student.account_active = FALSE)
                        OR ($2 = 'approval-pending' AND student.account_approved = FALSE AND student.account_locked = FALSE)
                        OR ($2 = 'locked' AND student.account_locked = TRUE)
                        OR ($2 = 'pending' AND student.organization_request_id IS NOT NULL))
                   AND ($3::BIGINT IS NULL OR student.university_id = $3)
                   AND ($4::BIGINT IS NULL OR student.department_id = $4)
                 ORDER BY student.created_at DESC
                 LIMIT 1000`,
                [normalizedQuery, normalizedScope, universityId, departmentId]
            );
            return result.rows;
        }

        const safePageSize = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
        const safePage = Math.max(Number(page) || 1, 1);

        const countResult = await getPool().query(
            `SELECT COUNT(*)::INT AS total
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             LEFT JOIN portal_departments AS department ON department.id = student.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             WHERE ($1::TEXT = '' OR
                    student.username ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_index_no, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_email, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(university.name, student.university_name, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(department.name, '') ILIKE '%' || $1 || '%')
               AND ($2::TEXT = 'all'
                    OR ($2 = 'uovt' AND university.is_uovt = TRUE)
                    OR ($2 = 'other' AND university.is_uovt = FALSE)
                    OR ($2 = 'disabled' AND student.account_active = FALSE)
                    OR ($2 = 'approval-pending' AND student.account_approved = FALSE AND student.account_locked = FALSE)
                    OR ($2 = 'locked' AND student.account_locked = TRUE)
                    OR ($2 = 'pending' AND student.organization_request_id IS NOT NULL))
               AND ($3::BIGINT IS NULL OR student.university_id = $3)
               AND ($4::BIGINT IS NULL OR student.department_id = $4)`,
            [normalizedQuery, normalizedScope, universityId, departmentId]
        );
        const total = countResult.rows[0]?.total || 0;
        const pageCount = Math.max(1, Math.ceil(total / safePageSize));
        const effectivePage = Math.min(safePage, pageCount);
        const effectiveOffset = (effectivePage - 1) * safePageSize;

        const result = await getPool().query(
            `SELECT student.username, student.university_index_no, student.university_email,
                    student.created_at, student.current_semester, student.account_active,
                    student.account_approved, student.email_verified,
                    student.account_locked, student.lock_reason, student.locked_at,
                    student.failed_login_count, LEFT(student.locked_device_hash, 8) AS locked_device_ref,
                    (student.locked_device_hash IS NOT NULL AND EXISTS (
                        SELECT 1 FROM portal_blocked_devices AS blocked
                        WHERE blocked.device_hash = student.locked_device_hash)) AS locked_device_blocked,
                    university.id AS university_id, COALESCE(university.name, student.university_name) AS university,
                    university.is_uovt, student.organization_request_id,
                    faculty.name AS faculty, department.id AS department_id, department.name AS department
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             LEFT JOIN portal_departments AS department ON department.id = student.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             WHERE ($1::TEXT = '' OR
                    student.username ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_index_no, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(student.university_email, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(university.name, student.university_name, '') ILIKE '%' || $1 || '%' OR
                    COALESCE(department.name, '') ILIKE '%' || $1 || '%')
               AND ($2::TEXT = 'all'
                    OR ($2 = 'uovt' AND university.is_uovt = TRUE)
                    OR ($2 = 'other' AND university.is_uovt = FALSE)
                    OR ($2 = 'disabled' AND student.account_active = FALSE)
                    OR ($2 = 'approval-pending' AND student.account_approved = FALSE AND student.account_locked = FALSE)
                    OR ($2 = 'locked' AND student.account_locked = TRUE)
                    OR ($2 = 'pending' AND student.organization_request_id IS NOT NULL))
               AND ($3::BIGINT IS NULL OR student.university_id = $3)
               AND ($4::BIGINT IS NULL OR student.department_id = $4)
             ORDER BY student.created_at DESC
             LIMIT $5 OFFSET $6`,
            [normalizedQuery, normalizedScope, universityId, departmentId, safePageSize, effectiveOffset]
        );

        return {
            total,
            page: effectivePage,
            pageSize: safePageSize,
            pageCount,
            users: result.rows
        };
    }

    async function setUserAccountActive(username, active) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                'UPDATE portal_users SET account_active = $2, self_deactivated_at = NULL WHERE username = $1 RETURNING username',
                [username, active]
            );
            if (result.rowCount === 1 && !active) {
                await client.query(
                    "DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'",
                    [username]
                );
            }
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // ---- Student self-service: pause (deactivate) account, sign-in history ----
    // A student who pauses their own account can come back by signing in again; an account an admin disabled cannot.
    async function selfDeactivateAccount(username) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_users SET account_active = FALSE, self_deactivated_at = NOW()
                 WHERE username = $1 AND account_active = TRUE RETURNING username`,
                [username]
            );
            await client.query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'", [username]);
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function reactivateSelfDeactivated(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_users SET account_active = TRUE, self_deactivated_at = NULL
             WHERE username = $1 AND account_active = FALSE AND self_deactivated_at IS NOT NULL
             RETURNING username`,
            [username]
        );
        return result.rowCount === 1;
    }

    async function recordStudentLogin(username) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_users
             SET previous_login_at = last_login_at, last_login_at = NOW(), login_count = login_count + 1
             WHERE username = $1`,
            [username]
        );
    }

    async function getStudentActivity(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT created_at, previous_login_at, last_login_at, login_count
             FROM portal_users WHERE username = $1`,
            [username]
        );
        return result.rows[0] || null;
    }

    async function deleteUser(username) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query('DELETE FROM portal_sessions WHERE username = $1 AND session_type = $2', [username, 'student']);
            await client.query('DELETE FROM portal_password_resets WHERE username = $1', [username]);
            const result = await client.query('DELETE FROM portal_users WHERE username = $1 RETURNING username', [username]);
            await client.query('COMMIT');
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        getAdminUsers,
        setUserAccountActive,
        selfDeactivateAccount,
        reactivateSelfDeactivated,
        recordStudentLogin,
        getStudentActivity,
        deleteUser
    };
}
