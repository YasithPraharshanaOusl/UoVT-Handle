// Admin queries for universities, faculties and departments (list, add, switch on/off, delete).
// Moved out of portal-store.js unchanged. The store hands in the database pool.

import { trashCopy } from './trash-sql.js';

export function createOrganizationAdminStore({ getPool }) {
    async function getUniversities() {
        const result = await getPool().query(
            `SELECT university.id, university.name, university.is_home, university.active,
                    (SELECT COUNT(*) FROM portal_faculties AS faculty WHERE faculty.university_id = university.id) AS faculty_count,
                    (SELECT COUNT(*) FROM portal_users AS student WHERE student.university_id = university.id) AS student_count
             FROM portal_universities AS university
             ORDER BY university.is_home DESC, university.active DESC, LOWER(university.name)`
        );
        return result.rows;
    }

    async function addUniversity(name) {
        const result = await getPool().query(
            `INSERT INTO portal_universities (name)
             VALUES ($1) ON CONFLICT DO NOTHING RETURNING id`,
            [name]
        );
        return result.rowCount === 1;
    }

    async function setUniversityActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_universities
             SET active = $2
             WHERE id = $1 AND (is_home = FALSE OR $2 = TRUE)
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteUniversity(id) {
        const result = await getPool().query(
            `WITH gone AS (DELETE FROM portal_universities AS university
             WHERE university.id = $1 AND university.is_home = FALSE
               AND NOT EXISTS (SELECT 1 FROM portal_faculties AS faculty WHERE faculty.university_id = university.id)
               AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE student.university_id = university.id)
             RETURNING university.*) ${trashCopy('university', 'gone.name')} SELECT id FROM gone`,
            [id]
        );
        return result.rowCount === 1;
    }

    async function getDepartments() {
        const result = await getPool().query(
            `SELECT department.id, department.name, department.active, department.faculty_id,
                    faculty.name AS faculty, faculty.active AS faculty_active, faculty.university_id,
                    university.name AS university, university.active AS university_active,
                    university.is_home,
                    (SELECT COUNT(*) FROM portal_users AS student WHERE student.department_id = department.id) AS student_count,
                    (SELECT COUNT(*) FROM portal_resource_departments AS access WHERE access.department_id = department.id) AS resource_count
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             ORDER BY university.is_home DESC, university.active DESC, LOWER(university.name),
                      faculty.active DESC, LOWER(faculty.name), department.active DESC, LOWER(department.name)`
        );
        return result.rows;
    }

    async function getFaculties() {
        const result = await getPool().query(
            `SELECT faculty.id, faculty.name, faculty.active, faculty.university_id,
                    university.name AS university, university.active AS university_active, university.is_home,
                    (SELECT COUNT(*) FROM portal_departments AS department WHERE department.faculty_id = faculty.id) AS department_count
             FROM portal_faculties AS faculty
             JOIN portal_universities AS university ON university.id = faculty.university_id
             ORDER BY university.is_home DESC, university.active DESC, LOWER(university.name),
                      faculty.active DESC, LOWER(faculty.name)`
        );
        return result.rows;
    }

    async function addFaculty(name, universityId) {
        const result = await getPool().query(
            `INSERT INTO portal_faculties (name, university_id)
             SELECT $1, university.id
             FROM portal_universities AS university
             WHERE university.id = $2 AND university.active = TRUE
             ON CONFLICT DO NOTHING RETURNING id`,
            [name, universityId]
        );
        return result.rowCount === 1;
    }

    async function setFacultyActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_faculties
             SET active = $2
             WHERE id = $1
               AND EXISTS (SELECT 1 FROM portal_universities AS university
                           WHERE university.id = portal_faculties.university_id AND university.active = TRUE)
               AND ($2 = TRUE OR EXISTS (
                    SELECT 1
                    FROM portal_faculties AS other_faculty
                    JOIN portal_universities AS university ON university.id = other_faculty.university_id
                    WHERE other_faculty.id <> $1
                      AND other_faculty.active = TRUE
                      AND university.active = TRUE
               ))
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteFaculty(id) {
        const result = await getPool().query(
            `WITH gone AS (DELETE FROM portal_faculties AS faculty
             WHERE faculty.id = $1
               AND NOT EXISTS (SELECT 1 FROM portal_departments AS department WHERE department.faculty_id = faculty.id)
             RETURNING faculty.*) ${trashCopy('faculty', 'gone.name')} SELECT id FROM gone`,
            [id]
        );
        return result.rowCount === 1;
    }

    async function addDepartment(name, facultyId) {
        const result = await getPool().query(
            `INSERT INTO portal_departments (name, faculty_id)
             SELECT $1, faculty.id
             FROM portal_faculties AS faculty
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE faculty.id = $2 AND faculty.active = TRUE AND university.active = TRUE
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [name, facultyId]
        );
        return result.rowCount === 1;
    }

    async function setDepartmentActive(id, active) {
        const result = await getPool().query(
            `UPDATE portal_departments
             SET active = $2
             WHERE id = $1
               AND EXISTS (SELECT 1 FROM portal_faculties AS faculty
                           JOIN portal_universities AS university ON university.id = faculty.university_id
                           WHERE faculty.id = portal_departments.faculty_id
                             AND faculty.active = TRUE AND university.active = TRUE)
               AND ($2 = TRUE OR EXISTS (
                    SELECT 1
                    FROM portal_departments AS other_department
                    JOIN portal_faculties AS faculty ON faculty.id = other_department.faculty_id
                    JOIN portal_universities AS university ON university.id = faculty.university_id
                    WHERE other_department.id <> $1
                      AND other_department.active = TRUE
                      AND faculty.active = TRUE
                      AND university.active = TRUE
               ))
             RETURNING id`,
            [id, active]
        );
        return result.rowCount === 1;
    }

    async function deleteDepartment(id) {
        const result = await getPool().query(
            `WITH gone AS (DELETE FROM portal_departments AS department
             WHERE department.id = $1
               AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE student.department_id = department.id)
               AND NOT EXISTS (SELECT 1 FROM portal_resource_departments AS access WHERE access.department_id = department.id)
               AND NOT EXISTS (SELECT 1 FROM portal_degree_courses AS course WHERE course.department_id = department.id)
             RETURNING department.*) ${trashCopy('department', 'gone.name')} SELECT id FROM gone`,
            [id]
        );
        return result.rowCount === 1;
    }

    // Rename one university, faculty or department. 'ok' | 'duplicate' (another one of the same parent has the name) | 'missing'.
    // Only the name changes: ids, students, resources and degree courses stay attached.
    const RENAMEABLE = { university: 'portal_universities', faculty: 'portal_faculties', department: 'portal_departments' };
    async function renameOrganization(kind, id, name) {
        if (!Object.hasOwn(RENAMEABLE, kind)) throw new TypeError('Unknown organization kind.');
        try {
            const result = await getPool().query(`UPDATE ${RENAMEABLE[kind]} SET name = $2 WHERE id = $1 RETURNING id`, [id, name]);
            return result.rowCount === 1 ? 'ok' : 'missing';
        } catch (error) {
            if (error && error.code === '23505') return 'duplicate';
            throw error;
        }
    }

    return {
        renameOrganization, getUniversities, addUniversity, setUniversityActive, deleteUniversity,
        getDepartments, getFaculties, addFaculty, setFacultyActive,
        deleteFaculty, addDepartment, setDepartmentActive, deleteDepartment
    };
}
