import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

const card = ({ href, icon, title, description, meta, action = 'Open management' }) => `
    <a class="mgmt-module-card" href="${href}">
        <span class="mgmt-module-icon" aria-hidden="true">${icon}</span>
        <span class="mgmt-module-copy"><strong>${title}</strong><small>${description}</small></span>
        <span class="mgmt-module-meta">${meta}</span>
        <span class="mgmt-module-action">${action} <span aria-hidden="true">→</span></span>
    </a>`;

export default async function systemManagementPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
    try {
        await store.initialize();
        const support = req.app.locals.supportStore;
        const [staffCounts, requests, submissions, conversations] = await Promise.all([
            support ? support.countStaff().catch(() => ({ active: 0, pending: 0 })) : Promise.resolve({ active: 0, pending: 0 }),
            store.getAdminRepresentativeRequests().catch(() => []),
            store.listAdminRepresentativeSubmissions().catch(() => []),
            store.listAdminRepresentativeMessages().catch(() => [])
        ]);
        const pendingRepresentatives = requests.filter(item => item.status === 'pending').length;
        const approvedRepresentatives = requests.filter(item => item.status === 'approved').length;
        const unreadMessages = conversations.reduce((sum, item) => sum + Math.max(0, Number(item.unread_count) || 0), 0);
        const metrics = [
            ['Support staff', Number(staffCounts.active || 0).toLocaleString(), 'Active support accounts'],
            ['Pending staff', Number(staffCounts.pending || 0).toLocaleString(), 'Waiting for approval'],
            ['Representatives', approvedRepresentatives.toLocaleString(), 'Approved department representatives'],
            ['Pending requests', pendingRepresentatives.toLocaleString(), 'Representative access requests'],
            ['Items to review', submissions.length.toLocaleString(), 'Representative resource submissions'],
            ['Unread messages', unreadMessages.toLocaleString(), 'Representative conversations']
        ];
        const modules = [
            card({ href: '/team/management/staff', icon: '♙', title: 'Staff management', description: 'Manage support accounts, approvals, access status, password resets and account lifecycle.', meta: 'Support team' }),
            card({ href: '/team/management/representatives', icon: '♧', title: 'Representative team', description: 'Review representative access, manage account status, review submissions and conversations.', meta: 'Department teams' }),
            card({ href: '/team/management/permissions', icon: '⚿', title: 'Roles & permissions', description: 'Review the current role capability matrix and understand each access boundary.', meta: 'Access governance' })
        ];
        return res.send(`<!doctype html><html lang="en"><head>${adminHead('System management')}<link href="/css/management.css" rel="stylesheet"></head><body>${adminTopbar('management')}
        <main id="admin-main" tabindex="-1" class="admin-container mgmt-page">
            <header class="mgmt-hero">
                <div><p class="mgmt-eyebrow">SYSTEM ADMINISTRATION</p><h1>System management</h1><p>Manage the people and teams responsible for operating ULLMS from one central workspace.</p></div>
                <span class="mgmt-hero-mark" aria-hidden="true">⌘</span>
            </header>
            <section class="mgmt-section" aria-labelledby="mgmtOverviewHeading">
                <div class="mgmt-section-heading"><div><h2 id="mgmtOverviewHeading">Management overview</h2><p>Live totals from the staff and representative services.</p></div><span class="mgmt-updated">Current snapshot</span></div>
                <div class="mgmt-metrics">${metrics.map(([label, value, note]) => `<article class="mgmt-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></article>`).join('')}</div>
            </section>
            <section class="mgmt-section" aria-labelledby="mgmtTeamsHeading">
                <div class="mgmt-section-heading"><div><h2 id="mgmtTeamsHeading">Teams &amp; access</h2><p>Choose a team to manage its members and day-to-day access.</p></div></div>
                <div class="mgmt-module-grid">${modules.join('')}</div>
            </section>
            <section class="mgmt-guidance" aria-label="Management responsibility">
                <span aria-hidden="true">i</span><p><strong>Administrator control.</strong> Management actions remain protected by the existing server-side admin permission checks. Team members do not gain administrator access through their department or position.</p>
            </section>
        </main></body></html>`);
    } catch (error) {
        console.error('System management dashboard failed:', error);
        if (!res.headersSent) return res.status(503).send(adminErrorPage({ active: 'management', requestId: req.id, message: 'System management is temporarily unavailable.' }));
    }
}
