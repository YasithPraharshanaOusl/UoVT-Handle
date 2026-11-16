// Organization lists and requests: the active departments, the sign-up choices (campus, faculty, department and the degree
// courses of a department that has several; both kept in memory for a short time), the
// pending organization requests, and the admin review that approves or rejects one. Moved out of portal-store.js unchanged,
// except that the memory time is handed in as `memoSeconds` instead of read from the store's constant.
// The store hands in the database pool, the memory helper and that time.
import { getOrCreateOrganizationId } from './portal-organization.js';

export function createOrganizationReviewStore({ getPool, memo, memoSeconds }) {
    function getActiveDepartments() {
        return memo('departments', memoSeconds, loadActiveDepartments);
    }

    async function loadActiveDepartments() {
        const result = await getPool().query(
            `SELECT department.id, department.name, faculty.name AS faculty,
                    university.id AS university_id, university.name AS university,
                    university.is_uovt
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
             ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name), department.id`
        );
        return result.rows;
    }

    function getSignupOrganizationOptions() {
        return memo('signup-options', memoSeconds, loadSignupOrganizationOptions);
    }

    async function loadSignupOrganizationOptions() {
        const [universities, faculties, departments, degreeCourses] = await Promise.all([
            getPool().query(
                `SELECT id, name, is_uovt
                 FROM portal_universities
                 WHERE active = TRUE
                 ORDER BY is_uovt DESC, LOWER(name)`
            ),
            getPool().query(
                `SELECT faculty.id, faculty.name, faculty.university_id
                 FROM portal_faculties AS faculty
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE faculty.active = TRUE AND university.active = TRUE
                 ORDER BY LOWER(faculty.name)`
            ),
            getPool().query(
                `SELECT department.id, department.name, department.faculty_id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 ORDER BY LOWER(department.name)`
            ),
            // Only the courses of a department that has TWO OR MORE active ones: for every other department the sign-up asks nothing.
            getPool().query(
                `SELECT course.id, course.name, course.code, course.department_id
                 FROM portal_degree_courses AS course
                 JOIN portal_departments AS department ON department.id = course.department_id
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE course.active = TRUE
                   AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                   AND course.department_id IN (
                       SELECT department_id FROM portal_degree_courses WHERE active = TRUE
                       GROUP BY department_id HAVING COUNT(*) >= 2
                   )
                 ORDER BY course.department_id, course.sort_order, LOWER(course.name), course.id`
            )
        ]);
        return {
            universities: universities.rows,
            faculties: faculties.rows,
            departments: departments.rows,
            degreeCourses: degreeCourses.rows
        };
    }

    async function getPendingOrganizationRequests() {
        const result = await getPool().query(
            `SELECT request.id, request.university_name, request.faculty_name, request.department_name,
                    request.submitted_by, request.created_at,
                    COUNT(student.username)::INT AS student_count
             FROM portal_organization_requests AS request
             LEFT JOIN portal_users AS student ON student.organization_request_id = request.id
             WHERE request.status = 'pending'
             GROUP BY request.id
             ORDER BY request.created_at, request.id`
        );
        return result.rows;
    }

    async function reviewOrganizationRequest(id, approved, reviewedBy) {
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const requestResult = await client.query(
                `SELECT id, university_name, faculty_name, department_name
                 FROM portal_organization_requests
                 WHERE id = $1 AND status = 'pending'
                 FOR UPDATE`,
                [id]
            );
            if (!requestResult.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            const request = requestResult.rows[0];
            let universityId = null;
            let facultyId = null;
            let departmentId = null;
            if (approved) {
                universityId = await getOrCreateOrganizationId(
                    client,
                    'portal_universities',
                    null,
                    request.university_name
                );
                facultyId = await getOrCreateOrganizationId(
                    client,
                    'portal_faculties',
                    universityId,
                    request.faculty_name
                );
                departmentId = await getOrCreateOrganizationId(
                    client,
                    'portal_departments',
                    facultyId,
                    request.department_name
                );
                await client.query(
                    `UPDATE portal_users
                     SET university_id = university.id, university_name = university.name,
                         faculty = faculty.name, department_id = department.id,
                         department = department.name, organization_request_id = NULL
                     FROM portal_universities AS university,
                          portal_faculties AS faculty,
                          portal_departments AS department
                     WHERE portal_users.organization_request_id = $1
                       AND university.id = $2 AND faculty.id = $3 AND department.id = $4`,
                    [id, universityId, facultyId, departmentId]
                );
            }
            await client.query(
                `UPDATE portal_organization_requests
                 SET status = $2, resolved_university_id = $3, resolved_faculty_id = $4,
                     resolved_department_id = $5, reviewed_by = $6, reviewed_at = NOW()
                 WHERE id = $1`,
                [id, approved ? 'approved' : 'rejected', universityId, facultyId, departmentId, reviewedBy]
            );
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        getActiveDepartments,
        getSignupOrganizationOptions,
        getPendingOrganizationRequests,
        reviewOrganizationRequest
    };
}
