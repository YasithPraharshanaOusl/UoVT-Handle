import { randomBytes } from 'node:crypto';
import { verifyPassword } from './password-hash.js';
import { MANAGEMENT_COOKIE, MANAGEMENT_SESSION_TTL, getManagementUser } from './management-auth.js';
import { managementTopbar } from './management-layout.js';
import { renderErrorPage } from './error-pages.js';

const PUBLIC_PAGES = new Set(['login']);
const PAGE_MAP = new Set(['login', 'logout', 'dashboard', 'index', 'staff', 'representatives', 'permissions', 'activity', 'account', 'password']);

export function registerManagementTeam(app, { renderPage }) {
    const store = app.locals.portalStore;
    const support = app.locals.supportStore;
    const security = app.locals.security;

    const cookie = (req, value, maxAge) =>
        `${MANAGEMENT_COOKIE}=${value}; HttpOnly; Path=/team/management; SameSite=Strict; Max-Age=${maxAge}${security.isSecureRequest(req) ? '; Secure' : ''}`;

    app.all(/^\/team\/management(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            const parts = String(req.params[0] || '').split('/').filter(Boolean).slice(0, 4);
            let page = parts[0] || 'dashboard';
            if (page === 'index') page = 'dashboard';
            const rest = parts.slice(1);
            if (!PAGE_MAP.has(page)) return res.status(404).send('Management page not found.');

            const manager = await getManagementUser(req, { store, support, security });
            if (page === 'login' && manager) return res.redirect(303, '/team/management/dashboard');
            if (page !== 'login' && !manager) return res.redirect(303, '/team/management/login');
            if (manager?.mustChange && !['password', 'logout'].includes(page)) return res.redirect(303, '/team/management/password');

            if (manager) {
                await store.initialize();
                await support.ensure();
            }
            const csrfScope = manager ? `management:${manager.username}` : 'management-public';
            const csrfToken = security.createCsrfToken ? security.createCsrfToken(csrfScope) : '';
            req.management = {
                manager, support, store, security, rest, csrfToken,
                async checkPassword(username, password) {
                    const row = username ? await support.findStaff(username) : null;
                    const target = row?.role === 'manager' ? row : { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
                    return { row: row?.role === 'manager' ? row : null, valid: await verifyPassword(password, target.password_salt, target.password_hash) };
                },
                async signIn(row) {
                    const token = randomBytes(32).toString('base64url');
                    await store.createSession(token, row.username, 'manager', MANAGEMENT_SESSION_TTL, {
                        userAgent: req.headers['user-agent'], ipHash: security.identify(req).deviceHash
                    });
                    await support.touchStaffLogin(row.id);
                    await store.recordSecurityEvent({
                        eventType: 'manager_login', actor: row.username, deviceHash: security.identify(req).deviceHash,
                        detail: 'System Manager signed in to the Management Workspace.'
                    });
                    security.appendCookie(res, cookie(req, token, MANAGEMENT_SESSION_TTL));
                },
                async signOut() {
                    if (manager?.isAdmin) return;
                    const token = security.parseCookies(req)[MANAGEMENT_COOKIE];
                    if (token) await store.deleteSession(token, 'manager').catch(() => {});
                    security.appendCookie(res, cookie(req, '', 0));
                },
                allow(response, capability) {
                    const role = manager?.role;
                    const { managementCan } = globalThis.__never_use_management_can_placeholder || {};
                    if (role && (role === 'admin' || role === 'manager') &&
                        (capability === 'management.dashboard.view' ||
                         capability === 'management.staff.manage' ||
                         capability === 'management.representatives.manage' ||
                         capability === 'management.permissions.view' ||
                         capability === 'management.activity.view' ||
                         capability === 'management.account.view' ||
                         capability === 'management.account.manage')) return true;
                    response.status(403).send('<!doctype html><title>Not allowed</title><main><h1>Not allowed</h1><p>Your account does not have permission to open this page.</p></main>');
                    return false;
                }
            };

            const originalSend = res.send.bind(res);
            res.send = body => {
                if (typeof body !== 'string' || !csrfToken) return originalSend(body);
                const tokenField = `<input type="hidden" name="_csrf" value="${csrfToken}">`;
                const protectedBody = body.replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi, form => form + tokenField);
                return originalSend(protectedBody);
            };

            if (req.method === 'POST') {
                const submitted = String(req.body?._csrf || req.headers['x-csrf-token'] || '');
                if (security.verifyCsrfToken && !security.verifyCsrfToken(submitted, csrfScope)) {
                    return res.status(403).send('This form has expired. Refresh the page and try again.');
                }
                const scope = page === 'login' ? 'management-login' : `management-${page}`;
                if (!await security.rateLimit(req, res, scope, page === 'login' ? 20 : 60, 60)) return;
            }
            return await renderPage(`team/management/${page}`, req, res, next);
        } catch (error) {
            console.error('Management workspace error:', error);
            if (!res.headersSent) res.status(500).send(renderErrorPage(500, req.id, { message: 'The Management Workspace is unavailable right now.' }));
        }
    });
}
