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
    const { rows: found } = await pool.query('SELECT link_url, COUNT(*)::INT AS copies, MIN(id) AS id, MIN(subject_title) AS subject_title FROM portal_resources WHERE active AND link_url = ANY($1::text[]) GROUP BY link_url', [links]);
    // A link saved more than once may be different resources: never guess which one was meant.
    const unique = found.filter(item => Number(item.copies) === 1);
    const ids = unique.map(item => item.id);
    const ambiguous = found.filter(item => item.copies > 1).map(item => item.link_url);
    const foundUrls = new Set(found.map(item => item.link_url));
    const missingLinks = links.filter(url => !foundUrls.has(url));
    const { rows: mapped } = await pool.query(`SELECT resource_id FROM portal_resource_placements WHERE resource_id = ANY($1::bigint[])
        AND department_id = $2 AND COALESCE(degree_course_id, 0) = COALESCE($3::bigint, 0) AND study_year = $4 AND semester = $5`,
        [ids, row.department_id, row.degree_course_id, row.study_year, row.semester]);
    const mappedIds = new Set(mapped.map(item => String(item.resource_id)));
    const toAdd = unique.filter(item => !mappedIds.has(String(item.id)));
    const alreadyMapped = unique.filter(item => mappedIds.has(String(item.id)));
    const missing = missingLinks.length;
    if (preview) return { add: toAdd.length, skipped: alreadyMapped.length, ambiguous, missing, toAdd, alreadyMapped, missingLinks };
    const added = await pool.query(`INSERT INTO portal_resource_placements (resource_id, department_id, degree_course_id, study_year, semester, subject_title, module_code)
        SELECT id, $2::bigint, $3::bigint, $4::smallint, $5::smallint, LEFT(COALESCE(NULLIF($6::text, ''), subject_title), 200), $7::text
        FROM portal_resources WHERE active AND id = ANY($1::bigint[])
        ON CONFLICT DO NOTHING`, [ids, row.department_id, row.degree_course_id, row.study_year, row.semester, subject, row.module_code]);
    return { added: added.rowCount, skipped: ids.length - added.rowCount, ambiguous, missing, toAdd, alreadyMapped, missingLinks };
}
