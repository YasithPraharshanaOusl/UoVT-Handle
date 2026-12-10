// Broken-link report tickets in the database (N-05 / N-06): the admin's list of reports, the three decisions, and what each student
// is told in the bell. A report is made by lib/link-check-store.js; a link check that finds the link working closes it as fixed.
import { DECISIONS, TICKET_TABS, tabOf, studentReportNotice } from './link-report-rules.js';

const NOTICE_DAYS = 14;
const MAX_TICKETS = 200;

// Who can open the resources, as "Level · text" labels (the page turns them into the "where it is set" chips). One row per resource and place; the
// query below asks for the listed resources only. Written without a sub-query that refers to the outer row, which MariaDB does not allow inside a derived table.
const PLACEMENT_LABELS_SQL = `SELECT labels.resource_id, ARRAY_AGG(labels.label ORDER BY labels.label) AS placements FROM (
            SELECT access.resource_id, 'Department · ' || place_university.name || ' → ' || place_faculty.name || ' → ' || place_department.name AS label
            FROM portal_resource_departments AS access
            JOIN portal_departments AS place_department ON place_department.id = access.department_id
            JOIN portal_faculties AS place_faculty ON place_faculty.id = place_department.faculty_id
            JOIN portal_universities AS place_university ON place_university.id = place_faculty.university_id
            UNION ALL
            SELECT scope.resource_id, 'Degree course · ' || scope_department.name || ' → ' || scope_course.name
            FROM portal_resource_scopes AS scope
            JOIN portal_degree_courses AS scope_course ON scope_course.id = scope.degree_course_id
            JOIN portal_departments AS scope_department ON scope_department.id = scope_course.department_id
            UNION ALL
            SELECT scope.resource_id, 'Faculty · ' || scope_faculty.name
            FROM portal_resource_scopes AS scope
            JOIN portal_faculties AS scope_faculty ON scope_faculty.id = scope.faculty_id
            UNION ALL
            SELECT scope.resource_id, 'University · ' || scope_university.name
            FROM portal_resource_scopes AS scope
            JOIN portal_universities AS scope_university ON scope_university.id = scope.university_id
        ) AS labels
        WHERE labels.resource_id = ANY($1::BIGINT[])
        GROUP BY labels.resource_id`;

export function createLinkReportStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification }) {
    /** The tickets of one tab: one row per link and status, newest report first. */
    async function listLinkReportTickets({ tab = 'new' } = {}) {
        await ensurePlatformSchema();
        const states = TICKET_TABS[tabOf(tab)].states;
        const result = await getPool().query(
            `SELECT ticket.resource_id, ticket.status, ticket.report_count, ticket.first_at, ticket.last_at, ticket.decided_at, ticket.decided_by, ticket.reporters,
                    resource.subject_title, resource.link_label, resource.link_url, resource.link_type, resource.category, resource.semester, resource.batch,
                    resource.active, resource.link_status, resource.link_status_code, resource.link_checked_at, resource.visible_to_all_departments
             FROM (
                SELECT report.resource_id, report.status, COUNT(*)::INT AS report_count, MIN(report.created_at) AS first_at, MAX(report.created_at) AS last_at,
                       MAX(report.decided_at) AS decided_at, MAX(report.decided_by) AS decided_by,
                       JSONB_AGG(JSONB_BUILD_OBJECT('username', report.username, 'name', COALESCE(NULLIF(BTRIM(student.display_name), ''), '')) ORDER BY report.created_at) AS reporters
                FROM portal_link_reports AS report
                JOIN portal_users AS student ON student.username = report.username
                WHERE report.status = ANY($1::TEXT[])
                GROUP BY report.resource_id, report.status
             ) AS ticket
             JOIN portal_resources AS resource ON resource.id = ticket.resource_id
             ORDER BY COALESCE(ticket.decided_at, ticket.last_at) DESC, ticket.resource_id
             LIMIT ${MAX_TICKETS}`,
            [states]
        );
        if (!result.rows.length) return [];
        const labels = await getPool().query(PLACEMENT_LABELS_SQL, [result.rows.map(row => row.resource_id)]);
        const placements = new Map(labels.rows.map(row => [String(row.resource_id), row.placements || []]));
        return result.rows.map(row => ({ ...row, placements: placements.get(String(row.resource_id)) || [] }));
    }

    /** How many links wait in each tab, for the tab badges and the menu. */
    async function countLinkReportTickets() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT COUNT(DISTINCT resource_id) FILTER (WHERE status = 'open')::INT AS "new",
                    COUNT(DISTINCT resource_id) FILTER (WHERE status = 'reviewing')::INT AS reviewing,
                    COUNT(DISTINCT resource_id) FILTER (WHERE status IN ('fixed', 'ignored'))::INT AS closed
             FROM portal_link_reports`
        );
        const row = result.rows[0] || {};
        return { new: Number(row.new) || 0, reviewing: Number(row.reviewing) || 0, closed: Number(row.closed) || 0 };
    }

    /**
     * The admin decides on the open (and, for Fixed / Ignore, the reviewing) reports of one link. Every reporter is told once.
     * Returns { ok, changed } (changed = reports updated; 0 when there was nothing to decide).
     */
    async function decideLinkReports(resourceId, decision, actor = 'admin') {
        const rule = DECISIONS[decision];
        if (!rule || !Number.isInteger(resourceId) || resourceId < 1) return { ok: false, changed: 0 };
        await ensurePlatformSchema();
        const from = decision === 'reviewing' ? ['open'] : ['open', 'reviewing'];
        const result = await getPool().query(
            `UPDATE portal_link_reports SET status = $2, decided_at = NOW(), decided_by = $3, seen_at = NULL
             WHERE resource_id = $1 AND status = ANY($4::TEXT[])
             RETURNING username`,
            [resourceId, rule.status, String(actor).slice(0, 80), from]
        );
        const changed = result.rowCount || 0;
        if (changed > 0 && typeof recordSecurityEvent === 'function') {
            await recordSecurityEvent({ eventType: 'link_report_' + rule.status, actor, detail: `Resource ${resourceId}: ${changed} report${changed === 1 ? '' : 's'} marked ${rule.label}` }).catch(() => {});
        }
        return { ok: true, changed };
    }

    /** The bell lines of one student: decisions on the links they reported (the last two weeks, newest first). `unread` = not seen yet. */
    async function getStudentLinkReportNotices(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT report.resource_id, report.status, report.decided_at, report.seen_at, resource.subject_title, resource.link_label
             FROM portal_link_reports AS report
             JOIN portal_resources AS resource ON resource.id = report.resource_id
             WHERE report.username = $1 AND report.status IN ('reviewing', 'fixed', 'ignored') AND report.decided_at > NOW() - INTERVAL '${NOTICE_DAYS} days'
             ORDER BY report.decided_at DESC
             LIMIT 5`,
            [username]
        );
        return result.rows.map(row => ({ resourceId: Number(row.resource_id), decidedAt: row.decided_at, unread: !row.seen_at, ...studentReportNotice(row.status, row) }));
    }

    /** "Mark all read" in the bell also settles the report notices. */
    async function markLinkReportNoticesRead(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_link_reports SET seen_at = NOW() WHERE username = $1 AND status <> 'open' AND seen_at IS NULL`,
            [username]
        );
        return result.rowCount || 0;
    }

    return { listLinkReportTickets, countLinkReportTickets, decideLinkReports, getStudentLinkReportNotices, markLinkReportNoticesRead };
}
