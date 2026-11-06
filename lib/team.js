// Router for the /team area. Registered once from server.js:  registerTeam(app, { renderPage })
//
// This file is only "plumbing". What staff SEE lives in small page files:
//
//     /team                     -> pages/team/index.jsx          (choose Admin / Developer / Support)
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
//     allow(res, ['admin'])   returns false and sends "Not allowed" when the role is wrong
//     checkPassword / signIn / signOut   used by login.jsx and logout.jsx
import { randomBytes } from 'node:crypto';
import { isAdminAuthenticated } from './admin-auth.js';
import { createSupportStore, verifyPassword } from './support-store.js';
import { Page } from '../component/team-ui.js';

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
        if (await isAdminAuthenticated(req, store)) {
            return { username: process.env.ADMIN_USERNAME, name: process.env.ADMIN_USERNAME || 'admin', role: 'admin', mustChange: false };
        }
        const token = security.parseCookies(req)[STAFF_COOKIE];
        if (!token) return null;
        const username = await store.getSession(token, 'staff');
        if (!username) return null;
        const row = await support.findStaff(username);
        if (!row || !row.active) return null;
        return { username: row.username, name: row.display_name, role: row.role, id: row.id, mustChange: row.must_change_password };
    }
    const cookie = (req, value, maxAge) =>
        `${STAFF_COOKIE}=${value}; HttpOnly; Path=/team/support; SameSite=Strict; Max-Age=${maxAge}${security.isSecureRequest(req) ? '; Secure' : ''}`;

    // ---------- /team hub + old address redirects ----------
    // /admin and /develop moved to /team/admin and /team/develop. Old bookmarks keep working.
    app.use((req, res, next) => {
        const match = req.path.match(/^\/(admin|develop)(\/.*)?$/);
        if (!match) return next();
        const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        return res.redirect(['GET', 'HEAD'].includes(req.method) ? 302 : 307, `/team/${match[1]}${match[2] || ''}${query}`);
    });
    app.get('/team', (req, res, next) => { res.set('Cache-Control', 'no-store'); return renderPage('team/index', req, res, next); });

    // ---------- /team/support/* ----------
    app.all(/^\/team\/support(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            const segments = String(req.params[0] || '').split('/').filter(Boolean).slice(0, 5);
            const first = segments[0] || 'index';
            const page = PAGE_ALIASES[first] || first;
            if (!/^[a-z]{2,20}$/.test(page)) return next();
            const rest = segments.slice(1);

            const staff = await getStaff(req);
            if (!PUBLIC_PAGES.has(page)) {
                if (!staff) return res.redirect(303, '/team/support/login');
                if (staff.mustChange && page !== 'password') return res.redirect(303, '/team/support/password');
                await support.ensure();
            }
            req.team = {
                staff, support, store, security, rest,
                allow(response, roles) {
                    if (staff && roles.includes(staff.role)) return true;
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
                    res.setHeader('Set-Cookie', cookie(req, token, STAFF_TTL));
                },
                async signOut() {
                    const token = security.parseCookies(req)[STAFF_COOKIE];
                    if (token) await store.deleteSession(token, 'staff').catch(() => {});
                    res.setHeader('Set-Cookie', cookie(req, '', 0));
                }
            };
            return await renderPage(`team/support/${page}`, req, res, next);
        } catch (error) {
            console.error('Support workspace error:', error);
            if (!res.headersSent) res.status(500).send('The support workspace is unavailable. Please try again later.');
        }
    });
}
