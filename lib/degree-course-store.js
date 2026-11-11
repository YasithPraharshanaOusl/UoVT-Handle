// Degree courses under a department: list, add, rename, change the years, turn on or off.
//
// THE RULE: a department with no ACTIVE degree-course row has ONE implicit course, the department itself. That is how UoVT works
// today (one department = one programme), so UoVT needs no seed, no migration and no extra question. A department that really
// has two or more courses gets rows here. A 3-year General degree and a 4-year Honours degree of the same programme normally
// stay ONE course: the materials of semesters 7-8 simply exist, and a course may say `duration_years` (empty = 4 years = 8 semesters).
//
// The store hands in the database pool, the schema check and the cache clear. Nothing is ever deleted: a course is turned off.
import { cleanString, parseId } from './api-validate.js';
import { isValidDurationYears, durationYearsOf, semestersFor } from './study-period.js';

const NAME_MIN = 2;
const NAME_MAX = 120;
const CODE_MAX = 24;

/** Collapse runs of white space, as the unique index does. */
export function cleanCourseName(value) {
    return cleanString(value, 400).replace(/\s+/g, ' ').slice(0, NAME_MAX).trim();
}

/** A short code in capitals and digits ("BST-H"), or null when empty. */
export function cleanCourseCode(value) {
    const code = cleanString(value, 80).replace(/\s+/g, '').toUpperCase().slice(0, CODE_MAX);
    return code || null;
}

/**
 * The courses a department offers, as the rest of the site should see them.
 *   active rows  -> those rows, in order, each with its semester list
 *   no active row -> ONE implicit course: { id: null, implicit: true, name: <department name>, durationYears: null, semesters: [1..8] }
 * `department` is { id, name }; `rows` are portal_degree_courses rows of that department (any state).
 */
export function resolveCourses(department, rows = []) {
    const active = (Array.isArray(rows) ? rows : []).filter(row => row && row.active !== false);
    if (active.length === 0) {
        return [{
            id: null, implicit: true, departmentId: department?.id ?? null, name: String(department?.name || ''),
            code: null, durationYears: null, semesters: semestersFor(null)
        }];
    }
    return [...active]
        .sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || String(a.name).localeCompare(String(b.name)) || (Number(a.id) - Number(b.id)))
        .map(row => ({
            id: Number(row.id), implicit: false, departmentId: Number(row.department_id), name: row.name, code: row.code ?? null,
            durationYears: durationYearsOf(row.duration_years), semesters: semestersFor(row.duration_years)
        }));
}

/** The sign-up and settings pages ask "which degree course?" only when a department has two or more active courses. */
export function shouldAskDegreeCourse(courses) {
    return Array.isArray(courses) && courses.filter(course => !course.implicit).length >= 2;
}

export function createDegreeCourseStore({ getPool, ensurePlatformSchema, clearMemo }) {
    const COLUMNS = 'course.id, course.department_id, course.name, course.code, course.duration_years, course.sort_order, course.active';

    /** Every course row of a department (also the turned-off ones), for the admin. */
    async function getDegreeCourseRows(departmentId) {
        const id = parseId(departmentId);
        if (id === null) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT ${COLUMNS}
             FROM portal_degree_courses AS course
             WHERE course.department_id = $1
             ORDER BY course.active DESC, course.sort_order, LOWER(course.name), course.id`,
            [id]
        );
        return result.rows;
    }

    /** Every course row of every department (also the turned-off ones): ONE query for the admin list instead of one per department. */
    async function getAllDegreeCourseRows() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT ${COLUMNS}
             FROM portal_degree_courses AS course
             ORDER BY course.department_id, course.active DESC, course.sort_order, LOWER(course.name), course.id`
        );
        return result.rows;
    }

    /** The courses of one department as students and forms should see them (the implicit-course rule applied). Null when the department does not exist. */
    async function getDegreeCourses(departmentId) {
        const id = parseId(departmentId);
        if (id === null) return null;
        await ensurePlatformSchema();
        const department = await getPool().query('SELECT id, name FROM portal_departments WHERE id = $1', [id]);
        if (department.rows.length === 0) return null;
        const rows = await getPool().query(
            `SELECT ${COLUMNS} FROM portal_degree_courses AS course WHERE course.department_id = $1 AND course.active = TRUE`,
            [id]
        );
        return resolveCourses(department.rows[0], rows.rows);
    }

    /**
     * Add a degree course under an active department (its faculty and university must be active too).
     * Returns the new row, or null when the name is not valid, the years are not valid, the department is not usable, or the name already exists there.
     */
    async function addDegreeCourse(departmentId, name, { code = null, durationYears = null } = {}) {
        const id = parseId(departmentId);
        const cleanName = cleanCourseName(name);
        if (id === null || cleanName.length < NAME_MIN || !isValidDurationYears(durationYears)) return null;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_degree_courses (department_id, name, code, duration_years, sort_order)
             SELECT department.id, $2, $3, $4,
                    COALESCE((SELECT MAX(existing.sort_order) + 10 FROM portal_degree_courses AS existing WHERE existing.department_id = department.id), 10)
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE department.id = $1 AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
             ON CONFLICT DO NOTHING
             RETURNING id, department_id, name, code, duration_years, sort_order, active`,
            [id, cleanName, cleanCourseCode(code), durationYearsOf(durationYears)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    /** Rename a course and / or change its code and years. Returns the row, or null (not found, name not valid, or the name is taken in that department). */
    async function updateDegreeCourse(courseId, { name, code = null, durationYears = null } = {}) {
        const id = parseId(courseId);
        const cleanName = cleanCourseName(name);
        if (id === null || cleanName.length < NAME_MIN || !isValidDurationYears(durationYears)) return null;
        await ensurePlatformSchema();
        try {
            const result = await getPool().query(
                `UPDATE portal_degree_courses
                 SET name = $2, code = $3, duration_years = $4
                 WHERE id = $1
                 RETURNING id, department_id, name, code, duration_years, sort_order, active`,
                [id, cleanName, cleanCourseCode(code), durationYearsOf(durationYears)]
            );
            return result.rows[0] || null;
        } catch (error) {
            if (error && error.code === '23505') return null; // the name already exists in this department
            throw error;
        } finally {
            clearMemo();
        }
    }

    /** Turn a course off or on. Never deletes. Returns true when one row changed. */
    async function setDegreeCourseActive(courseId, active) {
        const id = parseId(courseId);
        if (id === null || typeof active !== 'boolean') return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            'UPDATE portal_degree_courses SET active = $2 WHERE id = $1 AND active <> $2 RETURNING id',
            [id, active]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    return { getDegreeCourseRows, getAllDegreeCourseRows, getDegreeCourses, addDegreeCourse, updateDegreeCourse, setDegreeCourseActive };
}
