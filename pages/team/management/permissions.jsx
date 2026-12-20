import { escapeHtml as e } from '../../../lib/html.js';
import { CAPABILITIES, rolesFor } from '../../../lib/permissions.js';
import { managementCan } from '../../../lib/management-auth.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';

const ROLE_LABELS = {
    admin: 'System Administrator', manager: 'System Manager', developer: 'Developer',
    support: 'Support staff', representative: 'Department representative', student: 'Student'
};
const ROLE_ORDER = ['manager','admin','developer','support','representative','student'];
const GROUPS = [
    {title:'Management operations',test:name=>name.startsWith('management.')},
    {title:'Support operations',test:name=>name.startsWith('support.')},
    {title:'System administration',test:name=>name.startsWith('admin.')},
    {title:'Team collaboration',test:name=>name.startsWith('team.')},
    {title:'Developer tools',test:name=>name.startsWith('developer.')},
    {title:'Representative & student',test:name=>name.startsWith('representative.')||name.startsWith('student.')}
];

export default async function managementPermissionsPage(req,res) {
    const manager=req.management.manager;
    if(!manager||!managementCan(manager,'management.permissions.view'))return res.redirect(302,'/team/management/login');
    const sections=GROUPS.map(group=>{
        const rows=CAPABILITIES.filter(group.test);
        if(!rows.length)return '';
        return `<section class="mgmt-permission-section"><h2>${e(group.title)}</h2><div class="mgmt-table-wrap"><table class="mgmt-permission-table"><thead><tr><th scope="col">Capability</th>${ROLE_ORDER.map(role=>`<th scope="col">${e(ROLE_LABELS[role])}</th>`).join('')}</tr></thead><tbody>${rows.map(capability=>{
            const allowed=rolesFor(capability);
            return `<tr><th scope="row"><code>${e(capability)}</code></th>${ROLE_ORDER.map(role=>`<td>${allowed.includes(role)?'<span class="mgmt-allow" aria-label="Allowed">Allowed</span>':'<span class="mgmt-deny" aria-label="Not allowed">—</span>'}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table></div></section>`;
    }).join('');
    const body=`<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">ACCESS GOVERNANCE</p><h1>Roles &amp; permissions</h1><p>Review the server-enforced capability boundaries for every workspace role.</p></div></header>
    <section class="mw-content-card"><div class="mgmt-guidance"><span aria-hidden="true">i</span><p>The Management role is limited to operational tasks in the Support and Representative workstreams. Administrator-only configuration, database and Developer functions are not granted to managers. This matrix is read-only; unknown capabilities are denied.</p></div>
    <div class="mgmt-role-legend">${ROLE_ORDER.map(role=>`<span><strong>${e(ROLE_LABELS[role])}</strong><small>${e(role)}</small></span>`).join('')}</div>${sections}</section>`;
    return res.send(`<!doctype html><html lang="en"><head>${managementHead('Roles & permissions')}</head><body>${managementTopbar('permissions',manager,req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
}
