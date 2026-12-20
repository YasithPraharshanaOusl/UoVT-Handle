// /team/support/signup — anyone can ask for a support account; an admin must approve it before it works.
import { adminUsername } from '../../../lib/admin-auth.js';
import { Page, Notice, e, EMAIL_PATTERN } from '../../../component/team-ui.js';

const signupForm = (message = '', values = {}, csrfToken = '') => Page({ title: 'Request an account', csrfToken, body: `<section class="admin-auth-card team-login"><h1>Request a support account</h1>
        <p>Fill this in and an admin will review it. You can sign in once it is approved.</p>${Notice(message, 'error')}
        <form method="POST" action="/team/support/signup" class="admin-form" autocomplete="off">
            <label>Full name<input name="displayName" required maxlength="60" value="${e(values.displayName || '')}" autocomplete="name"></label>
            <label>Username (letters, numbers, . _ -)<input name="username" required pattern="[A-Za-z0-9._\\-]{3,40}" maxlength="40" value="${e(values.username || '')}" autocomplete="username"></label>
            <label>E-mail<input name="email" type="email" required maxlength="200" value="${e(values.email || '')}" autocomplete="email"></label>
            <label>Password (10+ characters)<div class="team-password-control"><input id="supportSignupPassword" name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="supportSignupPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <label>Repeat password<div class="team-password-control"><input id="supportSignupPassword2" name="password2" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="supportSignupPassword2" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <div class="team-hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
            <button class="admin-button" type="submit">Send request</button></form>
        <p class="team-hint">Already approved? <a href="/team/support/login">Sign in</a></p></section>` });

const done = () => Page({ title: 'Request sent', body: `<section class="admin-auth-card team-login"><h1>Request sent</h1>
                <p>Thank you. An admin will review your request. You can sign in after it is approved.</p><p><a href="/team/support/login">Back to sign-in</a></p></section>` });

export default async function (req, res) {
    const { staff, support, store, security } = req.team;
    if (req.method === 'GET') {
        if (staff) return res.redirect(302, '/team/support');
        return res.send(signupForm('', {}, req.team.csrfToken));
    }
    if (req.method !== 'POST') return res.status(405).send('Method not allowed.');
    try {
        if (!await security.rateLimit(req, res, 'staff-signup', 5, 3600)) return;
        const b = req.body || {};
        if (String(b.website ?? '').trim()) return res.send(done()); // hidden field: only bots fill it in
        const username = String(b.username ?? '').trim(), displayName = String(b.displayName ?? '').trim();
        const email = String(b.email ?? '').trim(), password = String(b.password ?? ''), password2 = String(b.password2 ?? '');
        const values = { username, displayName, email };
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || !displayName || displayName.length > 60) return res.status(400).send(signupForm('Check your name and username (3-40 letters, numbers, . _ -).', values, req.team.csrfToken));
        if (!EMAIL_PATTERN.test(email)) return res.status(400).send(signupForm('Enter a valid e-mail address.', values, req.team.csrfToken));
        if (password.length < 10 || password.length > 200) return res.status(400).send(signupForm('Use a password of at least 10 characters.', values, req.team.csrfToken));
        if (password !== password2) return res.status(400).send(signupForm('The two passwords do not match.', values, req.team.csrfToken));
        if (username.toLowerCase() === String((await adminUsername(req.app.locals.portalStore) || '')).toLowerCase()) return res.status(400).send(signupForm('That username is not available.', values, req.team.csrfToken));
        const [settings, counts] = await Promise.all([support.getSettings(), support.countStaff()]);
        // Active accounts plus waiting requests count toward the limit, so the queue cannot grow without bound.
        if (counts.active + counts.pending >= settings.staffLimit) return res.status(409).send(signupForm('The support team is full right now. Please ask an admin.', values, req.team.csrfToken));
        const created = await support.createStaff({ username, displayName: displayName.slice(0, 60), email, role: 'support', password, pending: true }, 'self sign-up');
        if (!created) return res.status(409).send(signupForm('That username is not available.', values, req.team.csrfToken));
        await store.recordSecurityEvent({ eventType: 'staff_signup_requested', actor: username, deviceHash: security.identify(req).deviceHash, detail: 'Support account requested; waiting for admin approval.' });
        await store.createNotification({ audience: 'admin', kind: 'support_signup', severity: 'info', title: 'New support account request', message: `${displayName} (${username}) asked for a support account. Review it under Support team > Staff.`, dedupeKey: `staff-signup-${username.toLowerCase()}` }).catch(() => {});
        return res.send(done());
    } catch (error) {
        console.error('Staff sign-up error:', error);
        if (!res.headersSent) res.status(500).send(signupForm('Sign-up is unavailable. Please try again later.', {}, req.team.csrfToken));
    }
}
