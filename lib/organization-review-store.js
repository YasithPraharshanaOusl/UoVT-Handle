// Organization lists and requests: the active departments, the sign-up choices (campus, faculty, department and the degree
// courses of a department; both kept in memory for a short time), the
// pending organization requests, and the admin review that approves or rejects one. Moved out of portal-store.js unchanged,
// except that the memory time is handed in as `memoSeconds` instead of read from the store's constant.
// The store hands in the database pool, the memory helper and that time.
import { getOrCreateOrganizationId } from './portal-organization.js';
import { catalogueForClient, cleanTypedName } from './degree-catalogue.js';

const MAX_TYPED_FIELD_NAMES = 60;

export function createOrganizationReviewStore({ getPool, memo, memoSeconds }) {
    function getActiveDepartments() {
        return memo('departments', memoSeconds, loadActiveDepartments);
    }

    async function loadActiveDepartments() {
        const result = await getPool().query(
            `SELECT department.id, department.name, faculty.id AS faculty_id, faculty.name AS faculty,
                    university.id AS university_id, university.name AS university,
                    university.is_home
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
        const [universities, faculties, departments, degreeCourses, typedFields] = await Promise.all([
            getPool().query(
                `SELECT id, name, is_home
                 FROM portal_universities
                 WHERE active = TRUE
                 ORDER BY is_home DESC, LOWER(name)`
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
            // The active courses of every department that has any (one course is chosen for the student, several are a list), with the
            // parts of each degree (award, mode, years, semesters a year, field) so the page can show them. A department with none asks
            // the student to describe the degree.
            getPool().query(
                `SELECT course.id, course.name, course.code, course.department_id, course.duration_years,
                        course.award_code, course.award_name, course.study_mode, course.semesters_per_year, course.field_name, course.field_code, course.previous_names, course.term_label
                 FROM portal_degree_courses AS course
                 JOIN portal_departments AS department ON department.id = course.department_id
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE course.active = TRUE
                   AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 ORDER BY course.department_id, course.sort_order, LOWER(course.name), course.id`
            ),
            // The names after "in" that students of a department wrote or chose for their own degree (portal_users.degree_custom), one row per
            // name whatever its capital letters or spaces, in the spelling of the first student, most used first. The sign-up list shows them
            // to the next student of that department, so a typed name has to be typed only once. No new table: the student's own row is the record.
            getPool().query(
                `SELECT student.department_id,
                        (ARRAY_AGG(BTRIM(student.degree_custom->>'fieldName') ORDER BY student.created_at, student.username))[1] AS name,
                        COUNT(*)::INT AS students
                 FROM portal_users AS student
                 JOIN portal_departments AS department ON department.id = student.department_id
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE student.degree_custom IS NOT NULL
                   AND jsonb_typeof(student.degree_custom->'fieldName') = 'string'
                   AND CHAR_LENGTH(BTRIM(student.degree_custom->>'fieldName')) BETWEEN 2 AND 100
                   AND student.account_active = TRUE
                   AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                 GROUP BY student.department_id, LOWER(REGEXP_REPLACE(BTRIM(student.degree_custom->>'fieldName'), '[[:space:]]+', ' ', 'g'))
                 ORDER BY student.department_id, students DESC, 2
                 LIMIT 2000`
            )
        ]);
        // At most 60 names for one department, and only names that pass the same check as a typed name (no angle brackets, no control characters).
        const perDepartment = new Map();
        const degreeFieldNames = [];
        for (const row of typedFields.rows) {
            const name = cleanTypedName(row.name, 100);
            const count = perDepartment.get(String(row.department_id)) || 0;
            if (!name || count >= MAX_TYPED_FIELD_NAMES) continue;
            perDepartment.set(String(row.department_id), count + 1);
            degreeFieldNames.push({ department_id: row.department_id, name });
        }
        return {
            universities: universities.rows,
            faculties: faculties.rows,
            departments: departments.rows,
            degreeCourses: degreeCourses.rows,
            degreeFieldNames,
            degreeCatalogue: catalogueForClient()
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
