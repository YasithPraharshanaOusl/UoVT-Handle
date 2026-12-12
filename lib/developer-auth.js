import { createHash, randomBytes, randomInt } from 'node:crypto';
import { getUiConfig, pageTitle } from './ui-config.js';
import { currentRequestId } from './request-context.js';
import { can } from './permissions.js';

const SESSION_TTL_SECONDS = 7200;      // developer sessions last 2 hours
const CHALLENGE_TTL_SECONDS = 600;     // the second sign-in step must be finished within 10 minutes
const SESSION_COOKIE = 'devSessionToken';
const ENDS_COOKIE = 'devSessionEnds';   // DEV-12: the end time of the session (milliseconds), readable by the page script so it can warn before the end. Not a secret.
const CHALLENGE_COOKIE = 'devChallenge';

// Developer sign-in is deliberately separate from the admin panel:
//   step 1: DEV_USERNAME + DEV_PASSWORD
//   step 2: DEV_VERIFY_TOKEN, plus a one-time code e-mailed to DEV_EMAIL when DEV_EMAIL is set.
// Everything fails closed: if any required variable is missing or weak the developer console stays locked.
export function createDeveloperAuth({ store, security, mailService }) {
    const ui = getUiConfig();
    function configurationProblems() {
        const problems = [];
        const { DEV_USERNAME, DEV_PASSWORD, DEV_VERIFY_TOKEN, ADMIN_USERNAME, ADMIN_PASSWORD, DEV_EMAIL } = process.env;
        if (!DEV_USERNAME) problems.push('DEV_USERNAME is not set.');
        if (!DEV_PASSWORD) problems.push('DEV_PASSWORD is not set.');
        else if (DEV_PASSWORD.length < 12) problems.push('DEV_PASSWORD must be at least 12 characters.');
        if (!DEV_VERIFY_TOKEN) problems.push('DEV_VERIFY_TOKEN is not set.');
        else if (DEV_VERIFY_TOKEN.length < 16) problems.push('DEV_VERIFY_TOKEN must be at least 16 characters.');
        if (DEV_USERNAME && DEV_USERNAME === ADMIN_USERNAME) problems.push('DEV_USERNAME must differ from ADMIN_USERNAME.');
        if (DEV_PASSWORD && DEV_PASSWORD === ADMIN_PASSWORD) problems.push('DEV_PASSWORD must differ from ADMIN_PASSWORD.');
        if (DEV_VERIFY_TOKEN && DEV_VERIFY_TOKEN === DEV_PASSWORD) problems.push('DEV_VERIFY_TOKEN must differ from DEV_PASSWORD.');
        if (DEV_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(DEV_EMAIL)) problems.push('DEV_EMAIL is not a valid e-mail address.');
        return problems;
    }

    function cookieFor(req, name, value, maxAge) {
        return `${name}=${value}; HttpOnly; Path=/team/develop; SameSite=Strict; Max-Age=${maxAge}${security.isSecureRequest(req) ? '; Secure' : ''}`;
    }

    // The developer's username is the database row when there is one; the .env DEV_USERNAME is only the default (lib/staff-credentials.js).
    async function developerName() {
        return store.staffCredentials ? await store.staffCredentials.currentUsername('developer') : process.env.DEV_USERNAME;
    }

    async function getSessionUsername(req) {
        const token = security.parseCookies(req)[SESSION_COOKIE];
        if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token) || !process.env.DEV_USERNAME) return null;
        const username = await store.getSession(token, 'developer');
        return username && username === await developerName() ? username : null;
    }

    // Used by every developer page and API. Returns the developer's username, or answers the request and returns null.
    // `capability` is asked from the permission table (lib/permissions.js); an unknown name is refused (403), never allowed.
    async function require(req, res, { api = false, capability = 'developer.console.use', allowMustChange = false } = {}) {
        res.setHeader('Cache-Control', 'no-store');
        let username = null;
        try {
            username = configurationProblems().length ? null : await getSessionUsername(req);
        } catch (error) {
            console.error('Developer session verification failed:', error.code || error.message);
            if (api) {
                res.status(503).json({ error: 'Developer authentication is temporarily unavailable. Retry shortly.' });
            } else if (req.method === 'GET') {
                res.status(503).send(serviceUnavailablePage());
            } else {
                res.status(503).send(serviceUnavailablePage());
            }
            return null;
        }
        if (username) {
            // Still on the default sign-in: nothing but the account page (allowMustChange) opens until new details are chosen.
            if (!allowMustChange && store.staffCredentials && await store.staffCredentials.mustChange('developer')) {
                if (api) res.status(403).json({ error: 'Choose your own developer username and password first.' });
                else if (req.method === 'GET') res.redirect(302, '/team/develop/account');
                else res.status(403).send('Choose your own developer username and password first.');
                return null;
            }
            if (can('developer', capability)) return username;
            if (api) res.status(403).json({ error: 'This developer account may not do that.' });
            else res.status(403).send('Not allowed.');
            return null;
        }
        if (api) {
            res.status(401).json({ error: 'Developer authentication is required.' });
        } else if (req.method === 'GET') {
            res.redirect(302, '/team/develop/login');
        } else {
            res.status(401).send('Developer authentication is required.');
        }
        return null;
    }

    function challengeHashFor(id) {
        return createHash('sha256').update('dev-challenge:' + id).digest('hex');
    }

    function codeHashFor(id, code) {
        return createHash('sha256').update(`dev-code:${id}:${code}`).digest('hex');
    }

    // Mail is OPTIONAL. The e-mailed code is only used when DEV_EMAIL is set AND SMTP works.
    // If SMTP is missing or sending fails, the challenge is created in "token only" mode (marked in the database),
    // so the developer can still sign in with username + password + DEV_VERIFY_TOKEN.
    function emailCodeEnabled() {
        return Boolean(process.env.DEV_EMAIL) && Boolean(mailService?.isConfigured?.());
    }
    const TOKEN_ONLY_CODE = 'token-only-fallback';

    // Handles /team/develop/login and /team/develop/logout.
    async function handle(req, res) {
        res.setHeader('Cache-Control', 'no-store');
        const action = req.params?.action || 'index';
        // The sign-in form is plain HTML and must still appear when the database cannot be reached.
        // Every database call below is therefore allowed to fail; only a real sign-in attempt needs it.
        let degraded = false;
        let username = null;
        try {
            username = await getSessionUsername(req);
        } catch (error) {
            degraded = true;
            console.error('Developer session check failed (database unreachable?):', error.code || error.message);
        }

        if (action === 'logout') {
            if (req.method !== 'POST') return res.redirect(302, username ? '/team/develop/dashboard' : '/team/develop/login');
            const token = security.parseCookies(req)[SESSION_COOKIE];
            try {
                if (token) await store.deleteSession(token, 'developer');
                await store.recordSecurityEvent({ eventType: 'developer_logout', actor: username });
            } catch (error) {
                console.error('Developer logout could not reach the database:', error.code || error.message);
            }
            security.appendCookie(res, cookieFor(req, SESSION_COOKIE, '', 0));
            security.appendCookie(res, cookieFor(req, ENDS_COOKIE, '', 0).replace('HttpOnly; ', ''));
            return res.redirect(303, '/team/develop/login');
        }
        if (action === 'index') return res.redirect(302, username ? '/team/develop/dashboard' : '/team/develop/login');
        if (action !== 'login') return res.status(404).send('Developer page not found.');
        if (username) return res.redirect(302, '/team/develop/dashboard');

        const problems = configurationProblems();
        if (problems.length) {
            console.error('Developer console is locked until the configuration is fixed:\n - ' + problems.join('\n - '));
            return renderPage(res, 503, 'Developer access is not configured', 'unconfigured');
        }
        if (!['GET', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');

        let throttle = { blocked: false };
        try {
            throttle = await security.checkThrottle(req, 'developer');
        } catch (error) {
            console.error('Developer sign-in throttle check failed (database unreachable?):', error.code || error.message);
            // Never accept a sign-in attempt that could not be counted. Showing the empty form is harmless.
            if (req.method !== 'GET') return res.status(503).send(serviceUnavailablePage());
            degraded = true;
        }
        if (throttle.blocked) {
            res.setHeader('Retry-After', String(throttle.retryAfter));
            return renderPage(res, 429, `Too many attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`, 'credentials');
        }

        const challengeId = security.parseCookies(req)[CHALLENGE_COOKIE] || '';
        let hasChallenge = false;
        try {
            hasChallenge = /^[A-Za-z0-9_-]{43}$/.test(challengeId)
                && await store.isDeveloperLoginChallengeOpen(challengeHashFor(challengeId));
        } catch (error) {
            degraded = true;
            console.error('Developer sign-in challenge check failed (database unreachable?):', error.code || error.message);
            if (req.method !== 'GET') return res.status(503).send(serviceUnavailablePage());
        }

        if (req.method === 'GET') {
            return renderPage(res, degraded ? 503 : 200, degraded ? 'The sign-in service cannot reach its database right now. Try again in a minute.' : '', hasChallenge ? 'verify' : 'credentials', { degraded });
        }

        // ---- Step 2: verification token (+ e-mailed code) ----
        if (req.body?.step === 'verify') {
            if (!hasChallenge) {
                security.appendCookie(res, cookieFor(req, CHALLENGE_COOKIE, '', 0));
                return renderPage(res, 200, 'That sign-in attempt expired. Start again.', 'credentials');
            }
            const challengeHash = challengeHashFor(challengeId);
            const tokenOk = security.safeEqual(req.body?.verifyToken, process.env.DEV_VERIFY_TOKEN);
            const codeRequired = Boolean(process.env.DEV_EMAIL);
            let verified = false;
            if (!tokenOk) {
                await store.failDeveloperLoginChallenge(challengeHash);
            } else if (codeRequired) {
                const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\s/g, '') : '';
                if (/^\d{6}$/.test(code)) {
                    verified = await store.verifyDeveloperLoginChallenge(challengeHash, codeHashFor(challengeId, code));
                } else if (code === '') {
                    // Only succeeds for a challenge that was created in token-only mode (mail unavailable).
                    verified = await store.verifyDeveloperLoginChallenge(challengeHash, codeHashFor(challengeId, TOKEN_ONLY_CODE));
                }
            } else {
                verified = await store.consumeDeveloperLoginChallenge(challengeHash);
            }
            if (!verified) {
                const failure = await security.recordFailure(req, 'developer', {
                    username: process.env.DEV_USERNAME, detail: 'Developer verification step failed.'
                });
                const stillOpen = await store.isDeveloperLoginChallengeOpen(challengeHash);
                if (!stillOpen) security.appendCookie(res, cookieFor(req, CHALLENGE_COOKIE, '', 0));
                if (failure.deviceBlocked) {
                    return res.status(403).send('This device has been blocked after repeated failed attempts.');
                }
                return renderPage(res, 401, 'The verification details are incorrect or have expired.', stillOpen ? 'verify' : 'credentials');
            }
            const developer = await developerName();
            await store.deleteSessionsFor(developer, 'developer'); // one developer session at a time
            const token = randomBytes(32).toString('base64url');
            await store.createSession(token, developer, 'developer', SESSION_TTL_SECONDS);
            security.appendCookie(res, cookieFor(req, SESSION_COOKIE, token, SESSION_TTL_SECONDS));
            security.appendCookie(res, cookieFor(req, ENDS_COOKIE, String(Date.now() + SESSION_TTL_SECONDS * 1000), SESSION_TTL_SECONDS).replace('HttpOnly; ', ''));
            security.appendCookie(res, cookieFor(req, CHALLENGE_COOKIE, '', 0));
            await security.recordSuccess(req, 'developer');
            await store.recordSecurityEvent({
                eventType: 'developer_login', actor: developer,
                deviceHash: security.identify(req).deviceHash, detail: 'Developer signed in.'
            });
            return res.redirect(303, '/team/develop/dashboard');
        }

        // ---- Step 1: username + password ----
        // The database row decides; the .env default only works while there is no row (lib/staff-credentials.js).
        const signIn = store.staffCredentials
            ? await store.staffCredentials.authenticate('developer', req.body?.username, req.body?.password)
            : { ok: Boolean(security.safeEqual(req.body?.username, process.env.DEV_USERNAME) & security.safeEqual(req.body?.password, process.env.DEV_PASSWORD)) };
        if (!signIn.ok) {
            const failure = await security.recordFailure(req, 'developer', {
                username: typeof req.body?.username === 'string' ? req.body.username.slice(0, 40) : null,
                detail: 'Developer username or password was incorrect.'
            });
            if (failure.deviceBlocked) {
                return res.status(403).send('This device has been blocked after repeated failed attempts.');
            }
            return renderPage(res, 401, 'Developer credentials are incorrect.', 'credentials');
        }

        const id = randomBytes(32).toString('base64url');
        const code = String(randomInt(0, 1000000)).padStart(6, '0');
        let notice = '';
        if (emailCodeEnabled()) {
            await store.createDeveloperLoginChallenge(challengeHashFor(id), codeHashFor(id, code), CHALLENGE_TTL_SECONDS);
            try {
                await mailService.sendDeveloperLoginCode(process.env.DEV_EMAIL, code);
            } catch (error) {
                console.error('Developer sign-in code could not be e-mailed (falling back to token only):', error.code || 'SMTP_ERROR');
                await store.deleteDeveloperLoginChallenge(challengeHashFor(id));
                await store.createDeveloperLoginChallenge(challengeHashFor(id), codeHashFor(id, TOKEN_ONLY_CODE), CHALLENGE_TTL_SECONDS);
                notice = 'The e-mail code could not be sent. Leave the code box empty and use your verification token.';
            }
        } else if (process.env.DEV_EMAIL) {
            // DEV_EMAIL is set but SMTP keys are missing: token-only mode.
            await store.createDeveloperLoginChallenge(challengeHashFor(id), codeHashFor(id, TOKEN_ONLY_CODE), CHALLENGE_TTL_SECONDS);
            notice = 'E-mail is not configured. Leave the code box empty and use your verification token.';
        } else {
            await store.createDeveloperLoginChallenge(challengeHashFor(id), codeHashFor(id, code), CHALLENGE_TTL_SECONDS);
        }
        security.appendCookie(res, cookieFor(req, CHALLENGE_COOKIE, id, CHALLENGE_TTL_SECONDS));
        return renderPage(res, 200, notice, 'verify');
    }

    function serviceUnavailablePage(requestId = currentRequestId()) {
        return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(pageTitle('Access temporarily unavailable', { space: 'developer' }))}</title>
<link href="/css/developer.css" rel="stylesheet"><link href="/css/admin-calm.css" rel="stylesheet"></head>
<body class="dev-body dev-login-body"><main class="dev-login-card">
<div class="dev-login-brand"><span class="dev-brand-mark">${escapeHtml(ui.mark)}</span><div><strong>${escapeHtml(ui.shortName)}</strong><small>${escapeHtml(ui.developerLabel)}</small></div></div>
<h1>Developer access is temporarily unavailable</h1>
<p class="dev-login-note">Your session could not be verified right now. No credentials were changed. Retry the request or sign in again.</p>
<p><a class="dev-btn" href="/team/develop/dashboard">Retry</a> <a class="dev-login-back" href="/team/develop/login">Sign in again</a></p>
${requestId ? `<p class="dev-login-note"><small>Reference: ${escapeHtml(requestId)}</small></p>` : ''}
</main></body></html>`;
    }

    function renderPage(res, status, message, stage, { degraded = false } = {}) {
        const codeRequired = Boolean(process.env.DEV_EMAIL);
        const alert = message ? `<p class="dev-alert is-error" role="alert"><span>${escapeHtml(message)}</span></p>` : '';
        const steps = stage === 'unconfigured' ? ''
            : `<div class="dev-steps" aria-hidden="true"><span class="is-done"></span><span${stage === 'verify' ? ' class="is-done"' : ''}></span></div>`;
        let body;
        if (stage === 'unconfigured') {
            body = `<h1>Developer access</h1>${alert}<p class="dev-login-note" style="margin-top:14px">Developer sign-in is locked until the server configuration is completed. Details are written to the server log, never shown here.</p>`;
        } else if (stage === 'verify') {
            body = `<h1>Verify it is you</h1>
            <p class="dev-login-note">Enter your private verification token${codeRequired ? ' and the 6-digit code sent to your developer e-mail' : ''}.</p>
            <form action="/team/develop/login" method="POST" autocomplete="off">
                <input type="hidden" name="step" value="verify">
                <label class="dev-field" for="verifyToken">Verification token
                    <input class="dev-input" id="verifyToken" name="verifyToken" type="password" autocomplete="off" required></label>
                ${codeRequired ? `<label class="dev-field" for="code">E-mailed code
                    <input class="dev-input" id="code" name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code"></label>` : ''}
                <button class="dev-btn" type="submit">Verify and sign in</button>
            </form>${alert}`;
        } else {
            body = `<h1>Developer login</h1>
            <p class="dev-login-note">Step 1 of 2 · sign in with your developer account.</p>
            <form action="/team/develop/login" method="POST" autocomplete="off">
                <input type="hidden" name="step" value="credentials">
                <label class="dev-field" for="username">Username
                    <input class="dev-input" id="username" name="username" autocomplete="off" required></label>
                <label class="dev-field" for="password">Password
                    <input class="dev-input" id="password" name="password" type="password" autocomplete="off" required></label>
                <button class="dev-btn" type="submit">Continue</button>
            </form>${alert}`;
        }

        const degradedLinks = degraded
            ? '<p class="dev-login-note"><a href="/team/develop/login">Retry</a> &middot; <a href="/healthz">Check system status</a></p>'
            : '';
        return res.status(status).send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(pageTitle('Login', { space: 'developer' }))}</title>
<link href="/css/developer.css" rel="stylesheet"><link href="/css/admin-calm.css" rel="stylesheet"></head>
<body class="dev-body dev-login-body"><main class="dev-login-card">
<div class="dev-login-brand"><span class="dev-brand-mark">${escapeHtml(ui.mark)}</span><div><strong>${escapeHtml(ui.appName)}</strong><small>${escapeHtml(ui.developerLabel)}</small></div></div>
${steps}${body}${degradedLinks}
<a class="dev-login-back" href="/">&larr; Back to website</a></main></body></html>`);
    }

    return { configurationProblems, getSessionUsername, developerName, require, handle, SESSION_TTL_SECONDS, SESSION_COOKIE };
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}
