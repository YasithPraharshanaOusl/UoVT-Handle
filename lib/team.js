// Router for the /team area. Registered once from server.js:  registerTeam(app, { renderPage })
//
// This file is only "plumbing". What staff SEE lives in small page files:
//
//     /team                     -> pages/team/index.jsx          (choose Admin / Developer / Support)
//     /team/representative      -> pages/team/representative/page.jsx
//     /team/support             -> pages/team/support/index.jsx  (the inbox)
//     /team/support/bot         -> pages/team/support/bot.jsx
//     /team/support/c/12/reply  -> pages/team/support/conversation.jsx   ("c" is short for conversation)
//     /team/support/<page>      -> pages/team/support/<page>.jsx          (any new file you add works automatically)
//
// Shared building blocks (page frame, notices, buttons) are in component/team-ui.js.
// The chat API for students is NOT here: see api/support.js.
//
// Every support page receives  req.team  with:
//     staff      who is signed in: { name, username, role: 'admin' | 'support', id, mustChange }
//     support    the support store (chats, bot answers, staff accounts)   -> lib/support-store.js
//     store      the main database store (settings, notifications, security events)
//     security   rate limits and sign-in protection
//     rest       the rest of the address after the page name, e.g. ['kb', '5', 'delete']
//     allow(res, 'support.export')   returns false and sends "Not allowed" when the role lacks that permission (lib/permissions.js);
//                                    allow(res, ['admin']) with role names still works
//     checkPassword / signIn / signOut   used by login.jsx and logout.jsx
import { randomBytes } from 'node:crypto';
import { adminReady, adminUsername } from './admin-auth.js';
import { createSupportStore, verifyPassword } from './support-store.js';
import { Page } from '../component/team-ui.js';
import { isAllowed } from './permissions.js';
import { renderErrorPage } from './error-pages.js';

const STAFF_COOKIE = 'staffSessionToken';
const STAFF_TTL = 8 * 3600;
const PAGE_ALIASES = { c: 'conversation' };
// Pages that work without being signed in.
const PUBLIC_PAGES = new Set(['login', 'signup', 'logout']);

export function registerTeam(app, { renderPage }) {
    const store = app.locals.portalStore;
    const security = app.locals.security;
    const support = app.locals.supportStore || createSupportStore(store); // normally created by api/support.js
    app.locals.supportStore = support;

    // ---------- who is asking? ----------
    // Support staff have their own account. An admin who signed in on /team/admin/login can open support too.
    async function getStaff(req) {
        if (await adminReady(req, store)) {
            const name = await adminUsername(store);
            return { username: name, name: name || 'admin', role: 'admin', mustChange: false };
        }
        const token = security.parseCookies(req)[STAFF_COOKIE];
        if (!token) return null;
        // Remembered for 45 s (lib/session-cache.js); the staff row (active, role) is still read fresh below, and sign-out / disable / password change clear it.
        const lookup = store.getSessionCached || store.getSession;
        const username = await lookup(token, 'staff');
        if (!username) return null;
        const row = await support.findStaff(username);
        const blocked = !row || !row.active || row.removed_at || row.blocked_permanent || (row.blocked_until && Date.parse(row.blocked_until) > Date.now());
        if (blocked) return null;
        return { username: row.username, name: row.display_name, role: row.role, id: row.id, approval: row.approval, mustChange: row.must_change_password };
    }
    const cookie = (req, value, maxAge) =>
        `${STAFF_COOKIE}=${value}; HttpOnly; Path=/team/support; SameSite=Strict; Max-Age=${maxAge}${security.isSecureRequest(req) ? '; Secure' : ''}`;
    const expiryCookie = (req, expiresAt, maxAge) =>
        `supportSessionExpiresAt=${expiresAt || ''}; Path=/team/support; SameSite=Strict; Max-Age=${maxAge}${security.isSecureRequest(req) ? '; Secure' : ''}`;

    // ---------- /team hub + old address redirects ----------
    // /admin and /develop moved to /team/admin and /team/develop. Old bookmarks keep working.
    app.use((req, res, next) => {
        const match = req.path.match(/^\/(admin|develop)(\/.*)?$/);
        if (!match) return next();
        const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        return res.redirect(['GET', 'HEAD'].includes(req.method) ? 302 : 307, `/team/${match[1]}${match[2] || ''}${query}`);
    });
    app.get('/team', (req, res, next) => { res.set('Cache-Control', 'no-store'); return renderPage('team/index', req, res, next); });

    // ---------- /team/representative ----------
    app.get('/team/representative', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        return renderPage('team/representative/page', req, res, next);
    });
    app.get('/team/representative/login', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        return renderPage('team/representative/login', req, res, next);
    });

    // ---------- /team/support/* ----------
    // An old misspelt address that used to render an empty page.
    app.get('/team/support/dashbord', (req, res) => res.redirect(301, '/team/support/dashboard'));
    app.all(/^\/team\/support(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            const segments = String(req.params[0] || '').split('/').filter(Boolean).slice(0, 5);
            const first = segments[0] || 'index';
            const page = PAGE_ALIASES[first] || first;
            if (!/^[a-z]{2,20}$/.test(page)) return next();
            const rest = segments.slice(1);

            let staff = await getStaff(req);
            if (!PUBLIC_PAGES.has(page)) {
                if (!staff) return res.redirect(303, '/team/support/login');
                if (staff.mustChange && page !== 'password') return res.redirect(303, '/team/support/password');
                await support.ensure();
            }
            const csrfScope = staff ? `support:${staff.username}` : 'support-public';
            const csrfToken = security.createCsrfToken ? security.createCsrfToken(csrfScope) : '';
            const cookies = security.parseCookies(req);
            const sessionExpiresAt = staff?.id ? (Number(cookies.supportSessionExpiresAt) || null) : null;
            if (staff) staff = { ...staff, csrfToken, sessionExpiresAt };
            req.team = {
                staff, support, store, security, rest, csrfToken,
                // allow(res, 'support.export') asks the permission table (lib/permissions.js); an array of role names still works.
                allow(response, rolesOrCapability) {
                    if (staff && isAllowed(staff.role, rolesOrCapability)) return true;
                    response.status(403).send(Page({ title: 'Not allowed', staff, body: '<h1>Not allowed</h1><p>Your role cannot open this page.</p>' }));
                    return false;
                },
                // Always does the hashing work, so a wrong username takes as long as a wrong password.
                async checkPassword(username, password) {
                    const row = username ? await support.findStaff(username) : null;
                    const target = row || { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
                    return { row, valid: await verifyPassword(password, target.password_salt, target.password_hash) };
                },
                async signIn(row) {
                    const token = randomBytes(32).toString('base64url');
                    await store.createSession(token, row.username, 'staff', STAFF_TTL, { userAgent: req.headers['user-agent'], ipHash: security.identify(req).deviceHash });
                    await support.touchStaffLogin(row.id);
                    await store.recordSecurityEvent({ eventType: 'staff_login', actor: row.username, deviceHash: security.identify(req).deviceHash, detail: `${row.role} signed in to the support workspace.` });
                    security.appendCookie(res, cookie(req, token, STAFF_TTL));
                    security.appendCookie(res, expiryCookie(req, Date.now() + STAFF_TTL * 1000, STAFF_TTL));
                },
                async signOut() {
                    const token = security.parseCookies(req)[STAFF_COOKIE];
                    if (token) await store.deleteSession(token, 'staff').catch(() => {});
                    security.appendCookie(res, cookie(req, '', 0));
                    security.appendCookie(res, expiryCookie(req, '', 0));
                }
            };
            if (req.method === 'POST') {
                const submittedToken = req.body?._csrf || req.headers['x-csrf-token'];
                if (security.verifyCsrfToken && !security.verifyCsrfToken(String(submittedToken || ''), csrfScope)) {
                    return res.status(403).send('This form has expired. Refresh the page and try again.');
                }
                if (!['login', 'signup'].includes(page) && !await security.rateLimit(req, res, `support-team-${page}`, 60, 60)) return;
            }
            return await renderPage(`team/support/${page}`, req, res, next);
        } catch (error) {
            console.error('Support workspace error:', error);
            if (!res.headersSent) res.status(500).send(renderErrorPage(500, req.id, { message: 'The support workspace is unavailable right now. Please try again in a moment.' }));
        }
    });
}
