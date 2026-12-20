import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar } from '../../../lib/admin-layout.js';
import { CAPABILITIES, rolesFor } from '../../../lib/permissions.js';

const ROLE_LABELS = { admin: 'System Administrator', developer: 'Developer', support: 'Support staff', representative: 'Department representative', student: 'Student' };
const GROUPS = [
    { title: 'System & administration', test: name => name.startsWith('admin.') },
    { title: 'Support operations', test: name => name.startsWith('support.') },
    { title: 'Team collaboration', test: name => name.startsWith('team.') },
    { title: 'Developer tools', test: name => name.startsWith('developer.') },
    { title: 'Representative & student', test: name => name.startsWith('representative.') || name.startsWith('student.') }
];

export default async function managementPermissionsPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
    const roleOrder = ['admin', 'developer', 'support', 'representative', 'student'];
    const sections = GROUPS.map(group => {
        const rows = CAPABILITIES.filter(group.test);
        if (!rows.length) return '';
        return `<section class="mgmt-permission-section"><h2>${escapeHtml(group.title)}</h2><div class="mgmt-table-wrap"><table class="mgmt-permission-table"><thead><tr><th scope="col">Capability</th>${roleOrder.map(role => `<th scope="col">${escapeHtml(ROLE_LABELS[role])}</th>`).join('')}</tr></thead><tbody>${rows.map(capability => {
            const allowed = rolesFor(capability);
            return `<tr><th scope="row"><code>${escapeHtml(capability)}</code></th>${roleOrder.map(role => `<td>${allowed.includes(role) ? '<span class="mgmt-allow" aria-label="Allowed">Allowed</span>' : '<span class="mgmt-deny" aria-label="Not allowed">—</span>'}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table></div></section>`;
    }).join('');
    return res.send(`<!doctype html><html lang="en"><head>${adminHead('Roles & permissions')}<link href="/css/management.css" rel="stylesheet"></head><body>${adminTopbar('permissions')}
        <main id="admin-main" tabindex="-1" class="admin-container mgmt-page">
            <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">SYSTEM MANAGEMENT · ACCESS GOVERNANCE</p><h1>Roles &amp; permissions</h1><p>Current server-enforced capabilities for each existing account role.</p></div><a class="admin-secondary-button" href="/team/management">Back to management</a></header>
            <div class="mgmt-guidance"><span aria-hidden="true">i</span><p>This is a read-only view of the permissions currently defined in <code>lib/permissions.js</code>. It does not create new roles or grant access. Unknown capabilities remain denied.</p></div>
            <div class="mgmt-role-legend">${roleOrder.map(role => `<span><strong>${escapeHtml(ROLE_LABELS[role])}</strong><small>${escapeHtml(role)}</small></span>`).join('')}</div>
            ${sections}
        </main></body></html>`);
}
