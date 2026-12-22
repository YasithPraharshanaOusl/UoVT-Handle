import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorAccount(req, res) {
    const { user, accountError = '' } = req.translator;
    const body = `<section class="trn-page-intro"><div><p class="trn-eyebrow">ACCOUNT SECURITY</p><h2>My account</h2><p>Manage your own sign-in security. Language assignments and account status are controlled by Admin.</p></div></section>
        ${req.query?.changed ? '<p class="trn-notice is-success" role="status">Password changed. Please sign in again.</p>' : ''}
        ${accountError ? '<p class="trn-notice is-error" role="alert">' + e(accountError) + '</p>' : ''}
        <section class="trn-panel trn-account-panel"><div class="trn-panel-heading"><div><h2>Profile</h2><p>Your account details are managed by Admin.</p></div></div>
            <dl class="trn-profile"><div><dt>Display name</dt><dd>${e(user.name)}</dd></div><div><dt>Username</dt><dd>${e(user.username)}</dd></div><div><dt>Email</dt><dd>${e(user.email || 'Not provided')}</dd></div><div><dt>Assigned languages</dt><dd>${user.languages.map(item => e(item.name)).join(', ') || 'No language assignments'}</dd></div></dl>
        </section>
        <section class="trn-panel trn-account-panel"><div class="trn-panel-heading"><div><h2>Change password</h2><p>Use at least 12 characters with letters and numbers.</p></div></div>
            <form method="POST" action="/team/translator/account" class="trn-form"><label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label><label>New password<input name="newPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><label>Confirm new password<input name="confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><button class="trn-primary" type="submit">Update password →</button></form>
        </section>`;
    return res.send(translatorShell({ title: 'My account', user, active: 'account', body, csrfToken: req.translator.csrfToken }));
}
