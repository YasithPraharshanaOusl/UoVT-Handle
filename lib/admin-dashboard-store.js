// Admin dashboard counters: totals, users per university / faculty / department, 14-day sign-ups, resource analytics
// and representative counts. Moved out of portal-store.js unchanged. It only reads; the store hands in the database pool,
// the schema check and getResourceAnalytics (so the store builds this piece after the resource pieces).

export function createAdminDashboardStore({ getPool, ensurePlatformSchema, getResourceAnalytics }) {
    async function getAdminDashboardStats({ days } = {}) {
        const range = [7, 30, 90].includes(Number(days)) ? Number(days) : null;
        const registrationDays = range || 14;
        await ensurePlatformSchema();
        const [
            totals,
            universities,
            departments,
            faculties,
            registrations,
            analytics,
            representatives,
            missingEssentials
        ] = await Promise.all([
            getPool().query(
                `SELECT COUNT(*)::INT AS total_users,
                        COUNT(*) FILTER (WHERE university.is_home = TRUE)::INT AS home_users,
                        COUNT(*) FILTER (WHERE university.is_home = FALSE)::INT AS other_university_users,
                        COUNT(*) FILTER (WHERE student.account_active = TRUE)::INT AS active_users,
                        COUNT(*) FILTER (WHERE student.account_active = FALSE)::INT AS disabled_users,
                        COUNT(*) FILTER (WHERE student.email_verified = TRUE)::INT AS verified_users,
                        COUNT(*) FILTER (WHERE student.email_verified = FALSE)::INT AS unverified_users,
                        COUNT(*) FILTER (WHERE student.account_approved = FALSE AND student.account_locked = FALSE)::INT AS pending_account_approvals,
                        COUNT(*) FILTER (WHERE student.account_locked = TRUE)::INT AS locked_users,
                        COUNT(*) FILTER (WHERE student.organization_request_id IS NOT NULL)::INT AS pending_organization_users,
                        COUNT(*) FILTER (WHERE student.created_at >= NOW() - INTERVAL '30 days')::INT AS new_users_30_days,
                        COUNT(*) FILTER (WHERE student.created_at >= NOW() - INTERVAL '7 days')::INT AS new_users_7_days,
                        (SELECT COUNT(*)::INT FROM portal_universities WHERE active = TRUE) AS active_universities,
                        (SELECT COUNT(*)::INT
                         FROM portal_faculties AS faculty
                         JOIN portal_universities AS university ON university.id = faculty.university_id
                         WHERE faculty.active = TRUE AND university.active = TRUE) AS active_faculties,
                        (SELECT COUNT(*)::INT
                         FROM portal_departments AS department
                         JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                         JOIN portal_universities AS university ON university.id = faculty.university_id
                         WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE) AS active_departments,
                        (SELECT COUNT(*)::INT FROM portal_resources) AS total_resources
                 FROM portal_users AS student
                 LEFT JOIN portal_universities AS university ON university.id = student.university_id`
            ),
            getPool().query(
                `SELECT university.id, university.name, university.is_home, university.active,
                       COUNT(student.username)::INT AS user_count
                FROM portal_universities AS university
                LEFT JOIN portal_users AS student ON student.university_id = university.id
                 GROUP BY university.id
                 ORDER BY user_count DESC, LOWER(university.name)`
            ),
            getPool().query(
                `SELECT department.id, department.name, faculty.name AS faculty,
                        university.name AS university, COUNT(student.username)::INT AS user_count,
                        (SELECT COUNT(*)::INT FROM portal_degree_courses AS dc WHERE dc.department_id = department.id AND dc.active = TRUE) AS degree_count
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 LEFT JOIN portal_users AS student ON student.department_id = department.id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 GROUP BY department.id, faculty.name, university.name
                 ORDER BY user_count DESC, LOWER(department.name)
                 LIMIT 15`
            ),
            getPool().query(
                `SELECT faculty.id, faculty.name, university.name AS university,
                        COUNT(student.username)::INT AS user_count
                 FROM portal_faculties AS faculty
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 LEFT JOIN portal_departments AS department ON department.faculty_id = faculty.id
                 LEFT JOIN portal_users AS student ON student.department_id = department.id
                 WHERE faculty.active = TRUE AND university.active = TRUE
                 GROUP BY faculty.id, university.name
                 ORDER BY user_count DESC, LOWER(faculty.name)
                 LIMIT 12`
            ),
            getPool().query(
                `/*mysql:signups-by-day*/ SELECT TO_CHAR(day::DATE, 'YYYY-MM-DD') AS date,
                        COUNT(student.username)::INT AS user_count
                 FROM generate_series(CURRENT_DATE - ($1::INT * INTERVAL '1 day'), CURRENT_DATE, INTERVAL '1 day') AS day
                 LEFT JOIN portal_users AS student ON student.created_at::DATE = day::DATE
                 GROUP BY day
                 ORDER BY day`, [registrationDays - 1]
            ),
            getResourceAnalytics({ limit: 10, days: range || 30 }),
            getPool().query(
                `SELECT
                    (SELECT COUNT(*)::INT FROM portal_representative_requests WHERE status = 'pending') AS pending_requests,
                    (SELECT COUNT(*)::INT FROM portal_representative_requests WHERE status = 'approved') AS approved_representatives,
                    (SELECT COUNT(*)::INT FROM portal_representative_submissions WHERE status = 'pending') AS pending_submissions,
                    (SELECT COUNT(*)::INT
                     FROM portal_representative_messages AS message
                     JOIN portal_representative_requests AS request ON request.username = message.username
                     WHERE request.status = 'approved'
                       AND message.sender_role = 'representative'
                       AND message.admin_read_at IS NULL) AS unread_messages`
            ),
            getPool().query(
                `SELECT
                    (SELECT COUNT(*)::INT FROM portal_departments AS dep
                     JOIN portal_faculties AS fac ON fac.id = dep.faculty_id
                     JOIN portal_universities AS uni ON uni.id = fac.university_id
                     WHERE dep.active = TRUE AND fac.active = TRUE AND uni.active = TRUE
                       AND NOT EXISTS (
                           SELECT 1 FROM portal_resources AS r
                           WHERE r.active = TRUE AND r.category = 'degreeHandbook'
                             AND (r.visible_to_all_departments = TRUE
                                  OR EXISTS (SELECT 1 FROM portal_resource_departments AS rd WHERE rd.resource_id = r.id AND rd.department_id = dep.id)
                                  OR EXISTS (SELECT 1 FROM portal_resource_scopes AS rs WHERE rs.resource_id = r.id AND (rs.faculty_id = dep.faculty_id OR rs.university_id = fac.university_id)))
                       )) AS missing_handbooks,
                    (SELECT COUNT(*)::INT FROM portal_departments AS dep
                     JOIN portal_faculties AS fac ON fac.id = dep.faculty_id
                     JOIN portal_universities AS uni ON uni.id = fac.university_id
                     WHERE dep.active = TRUE AND fac.active = TRUE AND uni.active = TRUE
                       AND NOT EXISTS (
                           SELECT 1 FROM portal_resources AS r
                           WHERE r.active = TRUE AND r.category = 'timetable'
                             AND (r.visible_to_all_departments = TRUE
                                  OR EXISTS (SELECT 1 FROM portal_resource_departments AS rd WHERE rd.resource_id = r.id AND rd.department_id = dep.id)
                                  OR EXISTS (SELECT 1 FROM portal_resource_scopes AS rs WHERE rs.resource_id = r.id AND (rs.faculty_id = dep.faculty_id OR rs.university_id = fac.university_id)))
                       )) AS missing_timetables`
            )
        ]);
        return {
            totals: totals.rows[0],
            universities: universities.rows,
            departments: departments.rows,
            faculties: faculties.rows,
            registrations: registrations.rows,
            registrationDays,
            analyticsDays: range || 30,
            analytics,
            representatives: representatives.rows[0],
            missingEssentials: missingEssentials.rows[0] || { missing_handbooks: 0, missing_timetables: 0 }
        };
    }

    return {
        getAdminDashboardStats
    };
}
