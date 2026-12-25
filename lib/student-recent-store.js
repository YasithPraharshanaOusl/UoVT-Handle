// "Continue where you left off" (S-10): the last resources a student opened, newest first, one line per resource.
// portal_resource_clicks already holds one row per open with the student's username and the time, so no new table is needed;
// the (username, clicked_at) index added in platform-schema-v35 keeps the read cheap. A resource that was hidden, deleted, or is no
// longer visible to this student (another department or course, a hidden category) is left out, by the same rule as the library.
// The newest rows are read and the repeats are dropped here, so the SQL stays the same for PostgreSQL and MySQL.
import { visibleToStudentSql } from './resource-scope.js';

export const RECENT_LIMIT = 3;
const SCAN_ROWS = 60; // newest opens looked at; enough for three different resources even if one was opened many times

export function createStudentRecentStore({ getPool }) {
    async function getStudentRecentResources(username, departmentId, degreeCourseId = null, limit = RECENT_LIMIT) {
        const wanted = Math.min(Math.max(Math.floor(Number(limit)) || RECENT_LIMIT, 1), 10);
        const result = await getPool().query(
            `SELECT click.resource_id, click.clicked_at, resource.category, resource.semester,
                    resource.subject_title, resource.link_type, resource.link_label, resource.link_url,
                    category.label AS category_label, category.icon AS category_icon, category.icon_type, category.icon_value
             FROM portal_resource_clicks AS click
             JOIN portal_resources AS resource ON resource.id = click.resource_id AND resource.active = TRUE
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             WHERE click.username = $1
               AND ${visibleToStudentSql('resource', '$2', '$3')}
             ORDER BY click.clicked_at DESC, click.id DESC
             LIMIT ${SCAN_ROWS}`,
            [username, departmentId, degreeCourseId]
        );
        const seen = new Set();
        const recent = [];
        for (const row of result.rows) {
            const id = String(row.resource_id);
            if (seen.has(id)) continue;
            seen.add(id);
            recent.push(row);
            if (recent.length >= wanted) break;
        }
        return recent;
    }

    return { getStudentRecentResources };
}
