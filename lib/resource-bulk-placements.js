// One placement for many saved links (for example, the links just imported from a spreadsheet). Only adds.
import { validatePlacements } from './resource-placements.js';

export async function addToMany(pool, body = {}) {
    const links = [...new Set(String(body.links || '').split(/\s+/).filter(Boolean))];
    if (!links.length || links.length > 500) return { error: 'Paste 1 to 500 links.' };
    const [departmentId, degreeCourseId] = String(body.target || '').split(':');
    const subject = String(body.subject || '').trim();
    const checked = validatePlacements([{ departmentId, degreeCourseId, studyYear: body.year, semester: body.semester, subjectTitle: subject || 'own', moduleCode: body.code }], null);
    if (checked.error) return checked;
    const row = checked.rows[0];
    const found = await pool.query('SELECT COUNT(DISTINCT link_url)::INT AS total FROM portal_resources WHERE active AND link_url = ANY($1::text[])', [links]);
    const added = await pool.query(`INSERT INTO portal_resource_placements (resource_id, department_id, degree_course_id, study_year, semester, subject_title, module_code)
        SELECT DISTINCT ON (link_url) id, $2::bigint, $3::bigint, $4::smallint, $5::smallint, LEFT(COALESCE(NULLIF($6::text, ''), subject_title), 200), $7::text
        FROM portal_resources WHERE active AND link_url = ANY($1::text[]) ORDER BY link_url, id
        ON CONFLICT DO NOTHING`, [links, row.department_id, row.degree_course_id, row.study_year, row.semester, subject, row.module_code]);
    return { added: added.rowCount, missing: links.length - Number(found.rows[0].total) };
}
