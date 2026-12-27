import { randomBytes } from 'node:crypto';
import { verifyPassword, hashPassword } from './password-hash.js';
import { LECTURER_COOKIE, LECTURER_SESSION_TTL, getLecturerUser } from './lecturer-auth.js';
import { validateLecturerLinkSet } from './lecturer-validators.js';
import { lecturerLoginPage } from './lecturer-layout.js';
import { escapeHtml } from './html.js';

const STUDENT_COOKIE = 'sessionToken';
const cookie = (req, value, maxAge, security) =>
    LECTURER_COOKIE + '=' + value + '; HttpOnly; Path=/team/lecturer; SameSite=Strict; Max-Age=' + maxAge
    + (security.isSecureRequest(req) ? '; Secure' : '');

async function signedInStudent(req, store, security) {
    const token = security.parseCookies(req)[STUDENT_COOKIE];
    if (!token) return null;
    const username = await store.getSession(token, 'student');
    if (!username) return null;
    const profile = await store.getStudentProfile(username);
    return profile?.department_id ? { username, profile } : null;
}

export function registerLecturerTeam(app, { renderPage }) {
    const store = app.locals.portalStore;
    const security = app.locals.security;

    app.all(/^\/lecturer(?:\/|$)/, (req, res) => res.redirect(308, '/team' + req.originalUrl));
    app.all(/^\/team\/lecturer(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            await store.initialize();
            const segments = String(req.params[0] || '').split('/').filter(Boolean).slice(0, 4);
            const first = segments[0] || 'dashboard';

            // A published collection is student-facing, never a Lecturer login page.
            if (first === 'sets') {
                if (segments.length !== 2 || req.method !== 'GET') return res.status(404).send('Link Set not found.');
                const student = await signedInStudent(req, store, security);
                if (!student) {
                    const nextUrl = encodeURIComponent('/team/lecturer/sets/' + segments[1]);
                    return res.redirect(303, '/account/login?next=' + nextUrl);
                }
                const collection = await store.getPublishedLinkSetForStudent(
                    segments[1], student.profile.department_id, student.profile.degree_course_id ?? null
                );
                if (!collection) return res.status(404).send('This Link Set is not available to your academic account.');
                req.lecturer = { collection, student };
                return renderPage('team/lecturer/collection', req, res, next);
            }

            let page = first;
            let setId = null;
            if (page === 'dashboard') page = 'dashboard';
            else if (page === 'link-sets' && segments[1] === 'new') page = 'link-set-editor';
            else if (page === 'link-sets' && segments[1] && segments[2] === 'edit') {
                page = 'link-set-editor';
                setId = segments[1];
            } else if (page === 'link-sets' && segments.length === 1) page = 'link-sets';
            else if (!['login', 'logout', 'password'].includes(page)) return res.status(404).send('Lecturer page not found.');

            const publicPages = new Set(['login']);
            let user = await getLecturerUser(req, { store, security });
            if (page === 'login' && user) {
                return res.redirect(303, user.mustChange ? '/team/lecturer/password' : '/team/lecturer');
            }
            if (!publicPages.has(page) && !user) return res.redirect(303, '/team/lecturer/login');
            if (user?.mustChange && !['password', 'logout'].includes(page)) return res.redirect(303, '/team/lecturer/password');

            const scope = user ? 'lecturer:' + user.username : 'lecturer-public';
            const csrfToken = security.createCsrfToken ? security.createCsrfToken(scope) : '';
            req.lecturer = { user, store, security, csrfToken, assignments: user?.assignments || [] };

            const originalSend = res.send.bind(res);
            res.send = body => {
                if (typeof body !== 'string' || !csrfToken) return originalSend(body);
                const tokenField = '<input type="hidden" name="_csrf" value="' + escapeHtml(csrfToken) + '">';
                const protectedBody = body.replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi, form => form + tokenField);
                return originalSend(protectedBody);
            };

            if (req.method === 'POST') {
                const submitted = String(req.body?._csrf || req.headers['x-csrf-token'] || '');
                if (security.verifyCsrfToken && !security.verifyCsrfToken(submitted, scope)) {
                    return res.status(403).send('This form has expired. Refresh the page and try again.');
                }
                const rateScope = page === 'login' ? 'lecturer-login' : 'lecturer-' + page;
                if (!await security.rateLimit(req, res, rateScope, page === 'login' ? 20 : 60, 60)) return;
            }

            if (page === 'login' && req.method === 'POST') {
                const username = String(req.body?.username || '').trim();
                const password = String(req.body?.password || '');
                const row = await store.findLecturer(username);
                const target = row || { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
                const valid = await verifyPassword(password, target.password_salt, target.password_hash);
                if (!row || !valid || row.status !== 'active' || row.deactivated_at) {
                    return res.status(401).send(lecturerLoginPage({ error: 'Sign-in failed. Check your details or contact the Admin team.' }));
                }
                const token = randomBytes(32).toString('base64url');
                await store.createSession(token, row.username, 'lecturer', LECTURER_SESSION_TTL, {
                    userAgent: req.headers['user-agent'], ipHash: security.identify(req).deviceHash
                });
                await store.touchLecturerLogin(row.id);
                await store.recordSecurityEvent({
                    eventType: 'lecturer_login', actor: row.username, subject: row.username,
                    deviceHash: security.identify(req).deviceHash, detail: 'Lecturer signed in to the Lecturer Workspace.'
                });
                security.appendCookie(res, cookie(req, token, LECTURER_SESSION_TTL, security));
                return res.redirect(303, row.must_change_password ? '/team/lecturer/password' : '/team/lecturer');
            }

            if (page === 'logout' && req.method === 'POST') {
                const token = security.parseCookies(req)[LECTURER_COOKIE];
                if (token) await store.deleteSession(token, 'lecturer').catch(() => {});
                security.appendCookie(res, cookie(req, '', 0, security));
                return res.redirect(303, '/team/lecturer/login');
            }

            if (page === 'password' && req.method === 'POST') {
                const row = await store.findLecturer(user.username);
                const current = String(req.body?.currentPassword || '');
                const nextPassword = String(req.body?.newPassword || '');
                const confirm = String(req.body?.confirmPassword || '');
                if (!row || !await verifyPassword(current, row.password_salt, row.password_hash)) {
                    req.lecturer.passwordError = 'Current password is incorrect.';
                    res.status(400);
                    return renderPage('team/lecturer/password', req, res, next);
                }
                if (nextPassword.length < 12 || nextPassword.length > 128 || !/[A-Za-z]/.test(nextPassword)
                    || !/[0-9]/.test(nextPassword) || nextPassword !== confirm) {
                    req.lecturer.passwordError = 'Use a matching password of at least 12 characters containing letters and numbers.';
                    res.status(400);
                    return renderPage('team/lecturer/password', req, res, next);
                }
                const hashed = await hashPassword(nextPassword);
                await store.changeLecturerPassword(user.id, hashed.salt, hashed.hash, { mustChange: false });
                await store.recordSecurityEvent({
                    eventType: 'lecturer_password_changed', actor: user.username, subject: user.username,
                    detail: 'Lecturer changed their sign-in password.'
                });
                security.appendCookie(res, cookie(req, '', 0, security));
                return res.redirect(303, '/team/lecturer/login?changed=1');
            }

            if (page === 'link-set-editor' && req.method === 'POST') {
                const existing = setId ? await store.getLinkSetForEditor(user.id, setId) : null;
                if (setId && !existing) return res.status(404).send('Link Set not found.');
                if (existing && ['pending', 'archived'].includes(existing.status)) {
                    return res.redirect(303, '/team/lecturer/link-sets/' + setId + '/edit');
                }
                const categories = await store.getResourceCategories();
                const parsed = validateLecturerLinkSet(req.body || {}, categories);
                if (!parsed.error && !user.assignments.some(row => Number(row.id) === parsed.value.assignmentId)) {
                    parsed.error = 'Choose one of your active academic assignments.';
                }
                if (parsed.error) {
                    req.lecturer.editorError = parsed.error;
                    req.lecturer.editorValues = req.body || {};
                    req.lecturer.editorItemsText = String(req.body?.links || '');
                    req.lecturer.categories = categories;
                    req.lecturer.linkSet = setId ? await store.getLinkSetForEditor(user.id, setId) : null;
                    res.status(400);
                    return renderPage('team/lecturer/link-set-editor', req, res, next);
                }
                const action = String(req.body?.action || 'save');
                if (!['save', 'submit'].includes(action)) return res.status(400).send('Unsupported Link Set action.');
                const saved = await store.saveLinkSetDraft({
                    lecturerId: user.id, setId,
                    publicId: randomBytes(18).toString('base64url'),
                    assignmentId: parsed.value.assignmentId,
                    values: parsed.value, items: parsed.items
                });
                if (action === 'submit' && !await store.submitLinkSet(user.id, saved.id)) {
                    return res.status(409).send('This Link Set could not be submitted. Refresh and check its current status.');
                }
                await store.recordSecurityEvent({
                    eventType: action === 'submit' ? 'lecturer_link_set_submitted' : 'lecturer_link_set_saved',
                    actor: user.username, subject: String(saved.id),
                    detail: action === 'submit' ? 'Lecturer submitted a Link Set for Resource review.' : 'Lecturer saved a Link Set draft.'
                });
                return res.redirect(303, '/team/lecturer/link-sets/' + saved.id + '/edit?' + (action === 'submit' ? 'submitted=1' : 'saved=1'));
            }

            if (page === 'link-sets' || page === 'dashboard') {
                [req.lecturer.sets, req.lecturer.categories] = await Promise.all([store.getLinkSets(user.id), store.getResourceCategories()]);
            }
            if (page === 'link-set-editor') {
                req.lecturer.categories = await store.getResourceCategories();
                if (!req.lecturer.editorValues && setId) {
                    req.lecturer.linkSet = await store.getLinkSetForEditor(user.id, setId);
                    if (!req.lecturer.linkSet) return res.status(404).send('Link Set not found.');
                    req.lecturer.editorItemsText = req.lecturer.linkSet.items.map(item => item.label + ' | ' + item.url).join('\n');
                }
            }
            if (page === 'login' && req.query?.changed) req.lecturer.message = 'Your password has been changed. Please sign in again.';
            return await renderPage('team/lecturer/' + page, req, res, next);
        } catch (error) {
            console.error('Lecturer Workspace error:', { name: error?.name, code: error?.code });
            if (!res.headersSent) return res.status(503).send('The Lecturer Workspace is temporarily unavailable. Please try again.');
        }
    });
}
