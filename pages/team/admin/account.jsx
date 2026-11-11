import { adminHead, adminTopbar } from '../../../lib/admin-layout.js';
import { isAdminAuthenticated, adminMustChange, adminUsername } from '../../../lib/admin-auth.js';
import { can } from '../../../lib/permissions.js';
import { staffAccountForm, formProblems } from '../../../lib/staff-account-form.js';

// The admin chooses their own username and password. Before the first change this is the ONLY admin page that opens.
const cls = { card: 'admin-management-card', note: 'admin-page-intro', alert: 'admin-alert error', field: 'admin-form-group', input: '', button: 'admin-button', split: true };

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    const { security } = req.app.locals;
    res.setHeader('Cache-Control', 'no-store');
    if (!await isAdminAuthenticated(req, store) || !can('admin', 'admin.account.manage')) return res.redirect(302, '/team/admin/login');
    await store.initialize();
    const forced = await adminMustChange(store);
    const current = await adminUsername(store);
    const render = (status, messages = []) => res.status(status).send(`<!doctype html><html lang="en"><head>${adminHead('Account')}</head><body>${forced ? '' : adminTopbar('account')}
    <main id="admin-main" tabindex="-1" class="admin-container"><h1>${forced ? 'Choose your own sign-in details' : 'My sign-in details'}</h1>
    ${staffAccountForm({ action: '/team/admin/account', username: current, forced, messages, cls })}</main></body></html>`);

    if (req.method === 'GET') return render(200);
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const throttle = await security.checkThrottle(req, 'admin');
    if (throttle.blocked) {
        res.setHeader('Retry-After', String(throttle.retryAfter));
        return render(429, [`Too many attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`]);
    }
    const early = formProblems(req.body);
    if (early.length) return render(400, early);

    const otherUsername = await store.staffCredentials.currentUsername('developer');
    const result = await store.staffCredentials.change('admin', {
        currentPassword: req.body?.currentPassword, username: req.body?.username, password: req.body?.password, otherUsername
    });
    if (result.wrongPassword) {
        const failure = await security.recordFailure(req, 'admin', { username: current, detail: 'Wrong current password on the admin account page.' });
        if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
        return render(401, ['The current password is not correct.']);
    }
    if (!result.ok) return render(400, result.problems);

    await store.deleteSessionsFor(current, 'admin');   // every admin session ends, including this one
    await store.recordSecurityEvent({ eventType: 'admin_credentials_changed', severity: 'warning', actor: req.body.username, deviceHash: security.identify(req).deviceHash, detail: 'Admin sign-in details were changed.' });
    await security.raiseAlert('developer', 'Admin sign-in details changed', 'The admin username and password were changed from a signed-in session. If this was not you, reset them now.', `staff-credentials:admin:${Date.now()}`).catch(error => console.error('Credential change alert failed:', error.code || error.message));
    res.setHeader('Set-Cookie', `adminSessionToken=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${security.isSecureRequest(req) ? '; Secure' : ''}`);
    return res.redirect(303, '/team/admin/login?changed=1');
}
