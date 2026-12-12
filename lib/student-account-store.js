// Student account queries: sign-in lookup (with the old Redis fallback), look-up by university email, profile read and save,
// account creation with the account-limit check and notices, and the password change. Moved out of portal-store.js unchanged.
// The store hands in the database pool, the schema check, the auto-lock release, the organization lookup, the old Redis helpers,
// the notice writer and the session-token hash.

export function createStudentAccountStore({ getPool, ensurePlatformSchema, releaseExpiredAutoLock, releaseExpiredBlock, isEmailBlocked, resolveOrganization, isRedisConfigured, redisCommand, legacyUserKey, createNotification, hashSessionToken, clearMemo = () => {} }) {
    async function findUser(username) {
        await ensurePlatformSchema();
        await releaseExpiredAutoLock(username);
        await releaseExpiredBlock?.(username);
        const result = await getPool().query(
            `SELECT username, password_salt AS salt, password_hash AS "passwordHash",
                    account_active, account_approved AS "accountApproved",
                    blocked_until AS "blockedUntil", blocked_permanent AS "blockedPermanent",
                    removed_at AS "removedAt",
                    account_locked AS "accountLocked",
                    self_deactivated_at AS "selfDeactivatedAt",
                    university_email AS email, email_verified AS "emailVerified"
             FROM portal_users WHERE username = $1`,
            [username]
        );
        if (result.rows[0]) return result.rows[0];

        if (!isRedisConfigured()) return null;
        const legacy = await redisCommand('GET', legacyUserKey(username));
        if (!legacy) return null;
        const user = JSON.parse(legacy);
        if (user.username !== username || typeof user.salt !== 'string' || typeof user.passwordHash !== 'string') {
            throw new Error('Stored legacy account record has an invalid format.');
        }
        return { ...user, legacy: true };
    }

    async function findUserByUniversityEmail(email) {
        const result = await getPool().query(
            `SELECT username, university_email, recovery_email
             FROM portal_users
             WHERE LOWER(university_email) = $1`,
            [email]
        );
        return result.rows[0] || null;
    }

    async function getStudentProfile(username) {
        const result = await getPool().query(
            `SELECT student.university_index_no, student.department, student.faculty,
                    student.university_name, student.organization_request_id,
                    request.status AS organization_request_status,
                    student.university_id, student.department_id, student.degree_course_id,
                    course.name AS degree_course, course.duration_years, course.semesters_per_year, course.term_label,
                    university.name AS university,
                    student.current_semester, student.gender, to_char(student.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
                    student.username, student.university_email, student.terms_accepted_at, student.terms_version,
                    student.display_name, student.telephone, student.degree_custom, student.recovery_email,
                    to_char(student.campus_registered_on, 'YYYY-MM-DD') AS campus_registered_on
             FROM portal_users AS student
             LEFT JOIN portal_universities AS university ON university.id = student.university_id
             LEFT JOIN portal_degree_courses AS course ON course.id = student.degree_course_id
             LEFT JOIN portal_organization_requests AS request ON request.id = student.organization_request_id
             WHERE student.username = $1`,
            [username]
        );
        return result.rows[0] || null;
    }

    async function createUser(user) {
        await ensurePlatformSchema();
        if (user.legacy !== true && await isEmailBlocked?.(user.universityEmail)) {
            const blocked = new Error('This e-mail address cannot be used to open an account.');
            blocked.code = 'PORTAL_EMAIL_BLOCKED';
            throw blocked;
        }
        const client = await getPool().connect();
        let limitReached = null;
        let created = false;
        let capacityAfter = null;
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('ullms-student-account-limit-v1'))");
            const settingRows = await client.query(
                `SELECT setting_key, setting_value FROM portal_system_settings
                 WHERE setting_key IN ('admin_user_limit', 'developer_user_limit', 'require_admin_approval')`
            );
            const settings = Object.fromEntries(settingRows.rows.map(row => [row.setting_key, row.setting_value]));
            const positiveLimits = [Number(settings.developer_user_limit) || 0, Number(settings.admin_user_limit) || 0]
                .filter(value => value > 0);
            const limit = positiveLimits.length ? Math.min(...positiveLimits) : 0;
            const count = await client.query('SELECT COUNT(*)::INT AS total FROM portal_users');
            const total = count.rows[0].total;
            // Accounts migrated from the legacy Redis store already existed, so they are never refused.
            if (limit > 0 && user.legacy !== true && total >= limit) {
                limitReached = { limit, total, byDeveloper: Number(settings.developer_user_limit) > 0 };
            } else {
                const organization = await resolveOrganization(client, user, user.username);
                const result = await client.query(
                    `INSERT INTO portal_users (
                        username, password_salt, password_hash, university_index_no, university_id,
                        university_name, department, faculty, department_id, organization_request_id,
                        current_semester, gender, date_of_birth, telephone, university_email,
                        email_verified, account_approved, terms_accepted_at, terms_version, degree_course_id, degree_custom, campus_registered_on, recovery_email
                     )
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb, $22, $23)
                     ON CONFLICT DO NOTHING
                     RETURNING username`,
                    [
                        user.username, user.salt, user.passwordHash, user.universityIndexNo || null,
                        organization.universityId, organization.universityName, organization.departmentName,
                        organization.facultyName, organization.departmentId, organization.requestId,
                        user.currentSemester || null, user.gender || null, user.dateOfBirth || null,
                        user.telephone || null, user.universityEmail || null,
                        user.legacy === true || user.emailVerified === true,
                        user.legacy === true || (settings.require_admin_approval !== 'true' && user.requireApproval !== true),
                        user.termsAcceptedAt || null, user.termsVersion || null, organization.degreeCourseId,
                        organization.degreeCourseId ? null : (user.degreeCustom ? JSON.stringify(user.degreeCustom) : null),
                        user.campusRegisteredOn || null, user.recoveryEmail || null
                    ]
                );
                created = result.rowCount === 1;
                if (created && limit > 0) capacityAfter = { limit, total: total + 1 };
            }
            if (limitReached || !created) await client.query('ROLLBACK');
            else await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }

        if (limitReached) {
            await createNotification({
                audience: 'admin', kind: 'user-limit-reached', severity: 'critical',
                title: 'Student account limit reached',
                message: `Sign-ups are being refused because the platform reached its limit of ${limitReached.limit} accounts.`
                    + (limitReached.byDeveloper
                        ? ' The limit was set by the developer; only the developer can raise it.'
                        : ' You can raise it from the admin dashboard.'),
                dedupeKey: 'user-limit-reached'
            });
            await createNotification({
                audience: 'developer', kind: 'user-limit-reached', severity: 'warning',
                title: 'Student account limit reached',
                message: `A new student was refused: ${limitReached.total} of ${limitReached.limit} accounts are in use.`,
                dedupeKey: 'user-limit-reached'
            });
            const error = new Error('The student account limit has been reached. Please contact the site administrators.');
            error.code = 'PORTAL_USER_LIMIT_REACHED';
            throw error;
        }
        if (capacityAfter && capacityAfter.total >= Math.ceil(capacityAfter.limit * 0.9)) {
            const atLimit = capacityAfter.total >= capacityAfter.limit;
            for (const audience of ['admin', 'developer']) {
                await createNotification({
                    audience, kind: atLimit ? 'user-limit-reached' : 'user-limit-near',
                    severity: atLimit ? 'critical' : 'warning',
                    title: atLimit ? 'Student account limit reached' : 'Student account limit almost reached',
                    message: `${capacityAfter.total} of ${capacityAfter.limit} student accounts are now in use.`,
                    dedupeKey: atLimit ? 'user-limit-reached' : 'user-limit-near'
                });
            }
        }
        // A typed degree name joins the department's sign-up list: forget the kept copy of the options so the next student sees it.
        if (created && user.degreeCustom) clearMemo();
        return created;
    }

    async function updateStudentProfile(username, profile) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const organization = await resolveOrganization(client, profile, username);
            const result = await client.query(
                `UPDATE portal_users
                 SET university_index_no = $2, university_id = $3, university_name = $4,
                     department = $5, faculty = $6, department_id = $7, organization_request_id = $8,
                     current_semester = $9, gender = $10, date_of_birth = $11, telephone = $12,
                     email_verified = CASE
                         WHEN LOWER(COALESCE(university_email, '')) <> LOWER($13) THEN FALSE
                         ELSE email_verified
                     END,
                     university_email = $13, terms_accepted_at = $14, terms_version = $15,
                     display_name = CASE WHEN $16::boolean THEN $17 ELSE display_name END,
                     degree_course_id = $18, degree_custom = $19::jsonb,
                     campus_registered_on = CASE WHEN $20::boolean THEN $21::date ELSE campus_registered_on END,
                     recovery_email = CASE WHEN $22::boolean THEN $23 ELSE recovery_email END
                 WHERE username = $1
                 RETURNING username`,
                [
                    username, profile.universityIndexNo, organization.universityId,
                    organization.universityName, organization.departmentName, organization.facultyName,
                    organization.departmentId, organization.requestId, profile.currentSemester,
                    profile.gender, profile.dateOfBirth, profile.telephone || null,
                    profile.universityEmail, profile.termsAcceptedAt, profile.termsVersion,
                    profile.displayName !== undefined, profile.displayName || null,
                    organization.degreeCourseId,
                    organization.degreeCourseId ? null : (profile.degreeCustom ? JSON.stringify(profile.degreeCustom) : null),
                    profile.campusRegisteredOn !== undefined, profile.campusRegisteredOn || null,
                    profile.recoveryEmail !== undefined, profile.recoveryEmail || null
                ]
            );
            await client.query('DELETE FROM portal_email_verifications WHERE username = $1', [username]);
            await client.query('COMMIT');
            if (result.rowCount === 1 && profile.degreeCustom) clearMemo();
            return result.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // ---- Student password change (settings page) ----
    async function changeStudentPassword(username, salt, passwordHash, keepToken) {
        const result = await getPool().query(
            `/*mysql:password-change*/ WITH updated_user AS (
                UPDATE portal_users SET password_salt = $2, password_hash = $3
                WHERE username = $1 RETURNING username
             ),
             removed_sessions AS (
                DELETE FROM portal_sessions
                USING updated_user
                WHERE portal_sessions.username = updated_user.username
                  AND portal_sessions.session_type = 'student'
                  AND portal_sessions.token_hash <> $4
                RETURNING portal_sessions.token_hash
             )
             SELECT username FROM updated_user`,
            [username, salt, passwordHash, hashSessionToken(keepToken || '')]
        );
        return result.rowCount === 1;
    }

    /** Sets (or clears, with null) the personal recovery e-mail. Nothing else on the account changes. */
    async function updateRecoveryEmail(username, recoveryEmail) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'UPDATE portal_users SET recovery_email = $2 WHERE username = $1 RETURNING username',
            [username, recoveryEmail || null]
        );
        return result.rowCount === 1;
    }

    return {
        findUser,
        findUserByUniversityEmail,
        getStudentProfile,
        createUser,
        updateStudentProfile,
        updateRecoveryEmail,
        changeStudentPassword
    };
}
