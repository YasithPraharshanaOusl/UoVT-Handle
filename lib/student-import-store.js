// Students > Import CSV in the database: find the students a file names, and move them to their new semester in one statement.
import { semestersOfOption } from './student-profile.js';
import { termLabelOfProfile } from './term-structure.js';
import { readPlanLength } from './degree-catalogue.js';
import { importDetail } from './student-import.js';

/** How many semesters this student's degree has: the course on the list, the degree they described, or the compatible 8-semester default. */
export function maxSemesterOf(row) {
    if (row.degree_course_id) return semestersOfOption({ duration_years: row.duration_years, semesters_per_year: row.semesters_per_year });
    const custom = row.degree_custom && typeof row.degree_custom === 'object' ? row.degree_custom : null;
    const plan = custom ? readPlanLength(custom.years, custom.semestersPerYear) : null;
    return plan ? plan.semesters : 8;
}

export function createStudentImportStore({ getPool, ensurePlatformSchema, recordSecurityEvent }) {
    /** The students named by the rows: { byUsername: Map(lower username -> student), byIndex: Map(lower index -> [students]) }. */
    async function findStudentsForImport(rows) {
        await ensurePlatformSchema();
        const usernames = [...new Set(rows.map(row => row.username).filter(Boolean))];
        const indexes = [...new Set(rows.filter(row => !row.username).map(row => row.index.toLowerCase()).filter(Boolean))];
        const found = { byUsername: new Map(), byIndex: new Map() };
        if (!usernames.length && !indexes.length) return found;
        const result = await getPool().query(
            `SELECT student.username, student.university_index_no, student.current_semester, student.degree_course_id, student.degree_custom,
                    course.duration_years, course.semesters_per_year, course.term_label
             FROM portal_users AS student
             LEFT JOIN portal_degree_courses AS course ON course.id = student.degree_course_id
             WHERE LOWER(student.username) = ANY($1::TEXT[]) OR LOWER(student.university_index_no) = ANY($2::TEXT[])`,
            [usernames, indexes]
        );
        for (const row of result.rows) {
            const student = { username: row.username, current_semester: row.current_semester, max_semester: maxSemesterOf(row), term_label: termLabelOfProfile(row) };
            found.byUsername.set(String(row.username).toLowerCase(), student);
            const index = String(row.university_index_no || '').toLowerCase();
            if (index) found.byIndex.set(index, [...(found.byIndex.get(index) || []), student]);
        }
        return found;
    }

    /** Move the students of a planned import to their new semester. Returns { applied } (students really changed). */
    async function applyStudentSemesters(changes, actor, fileRows) {
        if (!Array.isArray(changes) || changes.length === 0) return { applied: 0 };
        await ensurePlatformSchema();
        const result = await getPool().query(
            `/*mysql:student-semesters*/ UPDATE portal_users AS student SET current_semester = change.semester
             FROM (SELECT UNNEST($1::TEXT[]) AS username, UNNEST($2::INT[]) AS semester) AS change
             WHERE student.username = change.username AND student.current_semester IS DISTINCT FROM change.semester`,
            [changes.map(change => change.username), changes.map(change => change.semester)]
        );
        const applied = result.rowCount || 0;
        if (applied > 0 && typeof recordSecurityEvent === 'function') {
            await recordSecurityEvent({ eventType: 'students_imported', actor, detail: importDetail(applied, fileRows) }).catch(() => {});
        }
        return { applied };
    }

    return { findStudentsForImport, applyStudentSemesters };
}
