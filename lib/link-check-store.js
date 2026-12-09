// Link health in the database: the last check of each resource link, and the "this link does not work" reports from students.
// A report is a ticket (open / reviewing / fixed / ignored, see lib/link-report-rules.js); the admin's decisions live in lib/link-report-store.js.
export function createLinkCheckStore({ getPool, ensurePlatformSchema, createNotification }) {
    /** Every resource with its address, for a check run. */
    async function listLinksToCheck() {
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT id, link_url FROM portal_resources ORDER BY id');
        return result.rows;
    }

    async function saveLinkStatus(id, status, code) {
        await ensurePlatformSchema();
        if (!['ok', 'broken', 'unsure'].includes(status)) return false;
        const result = await getPool().query(
            `UPDATE portal_resources SET link_status = $2, link_status_code = $3, link_checked_at = NOW() WHERE id = $1`,
            [id, status, Number.isInteger(code) ? code : null]
        );
        // A link that works again closes the students' open reports as fixed (they are told once, like an admin's "Fixed").
        if (status === 'ok') {
            await getPool().query(
                `UPDATE portal_link_reports SET status = 'fixed', decided_at = NOW(), decided_by = 'link check', seen_at = NULL
                 WHERE resource_id = $1 AND status IN ('open', 'reviewing')`,
                [id]
            );
        }
        return result.rowCount === 1;
    }

    /** Counts for the page: links checked, broken, and reported by students. */
    async function getLinkHealth() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT COUNT(*) FILTER (WHERE link_status IS NOT NULL)::INT AS checked,
                    COUNT(*) FILTER (WHERE link_status = 'broken')::INT AS broken,
                    COUNT(*) FILTER (WHERE link_status = 'unsure')::INT AS unsure,
                    (SELECT COUNT(DISTINCT resource_id)::INT FROM portal_link_reports WHERE status IN ('open', 'reviewing')) AS reported,
                    MAX(link_checked_at) AS last_checked
             FROM portal_resources`
        );
        return result.rows[0] || { checked: 0, broken: 0, unsure: 0, reported: 0, last_checked: null };
    }

    /** A student says a link does not work. One open report per student and link (a closed one can be reported again). Returns { ok } or { ok: false, reason }. */
    async function reportBrokenLink(resourceId, username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `/*mysql:link-report*/ INSERT INTO portal_link_reports (resource_id, username)
             SELECT resource.id, $2 FROM portal_resources AS resource WHERE resource.id = $1 AND resource.active = TRUE
             ON CONFLICT (resource_id, username) DO UPDATE
                SET status = 'open', created_at = NOW(), decided_at = NULL, decided_by = NULL, seen_at = NULL
                WHERE portal_link_reports.status IN ('fixed', 'ignored')
             RETURNING resource_id`,
            [resourceId, username]
        );
        if (result.rowCount === 1) {
            if (createNotification) {
                const title = await getPool().query('SELECT subject_title, link_label FROM portal_resources WHERE id = $1', [resourceId]);
                const row = title.rows[0] || {};
                await createNotification({
                    audience: 'admin', kind: 'link-report', severity: 'warning',
                    title: 'A student reported a broken link',
                    message: `"${row.subject_title || 'A resource'}" (${row.link_label || 'link'}) was reported as not working. Open Resource links > Reports.`,
                    dedupeKey: `link-report:${resourceId}`
                }).catch(() => {});
            }
            return { ok: true };
        }
        const known = await getPool().query(`SELECT EXISTS (SELECT 1 FROM portal_link_reports WHERE resource_id = $1 AND username = $2 AND status IN ('open', 'reviewing')) AS done`, [resourceId, username]);
        return { ok: false, reason: known.rows[0]?.done ? 'already' : 'missing' };
    }

    return { listLinksToCheck, saveLinkStatus, getLinkHealth, reportBrokenLink };
}
