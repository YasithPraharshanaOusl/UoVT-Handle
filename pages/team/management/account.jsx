import { escapeHtml as e } from '../../../lib/html.js';
import { managementHead, managementTopbar, managementEnd, managementPage, managementIcon } from '../../../lib/management-layout.js';
import { managementCan } from '../../../lib/management-auth.js';

export default async function (req, res) {
    const manager = req.management.manager;
    if (!managementCan(manager, 'management.account.view')) return res.redirect(302, '/team/management/login');
    const body = `<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">PERSONAL SETTINGS</p><h1>My account</h1><p>Review your Management Workspace identity and security settings.</p></div></header>
    <section class="mw-account-grid"><article class="mw-content-card"><span class="mw-account-icon" aria-hidden="true">${managementIcon('account', 22)}</span><p class="mgmt-eyebrow">SIGNED-IN IDENTITY</p><h2>${e(manager.name || manager.username)}</h2><dl><div><dt>Username</dt><dd>${e(manager.username)}</dd></div><div><dt>Access role</dt><dd>${manager.isAdmin ? 'System Administrator' : 'System Manager'}</dd></div><div><dt>Workspace</dt><dd>Management Workspace</dd></div></dl></article>
    <article class="mw-content-card"><span class="mw-account-icon" aria-hidden="true">${managementIcon('permissions', 22)}</span><p class="mgmt-eyebrow">SECURITY</p><h2>Password & sign-in</h2><p>Keep your sign-in credentials private. A password change revokes existing manager sessions.</p><a class="admin-button" href="${manager.isAdmin ? '/team/admin/account' : '/team/management/password'}">Change password</a></article></section>`;
    res.send(`<!doctype html><html lang="en"><head>${managementHead('My account')}</head><body>${managementTopbar('account', manager, req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
}
