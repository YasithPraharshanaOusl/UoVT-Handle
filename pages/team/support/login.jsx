// /team/support/login — sign-in for support staff (admins can also use /team/admin/login and open Support).
import { Page, Notice, e } from '../../../component/team-ui.js';

const loginPage = (error = '', csrfToken = '', success = '', username = '') => Page({ title: 'Sign in', csrfToken, body: `<section class="admin-auth-card team-login"><h1>Support team sign-in</h1>
        <p>For support staff and admins.</p>${Notice(success, 'success')}${Notice(error, 'error')}
        <form method="POST" action="/team/support/login" class="admin-form" autocomplete="off">
            <label>Username<input name="username" required maxlength="60" value="${e(username)}" autocomplete="username"></label>
            <label>Password<div class="team-password-control"><input id="supportLoginPassword" name="password" type="password" required maxlength="200" autocomplete="current-password"><button class="team-password-toggle" type="button" data-password-toggle="supportLoginPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <button class="admin-button" type="submit">Sign in</button></form>
        <p class="team-hint">New here? <a href="/team/support/signup">Request a support account</a>. An admin must approve it first.</p>
        <p class="team-hint">Admins can also use the <a href="/team/admin/login">admin sign-in</a> and then open Support team.</p></section>` });

export default async function (req, res) {
    const { staff, security } = req.team;
    if (req.method === 'GET') {
        if (staff) return res.redirect(302, '/team/support');
        return res.send(loginPage('', req.team.csrfToken, String(req.query.ok || '').slice(0, 120)));
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');
    const username = String(req.body?.username ?? '').slice(0, 60);
    try {
        if (!await security.rateLimit(req, res, 'staff-login', 30, 600)) return;
        const throttle = await security.checkThrottle(req, 'staff');
        if (throttle.blocked) {
            res.setHeader('Retry-After', String(throttle.retryAfter));
            return res.status(429).send(loginPage(`Too many failed attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`, req.team.csrfToken, '', username));
        }
        const password = String(req.body?.password ?? '').slice(0, 200);
        const { row, valid } = await req.team.checkPassword(username, password);
        if (row && valid && row.approval === 'pending') {
            return res.status(403).send(loginPage('Your account is waiting for admin approval. You can sign in as soon as it is approved.', req.team.csrfToken, '', username));
        }
        const blocked = row && (row.removed_at || row.blocked_permanent || (row.blocked_until && Date.parse(row.blocked_until) > Date.now()));
        if (row && valid && blocked) {
            return res.status(403).send(loginPage('This support account is blocked or removed. Contact an admin to restore it.', req.team.csrfToken, '', username));
        }
        if (row && row.active && valid) {
            await security.recordSuccess(req, 'staff');
            await req.team.signIn(row);
            return res.redirect(303, row.must_change_password ? '/team/support/password' : '/team/support');
        }
        const failure = await security.recordFailure(req, 'staff', { username: username || null, detail: 'Support staff sign-in failed.' });
        if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
        return res.status(401).send(loginPage('Username or password is incorrect.', req.team.csrfToken, '', username));
    } catch (error) {
        console.error('Staff login error:', error);
        if (!res.headersSent) res.status(500).send(loginPage('Sign-in is unavailable. Please try again later.', req.team.csrfToken, '', username));
    }
}
