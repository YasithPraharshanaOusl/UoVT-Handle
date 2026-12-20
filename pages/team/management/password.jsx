import { escapeHtml as e } from '../../../lib/html.js';
import { verifyPassword } from '../../../lib/password-hash.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';
import { managementCan } from '../../../lib/management-auth.js';

export default async function (req, res) {
    const { manager, support } = req.management;
    if (!managementCan(manager, 'management.account.manage')) return res.redirect(302, '/team/management/login');
    if (!manager?.id) return res.redirect(303, '/team/admin/account');
    let notice = '';
    let isError = false;
    if (req.method === 'POST') {
        const current = String(req.body?.currentPassword || '');
        const password = String(req.body?.password || '');
        const repeat = String(req.body?.password2 || '');
        if (password.length < 12 || password.length > 200) { notice = 'Use a password with at least 12 characters.'; isError = true; }
        else if (password !== repeat) { notice = 'The new passwords do not match.'; isError = true; }
        else {
            const row = await support.findStaff(manager.username);
            if (!manager.mustChange && (!current || !row || !await verifyPassword(current, row.password_salt, row.password_hash))) { notice = 'Your current password is not correct.'; isError = true; }
            else if (current && current === password) { notice = 'Choose a different password.'; isError = true; }
            else {
                await support.setStaffPassword(manager.id, password, false);
                await req.management.signOut();
                return res.redirect(303, '/team/management/login?ok=' + encodeURIComponent('Password updated. Sign in again.'));
            }
        }
    }
    const body = `<section class="mw-content-card mw-password-card"><p class="mgmt-eyebrow">ACCOUNT SECURITY</p><h1>Change password</h1><p>Use a unique password of at least 12 characters. Changing it signs out your current session.</p>${notice ? `<p class="mw-inline-notice ${isError?'is-error':'is-success'}" role="alert">${e(notice)}</p>` : ''}<form method="POST" action="/team/management/password" class="mw-form">
    ${manager.mustChange ? '<p class="mw-required-note">Your account has a temporary password. Set a new password before continuing.</p>' : '<label>Current password<input type="password" name="currentPassword" required maxlength="200" autocomplete="current-password"></label>'}
    <label>New password<input type="password" name="password" required minlength="12" maxlength="200" autocomplete="new-password"></label><label>Repeat new password<input type="password" name="password2" required minlength="12" maxlength="200" autocomplete="new-password"></label><button class="admin-button" type="submit">Update password</button></form></section>`;
    res.send(`<!doctype html><html lang="en"><head>${managementHead('Change password')}</head><body>${managementTopbar('account', manager, req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
}
