import { randomBytes } from 'node:crypto';
import { getUiConfig, pageTitle } from '../../../lib/ui-config.js';
import { renderErrorPage } from '../../../lib/error-pages.js';
import { isAdminAuthenticated, adminMustChange } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar } from '../../../lib/admin-layout.js';

const SESSION_TTL_SECONDS = 28800;

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        const action = req.params?.action || 'index';
        const { security } = req.app.locals;
        const basePath = '/team/admin';
        const panelLabel = 'Admin';
        const isAuthenticated = await isAdminAuthenticated(req, store);
        const landing = isAuthenticated && await adminMustChange(store) ? `${basePath}/account` : `${basePath}/dashboard`;

        if (action === 'logout') {
            if (req.method === 'GET') {
                if (!isAuthenticated) return res.redirect(302, `${basePath}/login`);
                // The no-JavaScript fallback for the Log out button: drawn in the shared admin layout (head, top bar, main landmark).
                return res.send(`<!doctype html><html lang="en"><head>${adminHead('Log out')}</head><body>${adminTopbar('')}
    <main id="admin-main" tabindex="-1" class="admin-auth-container"><section class="admin-auth-card"><h1>${panelLabel} logout</h1><form action="${basePath}/logout" method="POST"><button class="admin-button" type="submit">Logout</button></form><a class="admin-back-link" href="${basePath}/dashboard">Cancel</a></section></main></body></html>`);
            }
            if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

            const token = getSessionToken(req);
            if (token) await store.deleteSession(token, 'admin');
            res.setHeader('Set-Cookie', makeSessionCookie('', req, true));
            // One click signs out; the sign-in page then says so (the flag only chooses a sentence, it grants nothing).
            return res.redirect(303, `${basePath}/login?signedout=1`);
        }

        if (action === 'index') {
            return res.redirect(302, isAuthenticated ? landing : `${basePath}/login`);
        }
        if (action !== 'login') return res.status(404).send('Admin page not found.');
        if (isAuthenticated) return res.redirect(302, landing);

        if (req.method === 'POST') {
            const throttle = await security.checkThrottle(req, 'admin');
            if (throttle.blocked) {
                res.setHeader('Retry-After', String(throttle.retryAfter));
                res.status(429);
                return renderLogin(res, '', basePath, typedUsername(req), Number(throttle.retryAfter) || 0);
            }
            // The database row decides; the .env default only works while there is no row (lib/staff-credentials.js).
            const signIn = await store.staffCredentials.authenticate('admin', req.body?.username, req.body?.password);
            if (signIn.notConfigured) {
                console.error('Admin credentials are not configured.');
                return renderLogin(res, 'Admin login is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD.', basePath);
            }
            if (signIn.ok) {
                await security.recordSuccess(req, 'admin');
                await store.recordSecurityEvent({ eventType: 'admin_login', actor: signIn.username, deviceHash: security.identify(req).deviceHash, detail: signIn.mustChange ? 'Admin signed in with the default details; a change is required.' : 'Admin signed in.' });
                const token = randomBytes(32).toString('base64url');
                const trusted = req.body?.trustDevice === 'yes' && !signIn.mustChange;
                await store.createSession(token, signIn.username, 'admin', trusted ? 30 * 86400 : SESSION_TTL_SECONDS, {
                    userAgent: req.headers?.['user-agent'], ipHash: security.identify(req).deviceHash
                });
                res.setHeader('Set-Cookie', makeSessionCookie(token, req, false, trusted ? 30 * 86400 : SESSION_TTL_SECONDS));
                return res.redirect(303, signIn.mustChange ? `${basePath}/account` : `${basePath}/dashboard`);
            }

            const failure = await security.recordFailure(req, 'admin', { detail: 'Admin username or password was incorrect.' });
            if (failure.deviceBlocked) {
                return res.status(403).send('This device has been blocked after repeated failed attempts.');
            }
            res.status(401);
            return renderLogin(res, 'Username or password is incorrect.', basePath, typedUsername(req));
        }

        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        return renderLogin(res, '', basePath, '', 0, req.query?.changed === '1' ? 'Your new sign-in details are saved. Sign in with them now.' : req.query?.signedout === '1' ? 'You have been signed out.' : '');
    } catch (error) {
        console.error('Admin authentication error:', error);
        if (!res.headersSent) return res.status(500).send(renderErrorPage(500, req.id, { message: 'Admin sign-in is unavailable right now. Please try again in a moment.' }));
    }
}

function renderLogin(res, errorMessage = '', basePath = '/team/admin', username = '', lockSeconds = 0, notice = '') {
    const panelLabel = 'Admin';
    const wait = Math.max(0, Math.min(86400, Math.floor(lockSeconds)));
    // A locked sign-in counts down on the page ("Try again in 4:32") and enables the button when the time is over.
    const errorMarkup = wait
        ? `<p class="admin-alert" role="alert">Too many failed attempts. <span id="lockText">Try again in <span class="admin-lock-timer" id="lockTimer" data-seconds="${wait}">${formatClock(wait)}</span>.</span></p>`
        : (errorMessage ? `<p class="admin-alert" role="alert">${escapeHtml(errorMessage)}</p>`
            : (notice ? `<p class="admin-alert success" role="status">${escapeHtml(notice)}</p>` : ''));

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${pageTitle('Login', { space: 'admin' })}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/admin.css" rel="stylesheet">
    <link href="/css/admin-polish.css" rel="stylesheet">
    <link href="/css/admin-a11y.css" rel="stylesheet">
    <link href="/css/admin-calm.css" rel="stylesheet">
</head>
<body>
    <main class="admin-auth-container">
        <section class="admin-auth-card">
            <p class="admin-eyebrow">${escapeHtml(getUiConfig().brand)} Student Learning Space</p>
            <h1>${panelLabel} login</h1>
            ${errorMarkup}
            <form action="${basePath}/login" method="POST">
                <div class="admin-form-group">
                    <label for="username">Username</label>
                    <input id="username" name="username" autocomplete="username" value="${escapeHtml(username)}"${username ? '' : ' autofocus'} required>
                </div>
                <div class="admin-form-group">
                    <label for="password">Password</label>
                    <div class="admin-password-row">
                        <input id="password" name="password" type="password" autocomplete="current-password"${username && !wait ? ' autofocus' : ''} required>
                        <button class="admin-show-password" id="showPassword" type="button" aria-controls="password" aria-pressed="false">Show</button>
                    </div>
                    <p class="admin-caps-hint" id="capsHint" role="status" hidden>Caps Lock is on.</p>
                </div>
                <label class="admin-trust-device"><input type="checkbox" name="trustDevice" value="yes" aria-describedby="trustNote"> Keep me signed in on this device (30 days)</label>
                <p class="admin-trust-note" id="trustNote">Use this only on your own device. Without it you are signed out after 8 hours. You can end a kept sign-in any time under Active sessions.</p>
                <button class="admin-button" id="loginButton" type="submit"${wait ? ' disabled' : ''}>Login</button>
            </form>
            <a class="admin-back-link" href="/">Back to website</a>
        </section>
    </main>
    <script>
    (function () {
        var input = document.getElementById('password'), toggle = document.getElementById('showPassword'), hint = document.getElementById('capsHint');
        if (!input || !toggle || !hint) return;
        toggle.addEventListener('click', function () {
            var show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            toggle.textContent = show ? 'Hide' : 'Show';
            toggle.setAttribute('aria-pressed', String(show));
        });
        function caps(event) { if (event.getModifierState) hint.hidden = !event.getModifierState('CapsLock'); }
        input.addEventListener('keydown', caps);
        input.addEventListener('keyup', caps);
        input.addEventListener('blur', function () { hint.hidden = true; });
    })();
    (function () {
        // Busy state: a small spinner inside the button while the sign-in is sent. The text stays, so the button keeps its width.
        var form = document.querySelector('form[action$="/login"]'), button = document.getElementById('loginButton');
        if (!form || !button) return;
        form.addEventListener('submit', function (event) {
            if (button.getAttribute('aria-busy') === 'true') { event.preventDefault(); return; }
            button.setAttribute('aria-busy', 'true');
            button.classList.add('is-busy');
        });
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) { button.removeAttribute('aria-busy'); button.classList.remove('is-busy'); }
        });
    })();
    (function () {
        var timer = document.getElementById('lockTimer'), button = document.getElementById('loginButton'), text = document.getElementById('lockText');
        if (!timer || !button || !text) return;
        var left = parseInt(timer.getAttribute('data-seconds'), 10) || 0;
        function clock(n) { var m = Math.floor(n / 60), s = n % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
        var tick = setInterval(function () {
            left -= 1;
            if (left <= 0) { clearInterval(tick); button.disabled = false; text.textContent = 'You can try again now.'; return; }
            timer.textContent = clock(left);
        }, 1000);
    })();
    </script>
</body>
</html>`);
}

function getSessionToken(req) {
    const cookieHeader = req.headers?.cookie || '';
    const cookie = cookieHeader.split(';').map(value => value.trim()).find(value => value.startsWith('adminSessionToken='));
    return cookie ? cookie.slice('adminSessionToken='.length) : '';
}

function makeSessionCookie(token, req, clear = false, maxAge = SESSION_TTL_SECONDS) {
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    return `adminSessionToken=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${clear ? 0 : maxAge}${secure ? '; Secure' : ''}`;
}

function formatClock(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// What the person typed in the username box, so a wrong password does not make them type it again. Never the password.
function typedUsername(req) {
    return typeof req.body?.username === 'string' ? req.body.username.slice(0, 100) : '';
}


function escapeHtml(value) {
    return value.replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}
