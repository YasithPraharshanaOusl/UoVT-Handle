// "What's new" on the student dashboard: the newest links this student may see, added in the last 30 days.
// portal_resources.created_at already holds the date, so no new table is needed. The newest rows are read and their age is checked
// here, so the SQL stays the same for PostgreSQL and MySQL (no date arithmetic in SQL). A resource that is hidden, deleted, or not
// visible to this student (another department or course, a hidden category) is left out, by the same rule as the library.
import { visibleToStudentSql } from './resource-scope.js';

export const NEW_WINDOW_DAYS = 30;
export const NEW_LIMIT = 6;
const SCAN_ROWS = 40; // newest rows looked at; the age and the limit are applied to these
const DAY = 24 * 60 * 60 * 1000;

export function createStudentNewStore({ getPool }) {
    async function getStudentNewResources(departmentId, degreeCourseId = null, { days = NEW_WINDOW_DAYS, limit = NEW_LIMIT, now = Date.now() } = {}) {
        const wanted = Math.min(Math.max(Math.floor(Number(limit)) || NEW_LIMIT, 1), 20);
        const window = Math.min(Math.max(Math.floor(Number(days)) || NEW_WINDOW_DAYS, 1), 365) * DAY;
        const result = await getPool().query(
            `SELECT resource.id AS resource_id, resource.created_at, resource.category, resource.semester,
                    resource.subject_title, resource.link_type, resource.link_label, resource.link_url,
                    category.label AS category_label, category.icon AS category_icon, category.icon_type, category.icon_value
             FROM portal_resources AS resource
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             WHERE resource.active = TRUE AND ${visibleToStudentSql('resource', '$1', '$2')}
             ORDER BY resource.created_at DESC, resource.id DESC
             LIMIT ${SCAN_ROWS}`,
            [departmentId, degreeCourseId]
        );
        return result.rows.filter(row => {
            const added = new Date(row.created_at).getTime();
            // a date a day ahead of this server clock is a clock difference, not a link from the future
            return Number.isFinite(added) && added <= now + DAY && now - added < window;
        }).slice(0, wanted);
    }

    return { getStudentNewResources };
}
