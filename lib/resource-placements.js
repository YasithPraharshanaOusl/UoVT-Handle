// Academic placements: where one shared resource appears (department or degree, year, semester, subject).
const MAX_ROWS = 100;
const int = (value, max) => { const n = Number(value); return Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
const keyOf = row => [row.department_id, row.degree_course_id || 0, row.study_year, row.semester].join(':');

// allowed: null = every department (System Admin). Otherwise a Set of department ids. Missing = none.
const may = (allowed, id) => allowed === null || Boolean(allowed?.has(Number(id)));

export function validatePlacements(input, allowed) {
    if (!Array.isArray(input) || input.length > MAX_ROWS) return { error: `Send up to ${MAX_ROWS} placements.` };
    const rows = new Map();
    for (const item of input) {
        const row = {
            department_id: int(item?.departmentId, Number.MAX_SAFE_INTEGER),
            degree_course_id: item?.degreeCourseId ? int(item.degreeCourseId, Number.MAX_SAFE_INTEGER) : null,
            study_year: int(item?.studyYear, 10), semester: int(item?.semester, 12),
            subject_title: String(item?.subjectTitle || '').trim(), module_code: String(item?.moduleCode || '').trim() || null
        };
        if (!row.department_id || !row.study_year || !row.semester || (item.degreeCourseId && !row.degree_course_id)
            || !row.subject_title || row.subject_title.length > 200 || (row.module_code || '').length > 40) return { error: 'A placement is incomplete or not valid.' };
        if (!may(allowed, row.department_id)) return { error: 'You cannot add this resource to that department.' };
        if (rows.has(keyOf(row))) return { error: 'The same placement is listed twice.' };
        rows.set(keyOf(row), row);
    }
    return { rows: [...rows.values()] };
}

/** Replaces the placements this person may manage; other departments' rows stay. */
export async function savePlacements(pool, resourceId, input, allowed) {
    const { rows, error } = validatePlacements(input, allowed);
    if (error) return { error };
    if (allowed !== null && !allowed?.size) return { error: 'You cannot manage placements.' };
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM portal_resource_placements WHERE resource_id = $1 AND ($2::bigint[] IS NULL OR department_id = ANY($2))',
            [resourceId, allowed === null ? null : [...allowed]]);
        for (const row of rows) {
            await client.query(`INSERT INTO portal_resource_placements (resource_id, department_id, degree_course_id, study_year, semester, subject_title, module_code)
                VALUES ($1,$2,$3,$4,$5,$6,$7)`, [resourceId, row.department_id, row.degree_course_id, row.study_year, row.semester, row.subject_title, row.module_code]);
        }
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
    const found = new Map(visible.map(resource => [String(resource.id), resource]));
    for (const resource of placed) {
        if (resource.active === true && !resource.admin_only && (!resource.batch || String(resource.batch) === String(batch))) found.set(String(resource.id), resource);
    }
    return [...found.values()].flatMap(resource => {
        const own = rows.filter(row => String(row.resource_id) === String(resource.id));
        // A degree's own row wins over a department-wide row.
        const exact = own.filter(row => row.degree_course_id);
        const use = exact.length ? exact : own;
        return use.length ? use.map(row => ({ ...resource, study_year: null, semester: row.semester, subject_title: row.subject_title, module_code: row.module_code })) : [resource];
    });
}
