import { staffAccountForm, formProblems } from '../../../lib/staff-account-form.js';

// The developer chooses their own username and password; the verification token is asked again as a second proof.
// Before the first change this is the ONLY developer page that opens (developerAuth.require sends everything else here).
const cls = { card: 'dev-card', note: 'dev-login-note', alert: 'dev-alert is-error', field: 'dev-field', input: 'dev-input', button: 'dev-btn' };

export default async function (req, res) {
    const { portalStore: store, developerAuth, devUi, security } = req.app.locals;
    const username = await developerAuth.require(req, res, { capability: 'developer.account.manage', allowMustChange: true });
    if (!username) return;
    await store.initialize();
    const forced = await store.staffCredentials.mustChange('developer');
    const render = (status, messages = []) => res.status(status).send(devUi.layout({
        title: forced ? 'Choose your own sign-in details' : 'My sign-in details', subtitle: 'Developer account', active: 'account', username, pollCounts: !forced,
        body: (req.query?.reset === '1' ? '<p class="dev-alert" role="status">The admin details were reset to the server defaults. The admin must choose new ones at the next sign-in.</p>' : '')
            + staffAccountForm({ action: '/team/develop/account', username, forced, messages, withToken: true, cls }) + (forced ? '' : resetForm())
    }));

    // Only the developer can put the admin back to the .env defaults (never the other way round): password and token are asked again.
    async function resetAdmin() {
        const throttle = await security.checkThrottle(req, 'developer');
        if (throttle.blocked) return render(429, [`Too many attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`]);
        const ok = security.safeEqual(req.body?.verifyToken, process.env.DEV_VERIFY_TOKEN) && await store.staffCredentials.verifyCurrentPassword('developer', req.body?.currentPassword);
        if (!ok) {
            const failure = await security.recordFailure(req, 'developer', { username, detail: 'Wrong password or token when resetting the admin details.' });
            if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
            return render(401, ['The developer password or the verification token is not correct.']);
        }
        const adminName = await store.staffCredentials.currentUsername('admin');
        await store.staffCredentials.reset('admin');
        if (adminName) await store.deleteSessionsFor(adminName, 'admin');
        await store.recordSecurityEvent({ eventType: 'admin_credentials_reset', severity: 'warning', actor: username, deviceHash: security.identify(req).deviceHash, detail: 'Admin sign-in details were reset to the server defaults by the developer.' });
        await security.raiseAlert('developer', 'Admin sign-in details reset', `The admin details were reset to the server defaults by ${username}.`, `staff-credentials:reset:${Date.now()}`).catch(() => {});
        return res.redirect(303, '/team/develop/account?reset=1');
    }

    if (req.method === 'GET') return render(200);
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

    const throttle = await security.checkThrottle(req, 'developer');
    if (throttle.blocked) {
        res.setHeader('Retry-After', String(throttle.retryAfter));
        return render(429, [`Too many attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`]);
    }
    if (req.body?.action === 'reset-admin' && !forced) return resetAdmin();
    const early = formProblems(req.body);
    if (early.length) return render(400, early);
    if (!security.safeEqual(req.body?.verifyToken, process.env.DEV_VERIFY_TOKEN)) {
        const failure = await security.recordFailure(req, 'developer', { username, detail: 'Wrong verification token on the developer account page.' });
        if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
        return render(401, ['The verification token is not correct.']);
    }

    const otherUsername = await store.staffCredentials.currentUsername('admin');
    const result = await store.staffCredentials.change('developer', {
        currentPassword: req.body?.currentPassword, username: req.body?.username, password: req.body?.password, otherUsername
    });
    if (result.wrongPassword) {
        const failure = await security.recordFailure(req, 'developer', { username, detail: 'Wrong current password on the developer account page.' });
        if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
        return render(401, ['The current password is not correct.']);
    }
    if (!result.ok) return render(400, result.problems);

    await store.deleteSessionsFor(username, 'developer');
    await store.recordSecurityEvent({ eventType: 'developer_credentials_changed', severity: 'warning', actor: req.body.username, deviceHash: security.identify(req).deviceHash, detail: 'Developer sign-in details were changed.' });
    await security.raiseAlert('developer', 'Developer sign-in details changed', 'The developer username and password were changed from a signed-in session. If this was not you, reset them now.', `staff-credentials:developer:${Date.now()}`).catch(error => console.error('Credential change alert failed:', error.code || error.message));
    const secure = security.isSecureRequest(req) ? '; Secure' : '';
    security.appendCookie(res, `${developerAuth.SESSION_COOKIE}=; HttpOnly; Path=/team/develop; SameSite=Strict; Max-Age=0${secure}`);
    return res.redirect(303, '/team/develop/login');
}

function resetForm() {
    return `<section class="dev-card"><h2>Reset the admin's details</h2>
    <p class="dev-login-note">Puts the admin back to the default username and password from the server settings, signs the admin out everywhere and makes the admin choose new details. Asks for your password and token.</p>
    <form action="/team/develop/account" method="POST" autocomplete="off"><input type="hidden" name="action" value="reset-admin">
        <label class="dev-field" for="resetPassword">Your current password <input class="dev-input" id="resetPassword" name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label class="dev-field" for="resetToken">Verification token <input class="dev-input" id="resetToken" name="verifyToken" type="password" autocomplete="off" required></label>
        <button class="dev-btn" type="submit">Reset admin details</button></form></section>`;
}
