// Degree courses under a department: list, add, rename, change the years, turn on or off.
//
// THE RULE: a department with no ACTIVE degree-course row has ONE implicit course, the department itself. That is how a one-programme
// department works (one department = one programme), so it needs no seed, no migration and no extra question. A department that really
// has two or more courses gets rows here. A 3-year General degree and a 4-year Honours degree of the same programme normally
// stay ONE course: the materials of semesters 7-8 simply exist, and a course may say `duration_years` (empty = 4 years = 8 semesters).
//
// The store hands in the database pool, the schema check and the cache clear. Nothing is ever deleted: a course is turned off.
import { cleanString, parseId } from './api-validate.js';
import { termLabelOf } from './term-structure.js';
import { isValidDurationYears, durationYearsOf, semestersFor } from './study-period.js';
import { degreeTitle, readPlanLength, DEFAULT_SEMESTERS_PER_YEAR } from './degree-catalogue.js';
import { cleanPreviousNames, nextPreviousNames } from './degree-names.js';
import { deleteIntoTrash } from './trash-sql.js';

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

/** The semesters of a course row: its configured years × terms/year plan (at most 16), else the plain years rule. */
function semestersOfRow(row) {
    const plan = readPlanLength(durationYearsOf(row.duration_years) ?? 4, row.semesters_per_year ?? DEFAULT_SEMESTERS_PER_YEAR);
    return plan ? Array.from({ length: plan.semesters }, (_, index) => index + 1) : semestersFor(row.duration_years);
}

/** The parts a course keeps about what the degree is (all optional): { awardCode, awardName, studyMode, semestersPerYear, fieldName, fieldCode }. */
function detailsOf(row) {
    return {
        awardCode: row.award_code ?? null, awardName: row.award_name ?? null, studyMode: row.study_mode ?? null,
        semestersPerYear: Number(row.semesters_per_year) || DEFAULT_SEMESTERS_PER_YEAR,
        termLabel: termLabelOf(row.term_label),
        fieldName: row.field_name ?? null, fieldCode: row.field_code ?? null
    };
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
            code: null, durationYears: null, semesters: semestersFor(null), title: String(department?.name || ''),
            awardCode: null, awardName: null, studyMode: null, semestersPerYear: DEFAULT_SEMESTERS_PER_YEAR, termLabel: 'Semester', fieldName: null, fieldCode: null
        }];
    }
    return [...active]
        .sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || String(a.name).localeCompare(String(b.name)) || (Number(a.id) - Number(b.id)))
        .map(row => ({
            id: Number(row.id), implicit: false, departmentId: Number(row.department_id), name: row.name, code: row.code ?? null,
            durationYears: durationYearsOf(row.duration_years), semesters: semestersOfRow(row),
            ...detailsOf(row), previousNames: cleanPreviousNames(row.previous_names, row.name),
            title: row.award_name ? degreeTitle({ awardName: row.award_name, studyMode: row.study_mode, fieldName: row.field_name }) : row.name
        }));
}

/**
 * The sign-up and settings pages show the department's degree list when it has ONE or more active courses: with one course it is
 * chosen for the student, with several the student picks one. A department with no course rows asks the student to describe the degree.
 */
export function shouldAskDegreeCourse(courses) {
    return Array.isArray(courses) && courses.filter(course => !course.implicit).length >= 1;
}

/** The six detail values of an insert or an update, in the order $5..$10: award code, award name, mode, semesters a year, field name, field code. */
function detailValues(details) {
    return [
        details?.awardCode ?? null, details?.awardName ?? null, details?.studyMode ?? null,
        details?.semestersPerYear ?? DEFAULT_SEMESTERS_PER_YEAR, details?.fieldName ?? null, details?.fieldCode ?? null
    ];
}

export function createDegreeCourseStore({ getPool, ensurePlatformSchema, clearMemo }) {
    const COLUMNS = 'course.id, course.department_id, course.name, course.code, course.duration_years, course.sort_order, course.active, '
        + 'course.award_code, course.award_name, course.study_mode, course.semesters_per_year, course.field_name, course.field_code, course.previous_names, course.term_label';
    const RETURNING = 'id, department_id, name, code, duration_years, sort_order, active, award_code, award_name, study_mode, semesters_per_year, field_name, field_code, previous_names, term_label';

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
    async function addDegreeCourse(departmentId, name, { code = null, durationYears = null, details = null, previousNames = null } = {}) {
        const id = parseId(departmentId);
        const cleanName = cleanCourseName(name) || cleanCourseName(details?.title || '');
        if (id === null || cleanName.length < NAME_MIN || !isValidDurationYears(durationYears)) return null;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_degree_courses (department_id, name, code, duration_years, sort_order,
                                                award_code, award_name, study_mode, semesters_per_year, field_name, field_code, previous_names, term_label)
             SELECT department.id, $2, $3, $4,
                    COALESCE((SELECT MAX(existing.sort_order) + 10 FROM portal_degree_courses AS existing WHERE existing.department_id = department.id), 10),
                    $5, $6, $7, $8, $9, $10, $11::text[], $12
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE department.id = $1 AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
             ON CONFLICT DO NOTHING
             RETURNING ${RETURNING}`,
            [id, cleanName, cleanCourseCode(code), durationYearsOf(details?.years ?? durationYears), ...detailValues(details), cleanPreviousNames(previousNames, cleanName), termLabelOf(details?.termLabel)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    /**
     * Rename a course and / or change its code and years. Returns the row, or null (not found, name not valid, or the name is taken in that department).
     * The name it had before goes onto `previous_names` (the row, and so every past paper, stays the same). `previousNames` is the "Former names"
     * box of the admin form: null = the box was not on the form, so the stored list is kept.
     */
    async function updateDegreeCourse(courseId, { name, code = null, durationYears = null, details = null, previousNames = null } = {}) {
        const id = parseId(courseId);
        const cleanName = cleanCourseName(name) || cleanCourseName(details?.title || '');
        if (id === null || cleanName.length < NAME_MIN || !isValidDurationYears(durationYears)) return null;
        await ensurePlatformSchema();
        try {
            const before = await getPool().query('SELECT name, previous_names FROM portal_degree_courses WHERE id = $1', [id]);
            if (before.rows.length === 0) return null;
            const former = nextPreviousNames(before.rows[0].name, cleanName, before.rows[0].previous_names, previousNames);
            // Without `details` the degree's parts are left as they are (a plain rename never wipes them).
            const result = details
                ? await getPool().query(
                    `UPDATE portal_degree_courses
                     SET name = $2, code = $3, duration_years = $4,
                         award_code = $5, award_name = $6, study_mode = $7, semesters_per_year = $8, field_name = $9, field_code = $10,
                         previous_names = $11::text[], term_label = $12
                     WHERE id = $1
                     RETURNING ${RETURNING}`,
                    [id, cleanName, cleanCourseCode(code), durationYearsOf(details.years ?? durationYears), ...detailValues(details), former, termLabelOf(details.termLabel)]
                )
                : await getPool().query(
                    `UPDATE portal_degree_courses
                     SET name = $2, code = $3, duration_years = $4, previous_names = $5::text[]
                     WHERE id = $1
                     RETURNING ${RETURNING}`,
                    [id, cleanName, cleanCourseCode(code), durationYearsOf(durationYears), former]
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

    // Delete one degree course that nobody uses: no student, no representative request or submission and no link that is shared
    // with it (deleting it would silently take a link's audience away). A course that is in use is only ever turned off.
    async function deleteDegreeCourse(courseId) {
        const id = parseId(courseId);
        if (id === null) return false;
        await ensurePlatformSchema();
        const result = await deleteIntoTrash(getPool(), { table: 'portal_degree_courses', alias: 'course', kind: 'degree_course', labelColumn: 'name', params: [id], where: `course.id = $1
                  AND NOT EXISTS (SELECT 1 FROM portal_users AS student WHERE student.degree_course_id = course.id)
                  AND NOT EXISTS (SELECT 1 FROM portal_representative_requests AS request WHERE request.degree_course_id = course.id)
                  AND NOT EXISTS (SELECT 1 FROM portal_representative_submissions AS submission WHERE submission.degree_course_id = course.id)
                  AND NOT EXISTS (SELECT 1 FROM portal_resource_scopes AS scope WHERE scope.degree_course_id = course.id)` });
        clearMemo();
        return result.rowCount === 1;
    }

    return { getDegreeCourseRows, getAllDegreeCourseRows, getDegreeCourses, addDegreeCourse, updateDegreeCourse, setDegreeCourseActive, deleteDegreeCourse };
}
