// Academic placements: where one shared resource appears (department or degree, year, semester, subject).
import { createHash } from 'node:crypto';
import { MAX_STUDY_YEAR, MAX_SEMESTER, DEFAULT_DURATION_YEARS, durationYearsOf, semestersOfYear } from './study-period.js';

import { parseId } from './api-validate.js';
import { semesterCode } from './library-period.js';

const MAX_ROWS = 100;
const int = (value, max) => { const n = parseId(value); return n && n <= max ? n : null; };
const keyOf = row => [row.department_id, row.degree_course_id || 0, row.study_year, row.semester].join(':');

// allowed: null = every department (System Admin). Otherwise a Set of department ids. Missing = none.
const may = (allowed, id) => allowed === null || Boolean(allowed?.has(Number(id)));

export function validatePlacements(input, allowed) {
    if (!Array.isArray(input) || input.length > MAX_ROWS) return { error: `Send up to ${MAX_ROWS} placements.` };
    const rows = new Map();
    for (const item of input) {
        if (!item || (item.degreeCourseId != null && item.degreeCourseId !== '' && !parseId(item.degreeCourseId))) {
            return { error: 'Invalid placement or degree.' };
        }
        const row = {
            department_id: int(item?.departmentId, Number.MAX_SAFE_INTEGER),
            degree_course_id: item?.degreeCourseId ? int(item.degreeCourseId, Number.MAX_SAFE_INTEGER) : null,
            study_year: int(item?.studyYear, MAX_STUDY_YEAR), semester: int(item?.semester, MAX_SEMESTER),
            subject_title: String(item?.subjectTitle || '').trim(), module_code: String(item?.moduleCode || '').trim() || null
        };
        if (!row.department_id || !row.study_year || !row.semester || (item.degreeCourseId && !row.degree_course_id)
            || !row.subject_title || row.subject_title.length > 200 || (row.module_code || '').length > 40) return { error: 'A placement is incomplete or not valid.' };
        if (item.assignmentId != null && item.assignmentId !== '') {
            row.lecturer_assignment_id = parseId(item.assignmentId);
            if (!row.lecturer_assignment_id) return { error: 'Invalid lecturer assignment.' };
        }
        if (item.curriculum != null && item.curriculum !== '') {
            if (typeof item.curriculum !== 'string' || item.curriculum.trim().length > 80) return { error: 'Invalid curriculum label.' };
            row.curriculum_label = item.curriculum.trim() || null;
        }
        if (!may(allowed, row.department_id)) return { error: 'You cannot add this resource to that department.' };
        if (rows.has(keyOf(row))) return { error: 'The same placement is listed twice.' };
        rows.set(keyOf(row), row);
    }
    return { rows: [...rows.values()] };
}

/** A degree's own length and periods per year decide which year and semester are possible. */
export function periodError(row, degree) {
    if (!degree) return null; // department-wide: only the general limits apply
    const years = durationYearsOf(degree.duration_years) ?? DEFAULT_DURATION_YEARS;
    if (row.study_year > years) return `Year ${row.study_year} is past the end of this degree (${years} years).`;
    return semestersOfYear(row.study_year, degree.semesters_per_year).includes(row.semester) ? null : `Semester ${row.semester} is not in year ${row.study_year}.`;
}

/** Checks new or changed rows against the organisation. Rows already saved (keys in `kept`) stay as they are. */
export async function checkAcademic(db, rows, kept = new Set()) {
    const fresh = rows.filter(row => !kept.has(keyOf(row)));
    if (!fresh.length) return null;
    const { rows: found } = await db.query(`SELECT d.id AS department_id, c.id AS degree_course_id, c.duration_years, c.semesters_per_year,
        (d.active AND f.active AND u.active) AS active, c.active AS degree_active
        FROM portal_departments d JOIN portal_faculties f ON f.id = d.faculty_id JOIN portal_universities u ON u.id = f.university_id
        LEFT JOIN portal_degree_courses c ON c.department_id = d.id WHERE d.id = ANY($1::bigint[])`, [fresh.map(row => row.department_id)]);
    for (const row of fresh) {
        const match = found.find(item => Number(item.department_id) === row.department_id && (!row.degree_course_id || Number(item.degree_course_id) === row.degree_course_id));
        if (!match?.active || (row.degree_course_id && !match.degree_active)) return 'That department or degree is not active.';
        const error = periodError(row, row.degree_course_id ? match : null);
        if (error) return error;
    }
    return null;
}

// A lecturer can have several assignments. Validate the selected assignment, never their name.
export async function checkTeaching(db, rows, saved = []) {
    const tagged = rows.filter(row => row.lecturer_assignment_id && !saved.some(old =>
        keyOf(old) === keyOf(row) && Number(old.lecturer_assignment_id) === row.lecturer_assignment_id));
    if (!tagged.length) return null;
    const result = await db.query(`SELECT a.id, a.department_id, a.degree_course_id
        FROM portal_lecturer_assignments a JOIN portal_lecturers l ON l.id = a.lecturer_id
        WHERE a.id = ANY($1::bigint[]) AND a.active AND l.status = 'active' FOR SHARE OF a, l`,
        [tagged.map(row => row.lecturer_assignment_id)]);
    return tagged.every(row => result.rows.some(a => Number(a.id) === row.lecturer_assignment_id
        && Number(a.department_id) === row.department_id
        && (a.degree_course_id == null || Number(a.degree_course_id) === row.degree_course_id)))
        ? null : 'Choose a lecturer assigned to the selected department or degree.';
}

export const revisionOf = saved => createHash('sha256').update(JSON.stringify(saved.map(row => [
    row.id, row.department_id, row.degree_course_id, row.study_year, row.semester,
    row.subject_title, row.module_code, row.lecturer_assignment_id, row.curriculum_label
]))).digest('hex');

export async function insertPlacements(db, resourceId, rows) {
    for (const row of rows) {
        const context = row.lecturer_assignment_id || row.curriculum_label;
        const params = [resourceId, row.department_id, row.degree_course_id, row.study_year, row.semester, row.subject_title, row.module_code];
        if (context) params.push(row.lecturer_assignment_id || null, row.curriculum_label || null);
        await db.query(`INSERT INTO portal_resource_placements
            (resource_id, department_id, degree_course_id, study_year, semester, subject_title, module_code${context ? ', lecturer_assignment_id, curriculum_label' : ''})
            VALUES ($1,$2,$3,$4,$5,$6,$7${context ? ',$8,$9' : ''})`, params);
    }
}

/** Replaces the placements this person may manage; other departments' rows stay. */
export async function savePlacements(pool, resourceId, input, allowed, expected) {
    const { rows, error } = validatePlacements(input, allowed);
    if (error) return { error };
    if (allowed !== null && !allowed?.size) return { error: 'You cannot manage placements.' };
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // The lock makes two saves of one resource take turns.
        const resource = await client.query('SELECT id FROM portal_resources WHERE id = $1 FOR UPDATE', [resourceId]);
        const { rows: saved = [] } = await client.query('SELECT * FROM portal_resource_placements WHERE resource_id = $1 ORDER BY id', [resourceId]);
        const problem = !resource.rows?.length ? 'That resource no longer exists.'
            : expected !== undefined && revisionOf(saved) !== expected ? 'These placements changed after you opened the page. Reload and try again.'
            : saved.some(row => row.lecturer_assignment_id || row.curriculum_label) && input.some(item => item.assignmentId === undefined || item.curriculum === undefined)
                ? 'Reload the editor to include teaching details.'
                : await checkAcademic(client, rows, new Set(saved.map(keyOf))) || await checkTeaching(client, rows, saved);
        if (problem) { await client.query('ROLLBACK'); return { error: problem }; }
        await client.query('DELETE FROM portal_resource_placements WHERE resource_id = $1 AND ($2::bigint[] IS NULL OR department_id = ANY($2))',
            [resourceId, allowed === null ? null : [...allowed]]);
        await insertPlacements(client, resourceId, rows);
        await client.query('COMMIT');
        return { saved: rows.length };
    } catch (failure) {
        await client.query('ROLLBACK');
        throw failure;
    } finally { client.release(); }
}

/** A student's placements. Before the migration is run there are none, so access stays as it is today. */
export async function placementsFor(db, { departmentId, degreeCourseId = null }) {
    if (!departmentId || process.env.RESOURCE_PLACEMENTS !== 'on') return [];
    try {
        const result = await db.query(`SELECT * FROM portal_resource_placements
            WHERE department_id = $1 AND (degree_course_id IS NULL OR degree_course_id = $2)`, [departmentId, degreeCourseId]);
        return result.rows;
    } catch (error) {
        if (error.code === '42P01') return [];
        throw error;
    }
}

/**
 * visible: resources today's rules already allow. placed: the resource rows named by `rows`.
 * Never grants hidden, admin-only or other-batch resources.
 */
export function applyPlacements(visible, placed, rows, { batch } = {}) {
    if (!rows.length && !placed.length) return visible;
    const byResource = new Map();
    for (const row of rows) {
        const id = String(row.resource_id);
        if (!byResource.has(id)) byResource.set(id, []);
        byResource.get(id).push(row);
    }
    const found = new Map(visible.map(resource => [String(resource.id), resource]));
    for (const resource of placed) {
        if (resource.active === true && !resource.admin_only && (!resource.batch || String(resource.batch) === String(batch))) found.set(String(resource.id), resource);
    }
    return [...found.values()].flatMap(resource => {
        const own = byResource.get(String(resource.id)) || [];
        // A degree's own row wins over a department-wide row.
        const exact = own.filter(row => row.degree_course_id);
        const use = exact.length ? exact : own;
        return use.length ? use.map(row => ({ ...resource, study_year: row.study_year, semester: semesterCode(row.semester), subject_title: row.subject_title, module_code: row.module_code })) : [resource];
    });
}
