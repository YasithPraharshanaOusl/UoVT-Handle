// Reports (Resource links): the students' "this link does not work" reports as tickets. The admin sees where the link is set and decides:
// Fixed, Reviewing or Ignore. Each decision tells the students who reported it (the bell) and is written to the audit log.
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { pageHeader, sectionTabs, flash } from '../../../lib/admin-sections.js';
import { isDecision, tabOf } from '../../../lib/link-report-rules.js';
import { renderLinkReportTickets, DONE_MESSAGES, ERROR_MESSAGES } from '../../../lib/admin-link-reports-page.js';

const HERE = '/team/admin/link-reports';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
        await store.initialize();
        if (req.method === 'POST') {
            const actor = (await adminUsername(store)) || 'admin';
            const resourceId = /^\d{1,12}$/.test(String(req.body?.resourceId || '')) ? Number(req.body.resourceId) : 0;
            const decision = String(req.body?.decision || '');
            if (String(req.body?.action || '') !== 'decide-link-report' || !resourceId || !isDecision(decision)) return res.redirect(303, `${HERE}?error=bad`);
            const result = await store.decideLinkReports(resourceId, decision, actor);
            if (!result.ok || result.changed === 0) return res.redirect(303, `${HERE}?error=gone`);
            return res.redirect(303, `${HERE}?done=${decision}${decision === 'reviewing' ? '&tab=reviewing' : ''}`);
        }
        const tab = tabOf(typeof req.query.tab === 'string' ? req.query.tab : '');
        const [tickets, counts] = await Promise.all([store.listLinkReportTickets({ tab }), store.countLinkReportTickets()]);
        const done = Object.hasOwn(DONE_MESSAGES, String(req.query.done)) ? flash(DONE_MESSAGES[req.query.done]) : '';
        const failed = Object.hasOwn(ERROR_MESSAGES, String(req.query.error)) ? flash(ERROR_MESSAGES[req.query.error], 'error') : '';
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Link reports')}
</head>
<body>
    ${adminTopbar('links')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-link-reports">
        ${pageHeader({ title: 'Resource links', intro: 'Links that students say do not work. See where each one is set, then mark it Fixed, Reviewing or Ignore. The students are told.' })}
        ${sectionTabs('links', 'link-reports', { reports: counts.new + counts.reviewing })}
        ${done}${failed}
        ${renderLinkReportTickets({ tab, tickets, counts })}
    </main>
</body>
</html>`);
    } catch (error) {
        console.error('Link reports page failed:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'links', requestId: req.id, message: 'The link reports are unavailable. Please try again in a moment.' }));
        return undefined;
    }
}
