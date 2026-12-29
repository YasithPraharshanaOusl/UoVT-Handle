import { randomBytes } from 'node:crypto';
import { verifyPassword, hashPassword } from './password-hash.js';
import { TRANSLATOR_COOKIE, TRANSLATOR_SESSION_TTL, getTranslatorUser } from './translator-auth.js';
import { translatorLoginPage } from './translator-layout.js';
import { validateTranslationDraft } from './translator-validators.js';
import { adminMay, adminReady, adminUsername, adminSignInDestination } from './admin-auth.js';
import { escapeHtml } from './html.js';

const cookie = (req, value, maxAge, security) =>
    TRANSLATOR_COOKIE + '=' + value + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + maxAge
    + (security.isSecureRequest(req) ? '; Secure' : '');

export function registerTranslatorTeam(app, { renderPage }) {
    const store = app.locals.portalStore;
    const security = app.locals.security;

    app.all(/^\/team\/admin(?:\/|$)/i, async (req, res, next) => {
        try {
            if (!security.parseCookies(req)[TRANSLATOR_COOKIE]) return next();
            if (await getTranslatorUser(req, { store, security }) && !await adminReady(req, store)) {
                res.set('Cache-Control', 'no-store');
                return res.redirect(303, '/team/translator');
            }
            return next();
        } catch (error) {
            return next(error);
        }
    });

    // Legacy links remain valid; the canonical workspace is inside the team directory.
    app.get('/translate', (req, res) => {
        res.set('Cache-Control', 'no-store');
        return res.redirect(303, '/team/translator');
    });
    app.all(/^\/(?:team\/)?translator(?:\/(.*))?$/, async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        try {
            await store.initialize();
            const segments = String(req.params[0] || '').split('/').filter(Boolean);
            if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
            if (segments.length > 2) return res.status(404).send('Translator page not found.');
            const first = segments[0] || 'overview';
            let page = first;
            let taskId = null;
            if (first === 'admin' && segments.length === 1) {
                if (req.method === 'POST') return res.status(405).send('Method not allowed.');
                if (!await adminMay(req, store, 'admin.translator.manage')) {
                    const translator = await getTranslatorUser(req, { store, security });
                    if (translator) return res.redirect(303, '/team/translator');
                    return res.redirect(303, await adminSignInDestination(req, store, '/team/translator/login'));
                }
                return renderPage('team/translator/admin', req, res, next);
            }
            if (['overview', 'dashboard'].includes(first) && segments.length <= 1) page = 'dashboard';
            else if (first === 'tasks' && segments.length === 1) page = 'tasks';
            else if (first === 'tasks' && segments.length === 2 && /^[1-9]\d{0,11}$/.test(segments[1])) {
                page = 'task';
                taskId = Number(segments[1]);
            } else if (segments.length !== 1 || !['login', 'logout', 'account', 'memory', 'toolkit', 'phrases', 'progress', 'missing-phrases', 'corrections', 'glossary', 'messages', 'settings', 'help', 'notifications', 'dictionary', 'notes', 'drafts', 'style-guide'].includes(first)) {
                return res.status(404).send('Translator page not found.');
            }

            const publicPages = new Set(['login']);
            let user = await getTranslatorUser(req, { store, security });
            if ((!user || req.query?.workspace === 'reviewer') && ['missing-phrases', 'phrases', 'toolkit', 'memory', 'glossary', 'settings', 'help', 'dictionary', 'style-guide'].includes(page) && await adminMay(req, store, 'admin.translator.manage')) {
                const username = await adminUsername(store);
                const languages = (await store.getSiteLanguages()).filter(language => language.code !== 'en');
                user = { username, name: username, role: 'admin', languages };
            }
            if (!user && page === 'dashboard' && req.method !== 'POST' && await adminMay(req, store, 'admin.translator.manage')) {
                return res.redirect(303, '/team/translator/admin');
            }
            if (req.method === 'POST' && !['login','logout','account','task','phrases','missing-phrases','glossary','messages','notes','drafts','style-guide'].includes(page)) return res.status(405).send('Method not allowed.');
            if (page === 'logout' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
            if (page === 'login' && user) return res.redirect(303, user.mustChange ? '/team/translator/account' : '/team/translator');
            if (page === 'memory') {
                if (!user || user.mustChange) return res.status(401).json({ error: 'Sign in to the Translator Workspace again.' });
                const language = typeof req.query?.language === 'string' ? req.query.language : '';
                const query = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
                const kind = typeof req.query?.kind === 'string' ? req.query.kind : 'memory';
                if (!user.languages.some(item => item.code === language)) return res.status(403).json({ error: 'This language is not assigned to you.' });
                if (kind === 'terms' && query.length <= 120) {
                    if (!await security.rateLimit(req, res, 'translator-memory', 30, 60)) return;
                    const items = await store.listTranslationTerms(language, query);
                    return res.json({ items: items.map(item => ({ source: item.source_term, target: item.target_term })) });
                }
                if (query.length < 2 || query.length > 120 || !['memory','glossary','suggestions'].includes(kind)) {
                    return res.status(400).json({ error: 'Enter 2–120 characters and choose a lookup type.' });
                }
                if (!await security.rateLimit(req, res, 'translator-memory', 30, 60)) return;
                const items = await store.searchTranslatorMemory({ ...(user.role === 'admin' ? { admin: true } : { translatorId: user.id }), language, query, kind });
                return res.json({ items });
            }

            if (!publicPages.has(page) && !user) return res.redirect(303, '/team/translator/login');
            if (user?.mustChange && !['account', 'logout'].includes(page)) return res.redirect(303, '/team/translator/account');
            if (page === 'dictionary') {
                const word = req.query?.q;
                if (typeof word !== 'string' || !/^[A-Za-z][A-Za-z'-]{0,39}$/.test(word)) return res.status(400).json({ error: 'Enter one English word.' });
                if (!await security.rateLimit(req, res, 'translator-dictionary', 20, 60)) return;
                try {
                    const response = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word), { signal: AbortSignal.timeout(4000), redirect: 'error' });
                    if (response.status === 404) return res.json({ definitions: [] });
                    if (!response.ok) throw new Error('Dictionary response unavailable');
                    const entries = await response.json();
                    const definitions = entries.flatMap(entry => (entry.meanings || []).flatMap(meaning =>
                        (meaning.definitions || []).map(item => ({ part: meaning.partOfSpeech, text: item.definition })))).slice(0, 5);
                    return res.json({ definitions });
                } catch {
                    return res.status(503).json({ error: 'The dictionary is temporarily unavailable.' });
                }
            }

            const scope = user?.role === 'admin' ? 'translator-workspace-reviewer:' + user.username
                : user ? 'translator:' + user.username : 'translator-public';
            const csrfToken = security.createCsrfToken(scope);
            req.translator = { user, store, security, csrfToken, languages: user?.languages || [] };

            const originalSend = res.send.bind(res);
            res.send = body => {
                if (typeof body !== 'string' || !csrfToken) return originalSend(body);
                const tokenField = '<input type="hidden" name="_csrf" value="' + escapeHtml(csrfToken) + '">';
                return originalSend(body.replace(/<form\b[^>]*\bmethod=(?:"POST"|'POST'|POST)[^>]*>/gi, form => form + tokenField));
            };

            if (req.method === 'POST') {
                const submitted = String(req.body?._csrf || req.headers['x-csrf-token'] || '');
                if (!security.verifyCsrfToken(submitted, scope)) {
                    return res.status(403).send('This form has expired. Refresh the page and try again.');
                }
                if (!await security.rateLimit(req, res, 'translator-' + page, page === 'login' ? 20 : 60, 60)) return;
            }

            if (page === 'login' && req.method === 'POST') {
                const username = String(req.body?.username || '').trim();
                const password = String(req.body?.password || '');
                const row = /^[A-Za-z0-9._-]{3,40}$/.test(username) && password.length <= 128 ? await store.findTranslator(username) : null;
                const target = row || { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
                const valid = await verifyPassword(password.slice(0, 128), target.password_salt, target.password_hash);
                if (!row || !valid || row.status !== 'active' || row.deactivated_at) {
                    return res.status(401).send(translatorLoginPage({ error: 'Sign-in failed. Check your details or contact your Reviewer.' }));
                }
                const languages = (await store.getTranslatorLanguages(row.id)).filter(language => language.enabled);
                if (!languages.length) return res.status(403).send(translatorLoginPage({ error: 'No translation language is assigned to this account. Contact your Reviewer.' }));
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
                return res.redirect(303, row.must_change_password ? '/team/translator/account' : '/team/translator');
            }

            if (page === 'logout' && req.method === 'POST') {
                const token = security.parseCookies(req)[TRANSLATOR_COOKIE];
                if (token) await store.deleteSession(token, 'translator').catch(() => {});
                security.appendCookie(res, cookie(req, '', 0, security));
                return res.redirect(303, '/team/translator/login');
            }

            if (page === 'account' && req.method === 'POST') {
                if (req.body?.action === 'sign-out-others') {
                    if (user.mustChange) return res.status(403).send('Change your temporary password first.');
                    const token = security.parseCookies(req)[TRANSLATOR_COOKIE];
                    await store.deleteOtherPanelSessions('translator', user.username, token);
                    return res.redirect(303, '/team/translator/account?otherSessionsEnded=1');
                }
                const row = await store.findTranslator(user.username);
                const current = String(req.body?.currentPassword || '');
                const nextPassword = String(req.body?.newPassword || '');
                const confirm = String(req.body?.confirmPassword || '');
                if (!row || current.length > 128 || !await verifyPassword(current, row.password_salt, row.password_hash)) {
                    req.translator.accountError = 'Current password is incorrect.';
                } else if (nextPassword.length < 12 || nextPassword.length > 128 || !/[A-Za-z]/.test(nextPassword)
                    || !/[0-9]/.test(nextPassword) || nextPassword !== confirm) {
                    req.translator.accountError = 'Use a matching password of at least 12 characters containing letters and numbers.';
                } else {
                    const hashed = await hashPassword(nextPassword);
                    const changed = await store.changeTranslatorPassword(user.id, hashed.salt, hashed.hash, { mustChange: false });
                    if (!changed) return res.status(409).send('Your account changed. Sign in again and retry.');
                    await store.recordSecurityEvent({
                        eventType: 'translator_password_changed', actor: user.username, subject: user.username,
                        detail: 'Translator changed their sign-in password.'
                    });
                    security.appendCookie(res, cookie(req, '', 0, security));
                    return res.redirect(303, '/team/translator/login?changed=1');
                }
            }

            if (page === 'toolkit') return renderPage('team/translator/toolkit', req, res, next);
            if (page === 'missing-phrases') return renderPage('team/translator/missing-phrases', req, res, next);
            if (page === 'phrases') return renderPage('team/translator/phrases', req, res, next);
            if (page === 'progress') return renderPage('team/translator/progress', req, res, next);
            if (page === 'notifications') {
                if (!await security.rateLimit(req, res, 'translator-notifications', 20, 60)) return;
                return res.json({ items: await store.listTranslatorNotifications(user.id) });
            }
            if (['glossary', 'messages', 'settings', 'help', 'notes', 'drafts', 'style-guide'].includes(page)) return renderPage('team/translator/' + page, req, res, next);
            if (page === 'tasks' || page === 'corrections') {
                req.translator.correctionsOnly = page === 'corrections';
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
                            if (phrase) req.translator.unsavedDraft = { workId, translation: String(req.body?.translation ?? '').slice(0, 4000) };
                            res.status(400);
                            return renderPage('team/translator/task', req, res, next);
                        }
                        const revision = String(req.body?.revision ?? '');
                        const expectedRevision = /^\d+$/.test(revision) ? Number(revision) : null;
                        if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== Number(phrase.revision_no)) {
                            req.translator.taskError = 'This translation changed since the editor was opened. Your unsaved text is shown for comparison. Review the current version before saving again.';
                            req.translator.unsavedDraft = { workId, translation: validated.value };
                            req.translator.conflict = true;
                            res.status(409);
                            return renderPage('team/translator/task', req, res, next);
                        }
                        const saved = await store.saveTranslationDraft({
                            translatorId: user.id, batchId: taskId, workId, translation: validated.value, actor: user.username, expectedRevision
                        });
                        if (!saved) {
                            const fresh = await store.getTranslationTaskForTranslator(user.id, taskId);
                            if (!fresh) return res.status(404).send('This task is no longer assigned to your account.');
                            req.translator.task = fresh;
                            req.translator.taskError = 'The phrase changed before saving. Your unsaved text is retained for review; check the current draft before retrying.';
                            req.translator.unsavedDraft = { workId, translation: validated.value };
                            req.translator.conflict = true;
                            res.status(409);
                            return renderPage('team/translator/task', req, res, next);
                        }
                        const nextId = Number(req.body?.nextPhrase);
                        const target = task.phrases.some(item => Number(item.id) === nextId && ['assigned','in_progress','changes_requested'].includes(item.status)) ? nextId : workId;
                        return res.redirect(303, '/team/translator/tasks/' + taskId + '?saved=1#phrase-' + target);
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
                            detail: 'Translator submitted ' + submitted.submitted + ' phrase(s) for review.'
                        });
                        return res.redirect(303, '/team/translator/tasks/' + taskId + '?submitted=1');
                    }
                    return res.status(400).send('Unsupported translation task action.');
                }
                return renderPage('team/translator/task', req, res, next);
            }
            if (page === 'account') {
                const token = security.parseCookies(req)[TRANSLATOR_COOKIE];
                req.translator.sessions = user.mustChange ? [] : await store.getPanelSessions('translator', user.username, token);
                return renderPage('team/translator/account', req, res, next);
            }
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
