// Student account administration and self-service: the admin user list (plain and paged), enable / disable, the student's own
// pause and return, sign-in history, and account deletion. Moved out of portal-store.js unchanged.
// The store hands in the database pool and the schema check.

export function createUserAdminStore({ getPool, ensurePlatformSchema }) {
    async function getAdminUsers({ query = '', scope = 'all', universityId = null, departmentId = null, page = null, pageSize = 25, paged = false } = {}) {
        await ensurePlatformSchema();
        const pagedMode = paged || page !== null;
        // A temporary block that has run out is lifted here too, so the list never shows a block that is already over.
        await getPool().query(
            `UPDATE portal_users SET account_active = TRUE, blocked_until = NULL, blocked_at = NULL, block_reason = NULL
             WHERE blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()`
        );
        const normalizedQuery = typeof query === 'string' ? query.trim().slice(0, 100) : '';
        const normalizedScope = ['all', 'uovt', 'other', 'disabled', 'blocked', 'pending', 'locked', 'approval-pending', 'appeals'].includes(scope) ? scope : 'all';

        if (!pagedMode) {
            const result = await getPool().query(
                `SELECT student.username, student.university_index_no, student.university_email,
                        student.created_at, student.current_semester, student.account_active,
                        student.blocked_until, student.blocked_permanent, student.block_reason,
                        (SELECT appeal.message FROM portal_block_appeals AS appeal WHERE appeal.username = student.username AND appeal.status = 'pending') AS appeal_message,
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
                        OR ($2 = 'disabled' AND student.account_active = FALSE AND student.blocked_permanent = FALSE AND student.blocked_until IS NULL)
                        OR ($2 = 'blocked' AND (student.blocked_permanent = TRUE OR student.blocked_until > NOW()))
                        OR ($2 = 'appeals' AND EXISTS (SELECT 1 FROM portal_block_appeals AS appeal WHERE appeal.username = student.username AND appeal.status = 'pending'))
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
                    OR ($2 = 'disabled' AND student.account_active = FALSE AND student.blocked_permanent = FALSE AND student.blocked_until IS NULL)
                        OR ($2 = 'blocked' AND (student.blocked_permanent = TRUE OR student.blocked_until > NOW()))
                        OR ($2 = 'appeals' AND EXISTS (SELECT 1 FROM portal_block_appeals AS appeal WHERE appeal.username = student.username AND appeal.status = 'pending'))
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
                        student.blocked_until, student.blocked_permanent, student.block_reason,
                        (SELECT appeal.message FROM portal_block_appeals AS appeal WHERE appeal.username = student.username AND appeal.status = 'pending') AS appeal_message,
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
                    OR ($2 = 'disabled' AND student.account_active = FALSE AND student.blocked_permanent = FALSE AND student.blocked_until IS NULL)
                        OR ($2 = 'blocked' AND (student.blocked_permanent = TRUE OR student.blocked_until > NOW()))
                        OR ($2 = 'appeals' AND EXISTS (SELECT 1 FROM portal_block_appeals AS appeal WHERE appeal.username = student.username AND appeal.status = 'pending'))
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

    // The admin corrects a student's username and/or university e-mail (never the password). Returns
    // { status: 'ok' | 'missing' | 'username_taken' | 'email_taken' | 'unchanged', username }. A username change is followed by every
    // table that points at the student (ON UPDATE CASCADE); the student's sign-in sessions and unused reset links end, so the student
    // signs in again with the new name. `email: undefined` leaves the e-mail alone; the verified flag is kept, because the admin vouches.
    async function updateStudentIdentity(oldUsername, { username, email }) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const found = await client.query('SELECT username, university_email FROM portal_users WHERE username = $1 FOR UPDATE', [oldUsername]);
            if (found.rowCount !== 1) { await client.query('ROLLBACK'); return { status: 'missing', username: oldUsername }; }
            const newUsername = username || oldUsername;
            const newEmail = email === undefined ? found.rows[0].university_email : email;
            const nameChanged = newUsername !== oldUsername;
            const emailChanged = (newEmail || null) !== (found.rows[0].university_email || null);
            if (!nameChanged && !emailChanged) { await client.query('ROLLBACK'); return { status: 'unchanged', username: oldUsername }; }
            await client.query('UPDATE portal_users SET username = $2, university_email = $3 WHERE username = $1', [oldUsername, newUsername, newEmail || null]);
            if (nameChanged) {
                await client.query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'student'", [oldUsername]);
                await client.query('DELETE FROM portal_password_resets WHERE username = $1', [newUsername]);
            }
            await client.query('COMMIT');
            return { status: 'ok', username: newUsername, nameChanged, emailChanged, oldEmail: found.rows[0].university_email || null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error && error.code === '23505') {
                return { status: /email/.test(String(error.constraint)) ? 'email_taken' : 'username_taken', username: oldUsername };
            }
            throw error;
        } finally {
            client.release();
        }
    }

    // Admin edits of the profile fields an admin may correct: index number, current semester and department.
    // Moving a student to a department also moves the university and faculty (they follow the department), and clears a pending campus request.
    async function updateStudentDetails(username, { indexNo, currentSemester, departmentId } = {}) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const found = await client.query('SELECT username FROM portal_users WHERE username = $1 FOR UPDATE', [username]);
            if (found.rowCount !== 1) { await client.query('ROLLBACK'); return { status: 'missing' }; }
            if (indexNo !== undefined) await client.query('UPDATE portal_users SET university_index_no = $2 WHERE username = $1', [username, indexNo || null]);
            if (currentSemester !== undefined) await client.query('UPDATE portal_users SET current_semester = $2 WHERE username = $1', [username, currentSemester]);
            if (departmentId) {
                const moved = await client.query(
                    `UPDATE portal_users
                     SET university_id = university.id, university_name = university.name, faculty = faculty.name,
                         department_id = department.id, department = department.name, organization_request_id = NULL
                     FROM portal_departments AS department
                     JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                     JOIN portal_universities AS university ON university.id = faculty.university_id
                     WHERE portal_users.username = $1 AND department.id = $2`, [username, departmentId]);
                if (moved.rowCount !== 1) { await client.query('ROLLBACK'); return { status: 'department_missing' }; }
            }
            await client.query('COMMIT');
            return { status: 'ok' };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (error && error.code === '23505') return { status: 'index_taken' };
            throw error;
        } finally {
            client.release();
        }
    }

    // The same department move for many students at once. Returns how many accounts changed.
    async function moveStudentsToDepartment(usernames, departmentId) {
        await ensurePlatformSchema();
        if (!Array.isArray(usernames) || !usernames.length) return 0;
        const result = await getPool().query(
            `UPDATE portal_users
             SET university_id = university.id, university_name = university.name, faculty = faculty.name,
                 department_id = department.id, department = department.name, organization_request_id = NULL
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE portal_users.username = ANY($1::TEXT[]) AND department.id = $2`, [usernames, departmentId]);
        return result.rowCount;
    }

    async function setStudentsSemester(usernames, semester) {
        await ensurePlatformSchema();
        if (!Array.isArray(usernames) || !usernames.length) return 0;
        const result = await getPool().query('UPDATE portal_users SET current_semester = $2 WHERE username = ANY($1::TEXT[])', [usernames, semester]);
        return result.rowCount;
    }

    return {
        getAdminUsers,
        setUserAccountActive,
        selfDeactivateAccount,
        reactivateSelfDeactivated,
        recordStudentLogin,
        getStudentActivity,
        deleteUser, updateStudentIdentity, updateStudentDetails, moveStudentsToDepartment, setStudentsSemester
    };
}
