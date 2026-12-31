// One placement for many saved links (for example, the links just imported from a spreadsheet). Only adds.
import { validatePlacements, checkAcademic } from './resource-placements.js';

export async function addToMany(pool, body = {}, { preview = false } = {}) {
    const links = [...new Set(String(body.links || '').split(/\s+/).filter(Boolean))];
    if (!links.length || links.length > 500) return { error: 'Paste 1 to 500 links.' };
    if (typeof body.target !== 'string' || !/^\d+:\d*$/.test(body.target)) return { error: 'Choose a department or degree.' };
    const [departmentId, degreeCourseId] = body.target.split(':');
    const subject = String(body.subject || '').trim();
    const checked = validatePlacements([{ departmentId, degreeCourseId, studyYear: body.year, semester: body.semester, subjectTitle: subject || 'own', moduleCode: body.code }], null);
    if (checked.error) return checked;
    const row = checked.rows[0];
    const problem = await checkAcademic(pool, [row]);
    if (problem) return { error: problem };
    const { rows: found } = await pool.query('SELECT link_url, COUNT(*)::INT AS copies, MIN(id) AS id FROM portal_resources WHERE active AND link_url = ANY($1::text[]) GROUP BY link_url', [links]);
    // A link saved more than once may be different resources: never guess which one was meant.
    const ids = found.filter(item => item.copies === 1).map(item => item.id);
    const ambiguous = found.filter(item => item.copies > 1).map(item => item.link_url);
    const missing = links.length - found.length;
    if (preview) {
        const { rows: [{ total }] } = await pool.query(`SELECT COUNT(*)::INT AS total FROM portal_resource_placements WHERE resource_id = ANY($1::bigint[])
            AND department_id = $2 AND COALESCE(degree_course_id, 0) = COALESCE($3::bigint, 0) AND study_year = $4 AND semester = $5`,
            [ids, row.department_id, row.degree_course_id, row.study_year, row.semester]);
        return { add: ids.length - total, skipped: total, ambiguous, missing };
    }
    const added = await pool.query(`INSERT INTO portal_resource_placements (resource_id, department_id, degree_course_id, study_year, semester, subject_title, module_code)
        SELECT id, $2::bigint, $3::bigint, $4::smallint, $5::smallint, LEFT(COALESCE(NULLIF($6::text, ''), subject_title), 200), $7::text
        FROM portal_resources WHERE active AND id = ANY($1::bigint[])
        ON CONFLICT DO NOTHING`, [ids, row.department_id, row.degree_course_id, row.study_year, row.semester, subject, row.module_code]);
    return { added: added.rowCount, skipped: ids.length - added.rowCount, ambiguous, missing };
}
