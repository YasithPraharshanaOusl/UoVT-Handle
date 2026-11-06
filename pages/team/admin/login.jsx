import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const SESSION_TTL_SECONDS = 28800;

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        const action = req.params?.action || 'index';
        const { security } = req.app.locals;
        const basePath = '/team/admin';
        const panelLabel = 'Admin';
        const isAuthenticated = await getAdminSession(req, store);

        if (action === 'logout') {
            if (req.method === 'GET') {
                if (!isAuthenticated) return res.redirect(302, `${basePath}/login`);
                return res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Admin logout</title><link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet">
    <link href="/css/admin-polish.css" rel="stylesheet"></head>
<body><main class="admin-auth-container"><section class="admin-auth-card"><h1>${panelLabel} logout</h1><form action="${basePath}/logout" method="POST"><button class="admin-button" type="submit">Logout</button></form><a class="admin-back-link" href="${basePath}/dashboard">Cancel</a></section></main></body></html>`);
            }
            if (req.method !== 'POST') return res.status(405).send('Method not allowed.');

            const token = getSessionToken(req);
            if (token) await store.deleteSession(token, 'admin');
            res.setHeader('Set-Cookie', makeSessionCookie('', req, true));
            return res.redirect(303, `${basePath}/login`);
        }

        if (action === 'index') {
            return res.redirect(302, isAuthenticated ? `${basePath}/dashboard` : `${basePath}/login`);
        }
        if (action !== 'login') return res.status(404).send('Admin page not found.');
        if (isAuthenticated) return res.redirect(302, `${basePath}/dashboard`);

        if (req.method === 'POST') {
            const throttle = await security.checkThrottle(req, 'admin');
            if (throttle.blocked) {
                res.setHeader('Retry-After', String(throttle.retryAfter));
                res.status(429);
                return renderLogin(res, `Too many failed attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`, basePath);
            }
            const expectedUsername = process.env.ADMIN_USERNAME;
            const expectedPassword = process.env.ADMIN_PASSWORD;
            if (!expectedUsername || !expectedPassword) {
                console.error('Admin credentials are not configured.');
                return renderLogin(res, 'Admin login is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD.', basePath);
            }

            const usernameMatches = safeEqual(req.body?.username, expectedUsername);
            const passwordMatches = safeEqual(req.body?.password, expectedPassword);
            if (usernameMatches && passwordMatches) {
                await security.recordSuccess(req, 'admin');
                await store.recordSecurityEvent({ eventType: 'admin_login', actor: expectedUsername, deviceHash: security.identify(req).deviceHash, detail: 'Admin signed in.' });
                const token = randomBytes(32).toString('base64url');
                const trusted = req.body?.trustDevice === 'yes';
                await store.createSession(token, expectedUsername, 'admin', trusted ? 30 * 86400 : SESSION_TTL_SECONDS, {
                    userAgent: req.headers?.['user-agent'], ipHash: security.identify(req).deviceHash
                });
                res.setHeader('Set-Cookie', makeSessionCookie(token, req, false, trusted ? 30 * 86400 : SESSION_TTL_SECONDS));
                return res.redirect(303, `${basePath}/dashboard`);
            }

            const failure = await security.recordFailure(req, 'admin', { detail: 'Admin username or password was incorrect.' });
            if (failure.deviceBlocked) {
                return res.status(403).send('This device has been blocked after repeated failed attempts.');
            }
            res.status(401);
            return renderLogin(res, 'Username or password is incorrect.', basePath);
        }

        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        return renderLogin(res, '', basePath);
    } catch (error) {
        console.error('Admin authentication error:', error);
        if (!res.headersSent) return res.status(500).send('Admin authentication is unavailable. Please try again later.');
    }
}

function renderLogin(res, errorMessage = '', basePath = '/team/admin') {
    const panelLabel = 'Admin';
    const errorMarkup = errorMessage
        ? `<p class="admin-alert" role="alert">${escapeHtml(errorMessage)}</p>`
        : '';

    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${panelLabel} login - UOVt Handle</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/admin.css" rel="stylesheet">
    <link href="/css/admin-polish.css" rel="stylesheet">
</head>
<body>
    <main class="admin-auth-container">
        <section class="admin-auth-card">
            <p class="admin-eyebrow">UOVT STUDENT HUB</p>
            <h1>${panelLabel} login</h1>
            ${errorMarkup}
            <form action="${basePath}/login" method="POST">
                <div class="admin-form-group">
                    <label for="username">Username</label>
                    <input id="username" name="username" autocomplete="username" required>
                </div>
                <div class="admin-form-group">
                    <label for="password">Password</label>
                    <input id="password" name="password" type="password" autocomplete="current-password" required>
                </div>
                <label class="admin-trust-device"><input type="checkbox" name="trustDevice" value="yes"> Trust this device for 30 days</label>
                <button class="admin-button" type="submit">Login</button>
            </form>
            <a class="admin-back-link" href="/">Back to website</a>
        </section>
    </main>
</body>
</html>`);
}

async function getAdminSession(req, store) {
    const token = getSessionToken(req);
    if (!token) return false;
    const username = await store.getSession(token, 'admin');
    return typeof username === 'string' && username === process.env.ADMIN_USERNAME;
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

function safeEqual(value, expected) {
    if (typeof value !== 'string') return false;
    const valueHash = createHash('sha256').update(value).digest();
    const expectedHash = createHash('sha256').update(expected).digest();
    return timingSafeEqual(valueHash, expectedHash) && value === expected;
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
