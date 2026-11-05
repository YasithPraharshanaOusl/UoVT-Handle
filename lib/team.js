// Support team workspace (/team/support) and the student-facing chat API (/api/support/*).
// Registered once from server.js: registerTeam(app). Pages are plain server-rendered HTML (no build step).
import { randomBytes } from 'node:crypto';
import { escapeHtml } from './html.js';
import { isAdminAuthenticated } from './admin-auth.js';
import { createSupportStore, matchKnowledgeBase, verifyPassword, CATEGORIES } from './support-store.js';

const STAFF_COOKIE = 'staffSessionToken';
const STAFF_TTL = 8 * 3600;
const MAX_GUEST_CONVERSATIONS_PER_DAY = 3;
const MAX_STUDENT_CONVERSATIONS_PER_DAY = 10;
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const NO_MATCH_REPLY = 'I could not find an answer for that. Press "Talk to the support team" and a person will help you.';
const TEAM_HANDOFF_LIMIT = 2; // unanswered bot questions before a person is called automatically

const STATUS_LABEL = {
    bot: 'With bot', waiting_staff: 'Waiting for staff', open: 'Open', waiting_student: 'Waiting for student',
    escalated: 'Sent to admin', closed: 'Closed'
};
const toInt = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };

export function registerTeam(app) {
    const store = app.locals.portalStore;
    const security = app.locals.security;
    const support = createSupportStore(store);
    app.locals.supportStore = support;

    // ---------- who is asking? ----------
    async function getStudent(req) {
        const token = security.parseCookies(req).sessionToken;
        if (!token) return null;
        try { return await store.getSession(token, 'student'); } catch { return null; }
    }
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

    // ---------- student / guest chat API ----------
    const api = (path, method, handler) => app[method](`/api/support${path}`, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            await handler(req, res);
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'support-api' });
            if (!res.headersSent) res.status(503).json({ error: 'Support chat is temporarily unavailable.' });
        }
    });

    async function whoAmI(req, res) {
        const studentUsername = await getStudent(req);
        const guestKey = studentUsername ? null : security.identify(req, res).deviceHash;
        return { studentUsername, guestKey };
    }
    function publicMessage(message) {
        return { id: Number(message.id), from: message.sender_type, name: message.sender_name, text: message.body,
            at: message.created_at, rated: message.helpful ?? null, canRate: message.sender_type === 'bot' && message.kb_id != null && message.helpful == null };
    }

    api('/status', 'get', async (req, res) => {
        const settings = await support.getSettings();
        const studentUsername = await getStudent(req);
        res.json({ enabled: settings.chatEnabled, bot: settings.botEnabled && Boolean(studentUsername), signedIn: Boolean(studentUsername), greeting: settings.greeting });
    });

    api('/thread', 'get', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        if (!conversation) return res.json({ conversation: null, messages: [] });
        const after = toInt(req.query.after) || 0;
        const messages = await support.listMessages(conversation.id, { after });
        res.json({ conversation: { id: Number(conversation.id), status: conversation.status, label: STATUS_LABEL[conversation.status] }, messages: messages.map(publicMessage) });
    });

    api('/message', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-message', 20, 60)) return;
        const settings = await support.getSettings();
        if (!settings.chatEnabled) return res.status(503).json({ error: 'Support chat is switched off right now.' });
        const who = await whoAmI(req, res);
        const text = String(req.body?.text ?? '').trim();
        if (!text) return res.status(400).json({ error: 'Write a message first.' });

        let conversation = await support.findOpenConversation(who);
        if (!conversation) {
            const limit = who.studentUsername ? MAX_STUDENT_CONVERSATIONS_PER_DAY : MAX_GUEST_CONVERSATIONS_PER_DAY;
            if (await support.countRecentConversations(who) >= limit) {
                return res.status(429).json({ error: 'You have reached today\'s chat limit. Please try again tomorrow.' });
            }
            let contactEmail = null;
            if (!who.studentUsername) {
                contactEmail = String(req.body?.email ?? '').trim().slice(0, 254);
                if (!EMAIL_PATTERN.test(contactEmail)) return res.status(400).json({ error: 'Add a valid contact e-mail so the team can reach you.', needEmail: true });
            }
            const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'other';
            conversation = await support.createConversation({
                ...who, contactEmail, category, startWithBot: Boolean(who.studentUsername) && settings.botEnabled
            });
        }
        const stored = await support.addMessage(conversation.id, { senderType: who.studentUsername ? 'student' : 'guest', senderName: who.studentUsername, body: text });
        if (!stored) return res.status(429).json({ error: 'This chat is full. Please close it and start a new one.' });

        if (conversation.status === 'bot') {
            const kb = await support.listKb({ onlyEnabled: true });
            const hit = matchKnowledgeBase(text, kb);
            if (hit) {
                const answer = hit.link_url ? `${hit.answer}\n${hit.link_url}` : hit.answer;
                await support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body: answer, kbId: Number(hit.id) });
                await support.bumpKb(Number(hit.id), 'hits');
            } else {
                await support.recordMiss(text);
                const misses = await support.noteUnmatched(conversation.id);
                if (misses >= TEAM_HANDOFF_LIMIT) {
                    await support.setStatus(conversation.id, 'waiting_staff');
                    await support.addMessage(conversation.id, { senderType: 'system', body: 'I could not answer this, so I passed it to the support team. A person will reply here.' });
                } else {
                    await support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body: NO_MATCH_REPLY });
                }
            }
        } else if (conversation.status === 'waiting_student') {
            await support.setStatus(conversation.id, 'open', { assignTo: null });
        }
        res.json({ ok: true, conversationId: Number(conversation.id) });
    });

    api('/handoff', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-handoff', 10, 60)) return;
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        if (!conversation) return res.status(404).json({ error: 'Send a message first.' });
        if (conversation.status === 'bot') {
            await support.setStatus(conversation.id, 'waiting_staff');
            await support.addMessage(conversation.id, { senderType: 'system', body: 'You asked for a person. The support team has been told and will reply here.' });
        }
        res.json({ ok: true });
    });

    api('/rate', 'post', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        const messageId = toInt(req.body?.messageId);
        if (!conversation || !messageId) return res.status(400).json({ error: 'Nothing to rate.' });
        await support.rateMessage(Number(conversation.id), messageId, req.body?.helpful === true || req.body?.helpful === 'true' ? 1 : -1);
        res.json({ ok: true });
    });

    api('/close', 'post', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        if (conversation) await support.setStatus(conversation.id, 'closed');
        res.json({ ok: true });
    });

    // The old endpoint is kept so cached copies of the site script keep working.
    app.get('/api/support-status', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const settings = await support.getSettings();
            return res.json({ enabled: settings.chatEnabled || settings.botEnabled });
        } catch { return res.status(503).json({ enabled: false }); }
    });

    // ---------- /team hub + old address redirects ----------
    // /admin and /develop moved to /team/admin and /team/develop. Old bookmarks keep working.
    app.use((req, res, next) => {
        const match = req.path.match(/^\/(admin|develop)(\/.*)?$/);
        if (!match) return next();
        const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        return res.redirect(['GET', 'HEAD'].includes(req.method) ? 302 : 307, `/team/${match[1]}${match[2] || ''}${query}`);
    });
    app.get('/team', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const cards = [
            ['/team/admin/login', 'Admin', 'Students, resources, universities, site pages and settings.'],
            ['/team/develop/login', 'Developer', 'System health, database, security, audit and the SQL console.'],
            ['/team/support/login', 'Support', 'Chat inbox, bot answers and saved replies.']
        ];
        res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex, nofollow"><title>Team workspace</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet"></head>
<body><main class="admin-container team-container"><p class="admin-eyebrow">Team workspace</p><h1>Choose your workspace</h1>
<div class="team-hub">${cards.map(([href, title, text]) => `<a class="team-card team-hub-card" href="${href}"><h2>${title}</h2><p>${text}</p></a>`).join('')}</div>
<p><a href="/">← Back to the site</a></p></main></body></html>`);
    });

    // ---------- /team/support pages ----------
    const page = (title, staff, active, body, extraHead = '') => {
        const links = [['/team/support', 'inbox', 'Inbox'], ['/team/support/dashboard', 'dashboard', 'Dashboard'], ['/team/support/bot', 'bot', 'Bot & replies']];
        if (staff?.role === 'admin') links.push(['/team/support/handoffs', 'handoffs', 'From support'], ['/team/support/staff', 'staff', 'Staff']);
        else links.push(['/team/support/handoffs', 'handoffs', 'Escalations']);
        return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} - Support Team</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet"><link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/team.css" rel="stylesheet">${extraHead}<script src="/js/team-ui.js" defer></script></head>
<body><a class="team-skip" href="#main">Skip to content</a><header class="admin-topbar"><div class="admin-topbar-inner">
<a class="admin-brand" href="/team/support"><span class="admin-brand-mark" aria-hidden="true">S</span><span>Student Learning Space <small>Support Team</small></span></a>
${staff ? `<nav class="admin-topnav" aria-label="Support pages">${links.map(([href, id, label]) => `<a href="${href}"${id === active ? ' class="active" aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
<div class="admin-topbar-actions"><span class="team-who">${staff.name === staff.role ? escapeHtml(staff.role) : escapeHtml(staff.name) + ' · ' + escapeHtml(staff.role)}</span>
${staff.role === 'admin' ? '<a class="admin-view-site" href="/team/admin/dashboard">Admin</a>' : ''}
<form action="/team/support/logout" method="POST"><button class="admin-logout-button" type="submit">Log out</button></form></div>` : ''}
</div></header><main id="main" class="admin-container team-container">${body}</main></body></html>`;
    };
    const notice = (message, type = 'success') => message ? `<p class="admin-alert ${type}" role="${type === 'error' ? 'alert' : 'status'}">${escapeHtml(message)}</p>` : '';
    const ago = value => {
        const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
        if (seconds < 60) return 'just now';
        if (seconds < 3600) return Math.floor(seconds / 60) + ' min';
        if (seconds < 86400) return Math.floor(seconds / 3600) + ' h';
        return Math.floor(seconds / 86400) + ' d';
    };
    const iso = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : d.toISOString(); };
    const timeTag = value => `<time class="team-time" datetime="${iso(value)}" data-at="${iso(value)}" title="${escapeHtml(new Date(value).toUTCString())}">${ago(value)}</time>`;
    const duration = seconds => {
        seconds = Number(seconds) || 0;
        if (seconds < 90) return seconds + ' s';
        if (seconds < 5400) return Math.round(seconds / 60) + ' min';
        return (seconds / 3600).toFixed(1) + ' h';
    };

    // Wraps a staff page: auth, password-change gate, error handling, and a one-line flash message via query string.
    const staffRoute = (method, path, { roles = null, handler }) => app[method](`/team/support${path}`, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const staff = await getStaff(req);
            if (!staff) return res.redirect(303, '/team/support/login');
            if (staff.mustChange && path !== '/password') return res.redirect(303, '/team/support/password');
            if (roles && !roles.includes(staff.role)) return res.status(403).send(page('Not allowed', staff, '', '<h1>Not allowed</h1><p>Your role cannot open this page.</p>'));
            await support.ensure();
            return await handler(req, res, staff);
        } catch (error) {
            console.error('Team page error:', error);
            if (!res.headersSent) res.status(500).send('The support workspace is unavailable. Please try again later.');
        }
    });
    const back = (res, path, msg, type) => res.redirect(303, `${path}${path.includes('?') ? '&' : '?'}${type === 'error' ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
    const flashOf = req => notice(req.query.ok, 'success') + notice(req.query.err, 'error');

    // --- login / logout ---
    app.get('/team/support/login', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        if (await getStaff(req).catch(() => null)) return res.redirect(302, '/team/support');
        res.send(loginPage(''));
    });
    const loginPage = (error) => page('Sign in', null, '', `<section class="admin-auth-card team-login"><h1>Support team sign-in</h1>
        <p>For support staff and admins.</p>${notice(error, 'error')}
        <form method="POST" action="/team/support/login" class="admin-form" autocomplete="off">
            <label>Username<input name="username" required maxlength="60" autocomplete="username"></label>
            <label>Password<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label>
            <button class="admin-button" type="submit">Sign in</button></form>
        <p class="team-hint">New here? <a href="/team/support/signup">Request a support account</a>. An admin must approve it first.</p>
        <p class="team-hint">Admins can also use the <a href="/team/admin/login">admin sign-in</a> and then open Support team.</p></section>`);
    app.post('/team/support/login', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'staff-login', 30, 600)) return;
            const throttle = await security.checkThrottle(req, 'staff');
            if (throttle.blocked) {
                res.setHeader('Retry-After', String(throttle.retryAfter));
                return res.status(429).send(loginPage(`Too many failed attempts. Try again in ${security.describeWait(throttle.retryAfter)}.`));
            }
            const username = String(req.body?.username ?? '').slice(0, 60);
            const password = String(req.body?.password ?? '').slice(0, 200);
            const row = username ? await support.findStaff(username) : null;
            // Always do the hashing work so a wrong username takes as long as a wrong password.
            const dummy = { password_salt: '00'.repeat(16), password_hash: '00'.repeat(64) };
            const target = row || dummy;
            const valid = await verifyPassword(password, target.password_salt, target.password_hash);
            if (row && valid && row.approval === 'pending') {
                return res.status(403).send(loginPage('Your account is waiting for admin approval. You can sign in as soon as it is approved.'));
            }
            if (row && row.active && valid) {
                await security.recordSuccess(req, 'staff');
                const token = randomBytes(32).toString('base64url');
                await store.createSession(token, row.username, 'staff', STAFF_TTL, { userAgent: req.headers['user-agent'], ipHash: security.identify(req).deviceHash });
                await support.touchStaffLogin(row.id);
                await store.recordSecurityEvent({ eventType: 'staff_login', actor: row.username, deviceHash: security.identify(req).deviceHash, detail: `${row.role} signed in to the support workspace.` });
                res.setHeader('Set-Cookie', cookie(req, token, STAFF_TTL));
                return res.redirect(303, row.must_change_password ? '/team/support/password' : '/team/support');
            }
            const failure = await security.recordFailure(req, 'staff', { username: username || null, detail: 'Support staff sign-in failed.' });
            if (failure.deviceBlocked) return res.status(403).send('This device has been blocked after repeated failed attempts.');
            return res.status(401).send(loginPage('Username or password is incorrect.'));
        } catch (error) {
            console.error('Staff login error:', error);
            if (!res.headersSent) res.status(500).send(loginPage('Sign-in is unavailable. Please try again later.'));
        }
    });
    app.post('/team/support/logout', async (req, res) => {
        const token = security.parseCookies(req)[STAFF_COOKIE];
        if (token) await store.deleteSession(token, 'staff').catch(() => {});
        res.setHeader('Set-Cookie', cookie(req, '', 0));
        res.redirect(303, '/team/support/login');
    });

    // --- request a support account (needs admin approval) ---
    const signupForm = (message = '', values = {}) => page('Request an account', null, '', `<section class="admin-auth-card team-login"><h1>Request a support account</h1>
        <p>Fill this in and an admin will review it. You can sign in once it is approved.</p>${notice(message, 'error')}
        <form method="POST" action="/team/support/signup" class="admin-form" autocomplete="off">
            <label>Full name<input name="displayName" required maxlength="60" value="${escapeHtml(values.displayName || '')}" autocomplete="name"></label>
            <label>Username (letters, numbers, . _ -)<input name="username" required pattern="[A-Za-z0-9._-]{3,40}" maxlength="40" value="${escapeHtml(values.username || '')}" autocomplete="username"></label>
            <label>E-mail<input name="email" type="email" required maxlength="200" value="${escapeHtml(values.email || '')}" autocomplete="email"></label>
            <label>Password (10+ characters)<input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
            <label>Repeat password<input name="password2" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
            <div class="team-hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
            <button class="admin-button" type="submit">Send request</button></form>
        <p class="team-hint">Already approved? <a href="/team/support/login">Sign in</a></p></section>`);
    app.get('/team/support/signup', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (await getStaff(req).catch(() => null)) return res.redirect(302, '/team/support');
            res.send(signupForm());
        } catch { res.status(500).send('Sign-up is unavailable. Please try again later.'); }
    });
    app.post('/team/support/signup', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'staff-signup', 5, 3600)) return;
            const b = req.body || {};
            const done = () => res.send(page('Request sent', null, '', `<section class="admin-auth-card team-login"><h1>Request sent</h1>
                <p>Thank you. An admin will review your request. You can sign in after it is approved.</p><p><a href="/team/support/login">Back to sign-in</a></p></section>`));
            if (String(b.website ?? '').trim()) return done(); // hidden field: only bots fill it in
            const username = String(b.username ?? '').trim(), displayName = String(b.displayName ?? '').trim();
            const email = String(b.email ?? '').trim(), password = String(b.password ?? ''), password2 = String(b.password2 ?? '');
            const values = { username, displayName, email };
            if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || !displayName || displayName.length > 60) return res.status(400).send(signupForm('Check your name and username (3-40 letters, numbers, . _ -).', values));
            if (!EMAIL_PATTERN.test(email)) return res.status(400).send(signupForm('Enter a valid e-mail address.', values));
            if (password.length < 10 || password.length > 200) return res.status(400).send(signupForm('Use a password of at least 10 characters.', values));
            if (password !== password2) return res.status(400).send(signupForm('The two passwords do not match.', values));
            if (username.toLowerCase() === String(process.env.ADMIN_USERNAME || '').toLowerCase()) return res.status(400).send(signupForm('That username is not available.', values));
            const [settings, counts] = await Promise.all([support.getSettings(), support.countStaff()]);
            // Active accounts plus waiting requests count toward the limit, so the queue cannot grow without bound.
            if (counts.active + counts.pending >= settings.staffLimit) return res.status(409).send(signupForm('The support team is full right now. Please ask an admin.', values));
            const created = await support.createStaff({ username, displayName: displayName.slice(0, 60), email, role: 'support', password, pending: true }, 'self sign-up');
            if (!created) return res.status(409).send(signupForm('That username is not available.', values));
            await store.recordSecurityEvent({ eventType: 'staff_signup_requested', actor: username, deviceHash: security.identify(req).deviceHash, detail: 'Support account requested; waiting for admin approval.' });
            await store.createNotification({ audience: 'admin', kind: 'support_signup', severity: 'info', title: 'New support account request', message: `${displayName} (${username}) asked for a support account. Review it under Support team > Staff.`, dedupeKey: `staff-signup-${username.toLowerCase()}` }).catch(() => {});
            return done();
        } catch (error) {
            console.error('Staff sign-up error:', error);
            if (!res.headersSent) res.status(500).send(signupForm('Sign-up is unavailable. Please try again later.'));
        }
    });

    // --- own password ---
    staffRoute('get', '/password', { handler: async (req, res, staff) => {
        if (staff.role === 'admin' && !staff.id) return res.redirect(303, '/team/support');
        res.send(page('Change password', staff, '', `<section class="admin-auth-card team-login"><h1>Choose a new password</h1>${staff.mustChange ? '<p>Your account was created with a temporary password. Choose your own to continue.</p>' : ''}${flashOf(req)}
            <form method="POST" action="/team/support/password" class="admin-form"><label>New password (10+ characters)<input type="password" name="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
            <button class="admin-button" type="submit">Save password</button></form></section>`));
    } });
    staffRoute('post', '/password', { handler: async (req, res, staff) => {
        const password = String(req.body?.password ?? '');
        if (!staff.id) return res.redirect(303, '/team/support');
        if (password.length < 10 || password.length > 200) return back(res, '/team/support/password', 'Use at least 10 characters.', 'error');
        await support.setStaffPassword(staff.id, password, false);
        res.setHeader('Set-Cookie', cookie(req, '', 0));
        return res.redirect(303, '/team/support/login');
    } });

    // --- inbox ---
    const FILTERS = [['all', 'Needs attention'], ['mine', 'Mine'], ['unassigned', 'Unassigned'], ['waiting_student', 'Waiting for student'], ['escalated', 'Sent to admin'], ['bot', 'With bot'], ['closed', 'Closed']];
    staffRoute('get', '', { handler: async (req, res, staff) => {
        const filter = FILTERS.some(([id]) => id === req.query.f) ? req.query.f : 'all';
        const search = String(req.query.q ?? '').slice(0, 60);
        const rows = await support.listInbox({ filter, staffName: staff.name, search });
        const body = `<p class="admin-eyebrow">Support workspace</p><h1>Inbox</h1>${flashOf(req)}
        <nav class="team-filters" aria-label="Filter conversations">${FILTERS.map(([id, label]) => `<a href="/team/support?f=${id}"${id === filter ? ' class="active"' : ''}>${label}</a>`).join('')}</nav>
        <form class="team-search" method="GET" action="/team/support"><input type="hidden" name="f" value="${escapeHtml(filter)}"><input name="q" value="${escapeHtml(search)}" placeholder="Search subject or username" maxlength="60"><button class="admin-button" type="submit">Search</button></form>
        <div id="inboxList" data-count="${rows.filter(r => r.status === 'waiting_staff').length}">
        ${rows.length ? `<div class="admin-table-wrap"><table class="admin-table team-inbox-table"><thead><tr><th>Who</th><th>Topic</th><th>Status</th><th>Priority</th><th>Assigned</th><th>Waiting</th></tr></thead><tbody>
        ${rows.map(row => `<tr class="${row.status === 'waiting_staff' ? 'is-urgent' : ''}"><td data-label="Who">${row.student_username ? escapeHtml(row.student_username) : '<span class="team-chip guest">Guest</span> ' + escapeHtml(row.contact_email || '')}</td>
            <td data-label="Topic"><a href="/team/support/c/${row.id}">${escapeHtml(row.subject || '(no subject)')}</a><small class="team-preview">${escapeHtml(row.last_message || '')}</small></td>
            <td data-label="Status"><span class="team-chip s-${row.status}">${STATUS_LABEL[row.status]}</span></td><td data-label="Priority">${row.priority >= 70 ? '<strong>High</strong>' : row.priority >= 50 ? 'Normal' : 'Low'}</td>
            <td data-label="Assigned">${escapeHtml(row.assigned_staff || '—')}</td><td data-label="Waiting">${timeTag(row.last_message_at)}</td></tr>`).join('')}</tbody></table></div>`
            : '<p class="team-empty">Nothing here right now.</p>'}
        </div>
        <script src="/js/team-inbox.js" defer></script>`;
        res.send(page('Inbox', staff, 'inbox', body));
    } });

    // --- conversation ---
    staffRoute('get', '/c/:id', { handler: async (req, res, staff) => {
        const id = toInt(req.params.id);
        const conversation = await support.getConversation(id);
        if (!conversation) return res.status(404).send(page('Not found', staff, '', '<h1>Conversation not found</h1><p>It may have been removed after the retention period.</p>'));
        const [messages, canned] = await Promise.all([support.listMessages(id, { includeInternal: true, limit: 200 }), support.listCanned()]);
        const mine = conversation.assigned_staff === staff.name;
        const body = `<p class="admin-eyebrow"><a href="/team/support">← Inbox</a></p>
        <h1>${escapeHtml(conversation.subject || 'Conversation')}</h1>${flashOf(req)}
        <p class="team-meta"><span class="team-chip s-${conversation.status}" id="statusChip">${STATUS_LABEL[conversation.status]}</span>
          ${conversation.student_username ? 'Student <strong>' + escapeHtml(conversation.student_username) + '</strong>' : 'Guest · ' + escapeHtml(conversation.contact_email || 'no e-mail')}
          · topic ${escapeHtml(conversation.category)} · assigned ${escapeHtml(conversation.assigned_staff || 'nobody')}</p>
        <div class="team-thread" id="thread" data-id="${id}" data-last="${messages.length ? messages[messages.length - 1].id : 0}">${messages.map(m => bubble(m)).join('')}</div>
        <p class="team-empty" id="closedNote"${conversation.status === 'closed' ? '' : ' hidden'}>This conversation is closed.</p>
        ${conversation.status === 'closed' ? '' : `
        <form class="team-reply admin-form" id="replyForm" method="POST" action="/team/support/c/${id}/reply">
            ${canned.length ? `<label>Quick reply<select id="cannedPick"><option value="">Choose a saved reply…</option>${canned.map(c => `<option value="${escapeHtml(c.body)}">${escapeHtml(c.title)}</option>`).join('')}</select></label>` : ''}
            <label>Message<textarea name="body" id="replyBody" rows="4" maxlength="1000" required></textarea><small class="team-counter" id="replyCount" aria-live="off">0 / 1000 · Ctrl+Enter to send</small></label>
            <label class="team-check"><input type="checkbox" name="internal" value="1"> Internal note (the student cannot see it)</label>
            <div class="team-actions"><button class="admin-button" type="submit">Send</button></div></form>`}
        <div class="team-actions">
            ${mine ? '' : `<form method="POST" action="/team/support/c/${id}/assign"><button class="admin-button secondary" type="submit">Take this chat</button></form>`}
            ${conversation.status !== 'closed' ? `<form method="POST" action="/team/support/c/${id}/close" data-confirm="Close this conversation? The student will see that it was closed."><button class="admin-button secondary" type="submit">Close</button></form>` : `<form method="POST" action="/team/support/c/${id}/reopen"><button class="admin-button secondary" type="submit">Reopen</button></form>`}
        </div>
        ${conversation.status !== 'closed' && staff.role !== 'admin' ? `<details class="team-escalate"><summary>Send to admin</summary><form method="POST" action="/team/support/c/${id}/escalate" class="admin-form">
            <label>What does the admin need to do?<textarea name="note" rows="3" maxlength="800" required></textarea></label><button class="admin-button" type="submit">Send to admin</button></form></details>` : ''}
        <script src="/js/team-chat.js" defer></script>`;
        res.send(page('Conversation', staff, 'inbox', body));
    } });
    const bubble = m => `<div class="team-msg from-${m.sender_type}${m.is_internal ? ' internal' : ''}" data-id="${m.id}"><small>${m.is_internal ? 'Internal note · ' : ''}${escapeHtml(m.sender_name || m.sender_type)} · ${timeTag(m.created_at)}</small><p>${escapeHtml(m.body)}</p></div>`;

    staffRoute('get', '/c/:id/poll', { handler: async (req, res) => {
        const id = toInt(req.params.id);
        const conversation = await support.getConversation(id);
        if (!conversation) return res.status(404).json({ error: 'not found' });
        const messages = await support.listMessages(id, { after: toInt(req.query.after) || 0, includeInternal: true });
        res.json({ html: messages.map(bubble).join(''), last: messages.length ? Number(messages[messages.length - 1].id) : null, status: conversation.status, label: STATUS_LABEL[conversation.status] });
    } });
    staffRoute('post', '/c/:id/reply', { handler: async (req, res, staff) => {
        const id = toInt(req.params.id);
        const conversation = await support.getConversation(id);
        if (!conversation || conversation.status === 'closed') return back(res, '/team/support', 'That conversation is closed.', 'error');
        const internal = req.body?.internal === '1';
        const message = await support.addMessage(id, { senderType: internal ? 'system' : 'staff', senderName: staff.name, body: req.body?.body, isInternal: internal });
        if (!message) return back(res, `/team/support/c/${id}`, 'Write a message (max 1,000 characters).', 'error');
        if (!internal) await support.setStatus(id, 'waiting_student', { assignTo: conversation.assigned_staff || staff.name, firstResponse: true });
        else if (!conversation.assigned_staff) await support.assign(id, staff.name);
        if (req.get('x-requested-with') === 'fetch') return res.json({ ok: true });
        return back(res, `/team/support/c/${id}`, internal ? 'Note saved.' : 'Reply sent.');
    } });
    staffRoute('post', '/c/:id/assign', { handler: async (req, res, staff) => {
        const id = toInt(req.params.id);
        const conversation = await support.getConversation(id);
        if (!conversation) return back(res, '/team/support', 'Not found.', 'error');
        await support.assign(id, staff.name);
        if (conversation.status === 'waiting_staff') await support.setStatus(id, 'open', { firstResponse: false });
        return back(res, `/team/support/c/${id}`, 'You took this chat.');
    } });
    staffRoute('post', '/c/:id/close', { handler: async (req, res) => {
        const id = toInt(req.params.id);
        await support.addMessage(id, { senderType: 'system', body: 'This conversation was closed by the support team. You can start a new one any time.' });
        await support.setStatus(id, 'closed');
        return back(res, '/team/support', 'Conversation closed.');
    } });
    staffRoute('post', '/c/:id/reopen', { handler: async (req, res) => {
        const id = toInt(req.params.id);
        await support.setStatus(id, 'open');
        return back(res, `/team/support/c/${id}`, 'Reopened.');
    } });
    staffRoute('post', '/c/:id/escalate', { handler: async (req, res, staff) => {
        const id = toInt(req.params.id);
        const conversation = await support.getConversation(id);
        const note = String(req.body?.note ?? '').trim();
        if (!conversation || !note) return back(res, `/team/support/c/${id}`, 'Write a note for the admin.', 'error');
        await support.createHandoff({ conversationId: id, title: conversation.subject || 'Support escalation', body: note, createdBy: staff.name });
        await support.setStatus(id, 'escalated');
        await support.addMessage(id, { senderType: 'system', body: 'The support team passed your request to an admin. We will reply here as soon as there is an answer.' });
        await store.createNotification({ audience: 'admin', kind: 'support_escalation', severity: 'info', title: 'Support sent you a request', message: `${staff.name}: ${note.slice(0, 160)}`, dedupeKey: `handoff-${id}-${Date.now()}` }).catch(() => {});
        return back(res, '/team/support', 'Sent to the admin.');
    } });

    // --- escalations (support → admin) ---
    staffRoute('get', '/handoffs', { handler: async (req, res, staff) => {
        const status = ['open', 'answered', 'all'].includes(req.query.s) ? req.query.s : 'open';
        const rows = await support.listHandoffs(status);
        const body = `<p class="admin-eyebrow">Support → Admin</p><h1>${staff.role === 'admin' ? 'Requests from support' : 'Your escalations'}</h1>${flashOf(req)}
        <nav class="team-filters">${['open', 'answered', 'all'].map(s => `<a href="/team/support/handoffs?s=${s}"${s === status ? ' class="active"' : ''}>${s}</a>`).join('')}</nav>
        ${rows.length ? rows.map(row => `<article class="team-card"><h3>${escapeHtml(row.title)} <span class="team-chip">${escapeHtml(row.status)}</span></h3>
            <p><small>From ${escapeHtml(row.created_by)} · ${ago(row.created_at)} ago${row.conversation_id ? ` · <a href="/team/support/c/${row.conversation_id}">open chat</a>` : ''}</small></p>
            <p>${escapeHtml(row.body)}</p>
            ${row.status === 'answered' ? `<p class="team-answer"><strong>Answer (${escapeHtml(row.resolved_by || '')}):</strong> ${escapeHtml(row.resolution || '')}</p>` : staff.role === 'admin' ? `<form method="POST" action="/team/support/handoffs/${row.id}/answer" class="admin-form"><label>Your answer<textarea name="resolution" rows="3" maxlength="1000" required></textarea></label><button class="admin-button" type="submit">Answer and tell the student</button></form>` : ''}</article>`).join('')
            : '<p class="team-empty">No requests.</p>'}`;
        res.send(page('Escalations', staff, 'handoffs', body));
    } });
    staffRoute('post', '/handoffs/:id/answer', { roles: ['admin'], handler: async (req, res, staff) => {
        const resolved = await support.resolveHandoff(toInt(req.params.id), String(req.body?.resolution ?? '').trim(), staff.name);
        if (!resolved) return back(res, '/team/support/handoffs', 'Already answered or not found.', 'error');
        if (resolved.conversation_id) {
            await support.addMessage(resolved.conversation_id, { senderType: 'staff', senderName: 'Admin', body: String(req.body.resolution).trim() });
            await support.setStatus(resolved.conversation_id, 'open');
        }
        return back(res, '/team/support/handoffs', 'Answer sent.');
    } });

    // --- dashboard ---
    staffRoute('get', '/dashboard', { handler: async (req, res, staff) => {
        const s = await support.getStats();
        const stat = (label, value, hint = '') => `<article class="team-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong><small>${escapeHtml(hint)}</small></article>`;
        const rated = s.helpful + s.unhelpful;
        const body = `<p class="admin-eyebrow">Support workspace</p><h1>Dashboard</h1>
        <div class="team-stats">${stat('Needs attention', s.active, s.unassigned + ' unassigned')}${stat('Waiting for staff', s.waiting, 'oldest ' + duration(s.oldest_wait_s))}
        ${stat('Sent to admin', s.escalated, s.openHandoffs + ' open requests')}${stat('With the bot', s.with_bot, 'right now')}
        ${stat('Opened (7 days)', s.opened_7d, s.closed_7d + ' closed')}${stat('First reply time', duration(s.avg_first_response_s), 'average, last 7 days')}
        ${stat('Bot answers helpful', rated ? Math.round(s.helpful / rated * 100) + '%' : '—', rated + ' ratings')}${stat('Guests waiting', s.open_guests, 'contact-only chats')}</div>
        <section class="team-card"><h2>Questions the bot could not answer</h2>${s.misses.length ? `<ul>${s.misses.map(m => `<li>${escapeHtml(m.question)} <span class="team-chip">${m.times}×</span></li>`).join('')}</ul><p><small>Turn a common one into an answer on <a href="/team/support/bot">Bot & replies</a>.</small></p>` : '<p class="team-empty">None yet.</p>'}</section>`;
        res.send(page('Dashboard', staff, 'dashboard', body));
    } });

    // --- bot knowledge base, canned replies, settings ---
    staffRoute('get', '/bot', { handler: async (req, res, staff) => {
        const [kb, canned, settings] = await Promise.all([support.listKb(), support.listCanned(), support.getSettings()]);
        const editing = toInt(req.query.edit) ? kb.find(row => Number(row.id) === toInt(req.query.edit)) : null;
        const sel = (v, current) => v === current ? ' selected' : '';
        const body = `<p class="admin-eyebrow">Support workspace</p><h1>Bot & saved replies</h1>${flashOf(req)}
        <section class="team-card"><h2>Chat settings</h2><form method="POST" action="/team/support/bot/settings" class="admin-form">
            <label>Support chat<select name="chatEnabled"><option value="true"${sel('true', String(settings.chatEnabled))}>On</option><option value="false"${sel('false', String(settings.chatEnabled))}>Off</option></select></label>
            <label>Bot for signed-in students<select name="botEnabled"><option value="true"${sel('true', String(settings.botEnabled))}>On</option><option value="false"${sel('false', String(settings.botEnabled))}>Paused (students go straight to the team)</option></select></label>
            <label>Greeting<textarea name="greeting" rows="2" maxlength="400">${escapeHtml(settings.greeting)}</textarea></label>
            <button class="admin-button" type="submit">Save</button></form></section>
        <section class="team-card"><h2>${editing ? 'Edit answer' : 'Add an answer'}</h2><form method="POST" action="/team/support/bot/kb" class="admin-form">
            <input type="hidden" name="id" value="${editing ? editing.id : ''}">
            <label>Title<input name="title" required maxlength="120" value="${escapeHtml(editing?.title || '')}"></label>
            <label>Keywords (comma separated — English, Sinhala or Singlish)<textarea name="keywords" rows="2" required maxlength="600">${escapeHtml(editing?.keywords || '')}</textarea></label>
            <label>Answer<textarea name="answer" rows="3" required maxlength="800">${escapeHtml(editing?.answer || '')}</textarea></label>
            <label>Link (optional, / path or https://)<input name="linkUrl" maxlength="300" value="${escapeHtml(editing?.link_url || '')}"></label>
            <label class="team-check"><input type="checkbox" name="enabled" value="1"${editing && !editing.enabled ? '' : ' checked'}> Enabled</label>
            <button class="admin-button" type="submit">${editing ? 'Save changes' : 'Add answer'}</button></form></section>
        <section class="team-card"><h2>Bot answers (${kb.length})</h2><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Title</th><th>Used</th><th>Helpful</th><th>State</th><th></th></tr></thead><tbody>
        ${kb.map(row => `<tr><td>${escapeHtml(row.title)}<small class="team-preview">${escapeHtml(row.keywords.slice(0, 90))}</small></td><td>${row.hits}</td><td>${row.helpful}👍 ${row.unhelpful}👎</td><td>${row.enabled ? 'on' : 'off'}</td>
            <td><a href="/team/support/bot?edit=${row.id}">Edit</a> <form class="inline" method="POST" action="/team/support/bot/kb/${row.id}/delete" data-confirm="Delete this bot answer?"><button class="admin-button secondary" type="submit">Delete</button></form></td></tr>`).join('')}</tbody></table></div></section>
        <section class="team-card"><h2>Saved replies (${canned.length})</h2>
        <form method="POST" action="/team/support/bot/canned" class="admin-form"><label>Title<input name="title" required maxlength="80"></label><label>Text<textarea name="body" rows="2" required maxlength="800"></textarea></label><button class="admin-button" type="submit">Add saved reply</button></form>
        <ul class="team-list">${canned.map(c => `<li><strong>${escapeHtml(c.title)}</strong> — ${escapeHtml(c.body.slice(0, 100))}
            <form class="inline" method="POST" action="/team/support/bot/canned/${c.id}/delete" data-confirm="Delete this saved reply?"><button class="admin-button secondary" type="submit">Delete</button></form></li>`).join('')}</ul></section>`;
        res.send(page('Bot & replies', staff, 'bot', body));
    } });
    staffRoute('post', '/bot/settings', { handler: async (req, res, staff) => {
        await support.saveSettings({ chatEnabled: req.body?.chatEnabled === 'true', botEnabled: req.body?.botEnabled === 'true', greeting: String(req.body?.greeting ?? '') }, staff.name);
        await store.recordSecurityEvent({ eventType: 'support_settings_changed', actor: staff.name, detail: `Chat ${req.body?.chatEnabled === 'true' ? 'on' : 'off'}, bot ${req.body?.botEnabled === 'true' ? 'on' : 'paused'}.` });
        return back(res, '/team/support/bot', 'Settings saved.');
    } });
    staffRoute('post', '/bot/kb', { handler: async (req, res) => {
        const title = String(req.body?.title ?? '').trim(), keywords = String(req.body?.keywords ?? '').trim(), answer = String(req.body?.answer ?? '').trim();
        if (!title || !keywords || !answer) return back(res, '/team/support/bot', 'Fill in title, keywords and answer.', 'error');
        await support.saveKb({ id: toInt(req.body?.id), title: title.slice(0, 120), keywords: keywords.slice(0, 600), answer: answer.slice(0, 800), linkUrl: String(req.body?.linkUrl ?? '').trim() || null, enabled: req.body?.enabled === '1' });
        return back(res, '/team/support/bot', 'Answer saved.');
    } });
    staffRoute('post', '/bot/kb/:id/delete', { handler: async (req, res) => { await support.deleteKb(toInt(req.params.id)); return back(res, '/team/support/bot', 'Answer deleted.'); } });
    staffRoute('post', '/bot/canned', { handler: async (req, res) => {
        const title = String(req.body?.title ?? '').trim(), body = String(req.body?.body ?? '').trim();
        if (!title || !body) return back(res, '/team/support/bot', 'Fill in both fields.', 'error');
        await support.saveCanned({ title: title.slice(0, 80), body: body.slice(0, 800) });
        return back(res, '/team/support/bot', 'Saved reply added.');
    } });
    staffRoute('post', '/bot/canned/:id/delete', { handler: async (req, res) => { await support.deleteCanned(toInt(req.params.id)); return back(res, '/team/support/bot', 'Saved reply deleted.'); } });

    // --- staff accounts (admin only) ---
    const slotInfo = async () => {
        const [settings, counts] = await Promise.all([support.getSettings(), support.countStaff()]);
        return { limit: settings.staffLimit, used: counts.active, pending: counts.pending, free: settings.staffLimit - counts.active };
    };
    staffRoute('get', '/staff', { roles: ['admin'], handler: async (req, res, staff) => {
        const [rows, slots] = await Promise.all([support.listStaff(), slotInfo()]);
        const waiting = rows.filter(r => r.approval === 'pending');
        const members = rows.filter(r => r.approval !== 'pending');
        const state = r => r.active ? 'active' : 'disabled';
        const body = `<p class="admin-eyebrow">Admin</p><h1>Support staff</h1>${flashOf(req)}
        <section class="team-card"><h2>Account limit</h2>
            <p><strong>${slots.used} of ${slots.limit}</strong> support accounts in use${slots.pending ? ` · ${slots.pending} request${slots.pending === 1 ? '' : 's'} waiting` : ''}.${slots.free <= 0 ? ' <span class="team-chip s-waiting_staff">Full</span>' : ''}</p>
            <form method="POST" action="/team/support/staff/limit" class="admin-form team-inline-form">
                <label>Maximum support accounts (1-50, default 5)<input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
                <button class="admin-button" type="submit">Save limit</button></form>
            <p><small>Only active support accounts count. Admins are not counted. Lowering the limit never removes anyone; it only blocks new approvals and sign-ups.</small></p></section>
        ${waiting.length ? `<section class="team-card"><h2>Waiting for approval (${waiting.length})</h2><div class="admin-table-wrap"><table class="admin-table team-inbox-table"><thead><tr><th>Name</th><th>Username</th><th>E-mail</th><th>Asked</th><th></th></tr></thead><tbody>
        ${waiting.map(r => `<tr><td data-label="Name">${escapeHtml(r.display_name)}</td><td data-label="Username">${escapeHtml(r.username)}</td><td data-label="E-mail">${escapeHtml(r.email || '—')}</td><td data-label="Asked">${timeTag(r.created_at)}</td>
            <td><form class="inline" method="POST" action="/team/support/staff/${r.id}/approve"><button class="admin-button" type="submit"${slots.free <= 0 ? ' disabled title="Raise the limit first"' : ''}>Approve</button></form>
            <form class="inline" method="POST" action="/team/support/staff/${r.id}/reject" data-confirm="Reject and delete this request?"><button class="admin-button secondary" type="submit">Reject</button></form></td></tr>`).join('')}</tbody></table></div>
            ${slots.free <= 0 ? '<p><small>The team is full. Raise the limit above to approve more people.</small></p>' : ''}</section>` : ''}
        <section class="team-card"><h2>Add a staff member</h2><form method="POST" action="/team/support/staff" class="admin-form">
            <label>Username<input name="username" required pattern="[A-Za-z0-9._-]{3,40}" maxlength="40"></label>
            <label>Display name<input name="displayName" required maxlength="60"></label>
            <label>E-mail (optional)<input name="email" type="email" maxlength="200"></label>
            <label>Temporary password (10+ characters)<input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label>
            <button class="admin-button" type="submit">Create support account</button></form><p><small>They must choose their own password at first sign-in. Accounts created here have the support role only. People can also ask for an account themselves at <a href="/team/support/signup">/team/support/signup</a>.</small></p></section>
        ${members.length ? '' : '<p class="team-empty">No support staff yet. Add the first one above.</p>'}
        <div class="admin-table-wrap"${members.length ? '' : ' hidden'}><table class="admin-table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Last sign-in</th><th>State</th><th></th></tr></thead><tbody>
        ${members.map(r => `<tr><td>${escapeHtml(r.display_name)}</td><td>${escapeHtml(r.username)}</td><td>${escapeHtml(r.role)}</td><td>${r.last_login_at ? ago(r.last_login_at) + ' ago' : 'never'}</td><td>${state(r)}</td>
            <td><form class="inline" method="POST" action="/team/support/staff/${r.id}/${r.active ? 'disable' : 'enable'}"${r.active ? ' data-confirm="Disable this account? They will be signed out."' : ''}><button class="admin-button secondary" type="submit">${r.active ? 'Disable' : 'Enable'}</button></form></td></tr>`).join('')}</tbody></table></div>`;
        res.send(page('Staff', staff, 'staff', body));
    } });
    staffRoute('post', '/staff/limit', { roles: ['admin'], handler: async (req, res, staff) => {
        const n = Number(req.body?.limit);
        if (!Number.isInteger(n) || n < 1 || n > 50) return back(res, '/team/support/staff', 'Enter a whole number from 1 to 50.', 'error');
        await support.saveSettings({ staffLimit: n }, staff.name);
        await store.recordSecurityEvent({ eventType: 'support_staff_limit_changed', actor: staff.name, detail: `Support account limit set to ${n}.` });
        return back(res, '/team/support/staff', `Limit saved: ${n} support accounts.`);
    } });
    staffRoute('post', '/staff/:id/approve', { roles: ['admin'], handler: async (req, res, staff) => {
        if ((await slotInfo()).free <= 0) return back(res, '/team/support/staff', 'The team is full. Raise the limit first.', 'error');
        const approved = await support.approveStaff(toInt(req.params.id));
        if (!approved) return back(res, '/team/support/staff', 'That request was already handled.', 'error');
        await store.recordSecurityEvent({ eventType: 'staff_approved', actor: staff.name, subject: approved.username, detail: 'Support account approved.' });
        return back(res, '/team/support/staff', `${approved.username} approved. They can sign in now.`);
    } });
    staffRoute('post', '/staff/:id/reject', { roles: ['admin'], handler: async (req, res, staff) => {
        const rejected = await support.rejectStaff(toInt(req.params.id));
        if (!rejected) return back(res, '/team/support/staff', 'That request was already handled.', 'error');
        await store.recordSecurityEvent({ eventType: 'staff_rejected', actor: staff.name, subject: rejected.username, detail: 'Support account request rejected.' });
        return back(res, '/team/support/staff', 'Request rejected and removed.');
    } });
    staffRoute('post', '/staff', { roles: ['admin'], handler: async (req, res, staff) => {
        const username = String(req.body?.username ?? '').trim(), displayName = String(req.body?.displayName ?? '').trim(), password = String(req.body?.password ?? '');
        const email = String(req.body?.email ?? '').trim();
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || !displayName || password.length < 10) return back(res, '/team/support/staff', 'Check the username, name and password (10+ characters).', 'error');
        if (email && !EMAIL_PATTERN.test(email)) return back(res, '/team/support/staff', 'That e-mail looks wrong.', 'error');
        if (username.toLowerCase() === String(process.env.ADMIN_USERNAME || '').toLowerCase()) return back(res, '/team/support/staff', 'That username is reserved.', 'error');
        if ((await slotInfo()).free <= 0) return back(res, '/team/support/staff', 'The support team is full. Raise the limit first.', 'error');
        const created = await support.createStaff({ username, displayName: displayName.slice(0, 60), email: email || null, role: 'support', password }, staff.name);
        if (!created) return back(res, '/team/support/staff', 'That username is already taken.', 'error');
        await store.recordSecurityEvent({ eventType: 'staff_created', actor: staff.name, subject: username, detail: 'Support staff account created.' });
        return back(res, '/team/support/staff', 'Account created.');
    } });
    for (const [action, active] of [['disable', false], ['enable', true]]) {
        staffRoute('post', `/staff/:id/${action}`, { roles: ['admin'], handler: async (req, res, staff) => {
            if (active && (await slotInfo()).free <= 0) return back(res, '/team/support/staff', 'The support team is full. Raise the limit first.', 'error');
            await support.setStaffActive(toInt(req.params.id), active);
            await store.recordSecurityEvent({ eventType: 'staff_' + action + 'd', actor: staff.name, detail: `Staff account ${action}d.` });
            return back(res, '/team/support/staff', active ? 'Account enabled.' : 'Account disabled and signed out.');
        } });
    }
}
