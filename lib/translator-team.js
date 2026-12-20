import { randomBytes } from 'node:crypto';
import { verifyPassword, hashPassword } from './password-hash.js';
import { TRANSLATOR_COOKIE, TRANSLATOR_SESSION_TTL, getTranslatorUser } from './translator-auth.js';
import { translatorLoginPage } from './translator-layout.js';
import { validateTranslationDraft } from './translator-validators.js';
import { adminMay } from './admin-auth.js';
import { escapeHtml } from './html.js';

const cookie = (req, value, maxAge, security) =>
    TRANSLATOR_COOKIE + '=' + value + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + maxAge
    + (security.isSecureRequest(req) ? '; Secure' : '');

export function registerTranslatorTeam(app, { renderPage }) {
    const store = app.locals.portalStore;
    const security = app.locals.security;

    // /translate remains a convenient entry: Admin gets the full original panel; Translators get their own workspace.
    app.all('/translate', async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            await store.initialize();
            if (await adminMay(req, store, 'admin.translator.manage')) {
                return renderPage('team/admin/translator', req, res, next);
            }
            const user = await getTranslatorUser(req, { store, security });
            return res.redirect(303, user ? '/translator' : '/translator/login');
        } catch (error) {
            console.error('Translator entry routing failed:', error);
            return res.status(503).send('The Translator Workspace is temporarily unavailable.');
        }
    });

    app.all(/^\/translator(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            await store.initialize();
            const segments = String(req.params[0] || '').split('/').filter(Boolean).slice(0, 3);
            const first = segments[0] || 'overview';
            let page = first;
            let taskId = null;
            if (first === 'overview') page = 'dashboard';
            else if (first === 'tasks' && segments.length === 1) page = 'tasks';
            else if (first === 'tasks' && segments.length === 2 && /^\d{1,12}$/.test(segments[1])) {
                page = 'task';
                taskId = Number(segments[1]);
            } else if (!['login', 'logout', 'account'].includes(first)) {
                return res.status(404).send('Translator page not found.');
            }

            const publicPages = new Set(['login']);
            let user = await getTranslatorUser(req, { store, security });
            if (page === 'login' && user) return res.redirect(303, user.mustChange ? '/translator/account' : '/translator');
            if (!publicPages.has(page) && !user) return res.redirect(303, '/translator/login');
            if (user?.mustChange && !['account', 'logout'].includes(page)) return res.redirect(303, '/translator/account');

            const scope = user ? 'translator:' + user.username : 'translator-public';
            const csrfToken = security.createCsrfToken ? security.createCsrfToken(scope) : '';
            req.translator = { user, store, security, csrfToken, languages: user?.languages || [] };

            const originalSend = res.send.bind(res);
            res.send = body => {
                if (typeof body !== 'string' || !csrfToken) return originalSend(body);
                const tokenField = '<input type="hidden" name="_csrf" value="' + escapeHtml(csrfToken) + '">';
                return originalSend(body.replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi, form => form + tokenField));
            };

            if (req.method === 'POST') {
                const submitted = String(req.body?._csrf || req.headers['x-csrf-token'] || '');
                if (security.verifyCsrfToken && !security.verifyCsrfToken(submitted, scope)) {
                    return res.status(403).send('This form has expired. Refresh the page and try again.');
                }
                if (!await security.rateLimit(req, res, 'translator-' + page, page === 'login' ? 20 : 60, 60)) return;
            }

            if (page === 'login' && req.method === 'POST') {
                const username = String(req.body?.username || '').trim();
                const password = String(req.body?.password || '');
                const row = await store.findTranslator(username);
                const target = row || { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
                const valid = await verifyPassword(password, target.password_salt, target.password_hash);
                if (!row || !valid || row.status !== 'active' || row.deactivated_at) {
                    return res.status(401).send(translatorLoginPage({ error: 'Sign-in failed. Check your details or contact the Admin team.' }));
                }
                const languages = await store.getTranslatorLanguages(row.id);
                if (!languages.length) return res.status(403).send(translatorLoginPage({ error: 'No translation language is assigned to this account. Contact the Admin team.' }));
                const token = randomBytes(32).toString('base64url');
                await store.createSession(token, row.username, 'translator', TRANSLATOR_SESSION_TTL, {
                    userAgent: req.headers['user-agent'], ipHash: security.identify(req).deviceHash
                });
                await store.touchTranslatorLogin(row.id);
                await store.recordSecurityEvent({
                    eventType: 'translator_login', actor: row.username, subject: row.username,
                    deviceHash: security.identify(req).deviceHash, detail: 'Translator signed in to the Translator Workspace.'
                });
                security.appendCookie(res, cookie(req, token, TRANSLATOR_SESSION_TTL, security));
                return res.redirect(303, row.must_change_password ? '/translator/account' : '/translator');
            }

            if (page === 'logout' && req.method === 'POST') {
                const token = security.parseCookies(req)[TRANSLATOR_COOKIE];
                if (token) await store.deleteSession(token, 'translator').catch(() => {});
                security.appendCookie(res, cookie(req, '', 0, security));
                return res.redirect(303, '/translator/login');
            }

            if (page === 'account' && req.method === 'POST') {
                const row = await store.findTranslator(user.username);
                const current = String(req.body?.currentPassword || '');
                const nextPassword = String(req.body?.newPassword || '');
                const confirm = String(req.body?.confirmPassword || '');
                if (!await verifyPassword(current, row.password_salt, row.password_hash)) {
                    req.translator.accountError = 'Current password is incorrect.';
                } else if (nextPassword.length < 12 || nextPassword.length > 128 || !/[A-Za-z]/.test(nextPassword)
                    || !/[0-9]/.test(nextPassword) || nextPassword !== confirm) {
                    req.translator.accountError = 'Use a matching password of at least 12 characters containing letters and numbers.';
                } else {
                    const hashed = await hashPassword(nextPassword);
                    await store.changeTranslatorPassword(user.id, hashed.salt, hashed.hash, { mustChange: false });
                    await store.recordSecurityEvent({
                        eventType: 'translator_password_changed', actor: user.username, subject: user.username,
                        detail: 'Translator changed their sign-in password.'
                    });
                    security.appendCookie(res, cookie(req, '', 0, security));
                    return res.redirect(303, '/translator/login?changed=1');
                }
            }

            if (page === 'tasks') {
                req.translator.tasks = await store.listTranslatorTasks(user.id);
                return renderPage('team/translator/tasks', req, res, next);
            }
            if (page === 'dashboard') {
                req.translator.tasks = await store.listTranslatorTasks(user.id);
                return renderPage('team/translator/dashboard', req, res, next);
            }
            if (page === 'task') {
                const task = await store.getTranslationTaskForTranslator(user.id, taskId);
                if (!task) return res.status(404).send('This translation task is not assigned to your account.');
                req.translator.task = task;
                if (req.method === 'POST') {
                    const action = String(req.body?.action || '');
                    if (action === 'save') {
                        const workId = Number(req.body?.workId);
                        const phrase = task.phrases.find(item => Number(item.id) === workId);
                        const validated = phrase
                            ? validateTranslationDraft({ sourceText: phrase.source_text, translation: String(req.body?.translation ?? '') })
                            : { error: 'Choose a phrase from this assigned task.' };
                        if (validated.error) {
                            req.translator.taskError = validated.error;
                            res.status(400);
                            return renderPage('team/translator/task', req, res, next);
                        }
                        const saved = await store.saveTranslationDraft({
                            translatorId: user.id, batchId: taskId, workId, translation: validated.value, actor: user.username
                        });
                        if (!saved) return res.status(409).send('This phrase can no longer be edited. Refresh the task and check its current status.');
                        return res.redirect(303, '/translator/tasks/' + taskId + '?saved=1#phrase-' + workId);
                    }
                    if (action === 'submit') {
                        for (const phrase of task.phrases.filter(item => ['assigned','in_progress','changes_requested'].includes(item.status))) {
                            const validated = validateTranslationDraft({
                                sourceText: phrase.source_text, translation: phrase.draft_text || '', requireText: true
                            });
                            if (validated.error) {
                                req.translator.taskError = validated.error;
                                res.status(400);
                                return renderPage('team/translator/task', req, res, next);
                            }
                        }
                        const submitted = await store.submitTranslationBatch(user.id, taskId, user.username);
                        if (!submitted.ok) {
                            req.translator.taskError = submitted.reason === 'incomplete'
                                ? 'Complete every editable phrase before submitting this task.'
                                : 'This task has no remaining drafts to submit. Refresh and check the latest review status.';
                            res.status(409);
                            return renderPage('team/translator/task', req, res, next);
                        }
                        await store.recordSecurityEvent({
                            eventType: 'translator_work_submitted', actor: user.username, subject: String(taskId),
                            detail: 'Translator submitted ' + submitted.submitted + ' phrase(s) for Admin review.'
                        });
                        return res.redirect(303, '/translator/tasks/' + taskId + '?submitted=1');
                    }
                    return res.status(400).send('Unsupported translation task action.');
                }
                return renderPage('team/translator/task', req, res, next);
            }
            if (page === 'account') return renderPage('team/translator/account', req, res, next);
            if (page === 'login') {
                if (req.query?.changed) req.translator.message = 'Your password has been changed. Please sign in again.';
                return renderPage('team/translator/login', req, res, next);
            }
            return next();
        } catch (error) {
            console.error('Translator Workspace error:', error);
            if (!res.headersSent) return res.status(503).send('The Translator Workspace is temporarily unavailable. Please try again.');
        }
    });
}
