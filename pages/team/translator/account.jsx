import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default async function translatorAccount(req, res) {
    const { user, accountError = '', sessions = [] } = req.translator;
    const body = `<section class="trn-page-intro"><div><p class="trn-eyebrow">ACCOUNT SECURITY</p><h2>My account</h2><p>Manage your own sign-in security. Language assignments and account status are controlled by Reviewer.</p></div></section>
        ${req.query?.changed ? '<p class="trn-notice is-success" role="status">Password changed. Please sign in again.</p>' : ''}
        ${accountError ? '<p class="trn-notice is-error" role="alert">' + e(accountError) + '</p>' : ''}
        <section class="trn-panel trn-account-panel"><div class="trn-panel-heading"><div><h2>Profile</h2><p>Your account details are managed by Reviewer.</p></div></div>
            <dl class="trn-profile"><div><dt>Display name</dt><dd>${e(user.name)}</dd></div><div><dt>Username</dt><dd>${e(user.username)}</dd></div><div><dt>Email</dt><dd>${e(user.email || 'Not provided')}</dd></div><div><dt>Assigned languages</dt><dd>${user.languages.map(item => e(item.name)).join(', ') || 'No language assignments'}</dd></div></dl>
        </section>
        <section class="trn-panel trn-account-panel"><div class="trn-panel-heading"><div><h2>Change password</h2><p>Use at least 12 characters with letters and numbers.</p></div></div>
            <form method="POST" action="/team/translator/account" class="trn-form"><label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label><label>New password<input name="newPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><label>Confirm new password<input name="confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><button class="trn-primary" type="submit">Update password →</button></form>
        </section>
        ${user.mustChange ? '' : `<section class="trn-panel trn-account-panel"><h2>Active sessions</h2>
            ${req.query?.otherSessionsEnded ? '<p class="trn-notice is-success" role="status">Signed out on other devices.</p>' : ''}
            <ul>${sessions.map(session => `<li>${e(session.user_agent || 'Unknown browser')}${session.is_current ? ' (this device)' : ''} · ${e(new Date(session.created_at).toLocaleString('en-GB'))}</li>`).join('')}</ul>
            ${sessions.some(session => !session.is_current) ? '<form method="POST" action="/team/translator/account"><button class="trn-secondary" type="submit" name="action" value="sign-out-others">Sign out other devices</button></form>' : ''}
        </section>`}`;
    return res.send(translatorShell({ title: 'My account', user, active: 'account', body, csrfToken: req.translator.csrfToken }));
}
