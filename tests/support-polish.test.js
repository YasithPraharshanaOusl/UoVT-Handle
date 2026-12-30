// Regression tests for the support chat polish pass: suggestion chips, error recovery, API guards,
// staff panel result checks, handoff detail lookup, and the database/store guards.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerSupportApi } from '../api/support.js';
import { createSupportStore } from '../lib/support-store.js';
import { matchKnowledgeBase, computePriority } from '../lib/support-chat-rules.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function loadPage(file) {
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `polish-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; } finally { fs.rmSync(tmp, { force: true }); }
}

function makeResponse() {
    return {
        code: 200, body: '', headers: {},
        redirect(code, location) { this.code = code; this.location = location; return this; },
        status(code) { this.code = code; return this; },
        send(value) { this.body = value; return this; },
        json(value) { this.body = value; return this; },
        set(name, value) { this.headers[name] = value; return this; },
        setHeader(key, value) { this.headers[key] = value; return this; }
    };
}

function apiHarness({ support, session = 'kasun', chatBlock = null, rateLimited = false } = {}) {
    const handlers = new Map();
    const calls = { rateLimit: [] };
    const store = {
        async getSession(token) { return token && session ? session : null; },
        async getStudentChatBlock() { return chatBlock; }
    };
    const security = {
        parseCookies(req) {
            const match = /studentToken=([^;]+)/.exec(req.headers?.cookie || '');
            return match ? { sessionToken: match[1] } : {};
        },
        async rateLimit(req, res, name, limit, windowSeconds) {
            calls.rateLimit.push([name, limit, windowSeconds]);
            if (rateLimited) { res.status(429).json({ error: 'Too many requests.' }); return false; }
            return true;
        },
        identify() { return { deviceHash: 'guest-hash' }; }
    };
    const app = {
        locals: {
            portalStore: store, security, supportStore: support,
            runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(pathName, handler) { handlers.set(`GET ${pathName}`, handler); },
        post(pathName, handler) { handlers.set(`POST ${pathName}`, handler); }
    };
    registerSupportApi(app);
    async function request(method, pathName, { body = {}, query = {}, cookie = 'studentToken=student-token' } = {}) {
        const res = makeResponse();
        const handler = handlers.get(`${method} ${pathName}`);
        assert.ok(handler, `route ${method} ${pathName}`);
        await handler({ method, path: pathName, body, query, headers: { cookie } }, res);
        return res;
    }
    return { request, calls };
}

// ---------- bot matching ----------
test('a suggested question title always finds its answer, even when the admin keywords differ', () => {
    const entries = [
        { id: 1, title: 'Library opening hours', keywords: 'open time, closes', answer: '9am to 5pm', enabled: true },
        { id: 2, title: 'Past papers', keywords: 'pastpaper', answer: 'Hidden', enabled: false }
    ];
    assert.equal(matchKnowledgeBase('Library opening hours', entries)?.id, 1);
    assert.equal(matchKnowledgeBase('what are the open time please', entries)?.id, 1);
    assert.equal(matchKnowledgeBase('past papers', entries), null, 'a disabled answer stays hidden');
    assert.equal(matchKnowledgeBase('completely unrelated', entries), null);
});

// ---------- /status suggestions and pause state ----------
test('status sends the enabled answer titles as quick questions (most used first, at most six), only for a signed-in student using the bot', async () => {
    const settings = { chatEnabled: true, chatPausedUntil: null, botEnabled: true, greeting: 'Hi' };
    const kb = [
        { id: 1, title: '  Reset my password  ', enabled: true },
        { id: 2, title: 'Past papers', enabled: true },
        { id: 3, title: '', enabled: true },
        { id: 4, title: 'Lecture notes', enabled: true },
        { id: 5, title: 'Account locked', enabled: true, hits: 9 },
        { id: 6, title: 'Fifth one', enabled: true },
        { id: 7, title: 'Sixth one', enabled: true },
        { id: 8, title: 'Seventh one', enabled: true }
    ];
    let asked = null;
    const support = {
        async getSettings() { return settings; },
        async listKb(options) { asked = options; return kb; }
    };
    const harness = apiHarness({ support });
    const student = await harness.request('GET', '/api/support/status');
    assert.equal(student.code, 200);
    assert.equal(student.body.enabled, true);
    assert.equal(student.body.bot, true);
    assert.equal(student.body.signedIn, true);
    assert.deepEqual(asked, { onlyEnabled: true });
    assert.deepEqual(student.body.quick, ['Account locked', 'Reset my password', 'Past papers', 'Lecture notes', 'Fifth one', 'Sixth one'], 'most used first, blank titles dropped, six at most');

    const guest = await harness.request('GET', '/api/support/status', { cookie: '' });
    assert.equal(guest.body.bot, false);
    assert.deepEqual(guest.body.quick, []);
});

test('status keeps the pause end time when chat is paused by an admin', async () => {
    const pausedUntil = new Date(Date.now() + 3600000).toISOString();
    const support = {
        async getSettings() { return { chatEnabled: false, chatPausedUntil: pausedUntil, botEnabled: false, greeting: 'Hi' }; },
        async listKb() { return []; }
    };
    const result = await apiHarness({ support }).request('GET', '/api/support/status');
    assert.equal(result.body.enabled, false);
    assert.equal(result.body.pausedUntil, pausedUntil);
    assert.equal(result.body.chatBlocked, false);
});

// ---------- /message ----------
test('a knowledge-base answer resets the unmatched count and a suggested title reaches its answer', async () => {
    const calls = { added: [], bumps: [], resets: [], misses: 0 };
    const conversation = { id: 15, status: 'bot', unmatched_count: 2 };
    const support = {
        async getSettings() { return { chatEnabled: true, botEnabled: true }; },
        async checkSpam() { return { allowed: true }; },
        async findOpenConversation() { return conversation; },
        async listKb() { return [{ id: 7, title: 'Library opening hours', keywords: 'open time', answer: '9am to 5pm', link_url: '/contact', enabled: true }]; },
        async addMessage(id, message) { calls.added.push({ id, message }); return { id: 70 + calls.added.length }; },
        async bumpKb(id, field) { calls.bumps.push([id, field]); },
        async resetUnmatched(id) { calls.resets.push(id); return true; },
        async recordMiss() { calls.misses++; },
        async noteUnmatched() { calls.misses++; return 0; }
    };
    const result = await apiHarness({ support }).request('POST', '/api/support/message', { body: { text: 'Library opening hours' } });
    assert.equal(result.code, 200);
    assert.deepEqual(result.body, { ok: true, conversationId: 15 });
    assert.deepEqual(calls.bumps, [[7, 'hits']]);
    assert.deepEqual(calls.resets, [15]);
    assert.equal(calls.misses, 0);
    const botMessage = calls.added.find(item => item.message.senderType === 'bot');
    assert.equal(botMessage.message.kbId, 7);
    assert.match(botMessage.message.body, /9am to 5pm\n\/contact/);

    // A chat that never missed does not pay for a database write on every bot answer.
    conversation.unmatched_count = 0;
    await apiHarness({ support }).request('POST', '/api/support/message', { body: { text: 'Library opening hours' } });
    assert.deepEqual(calls.resets, [15]);
});

// ---------- /rate ----------
test('rating a bot answer twice is refused with 409 and never bumps the knowledge base twice', async () => {
    let rated = 0;
    let readOptions = null;
    const support = {
        async findOpenConversation() { return { id: 9, status: 'open' }; },
        async listMessages(id, options) {
            assert.equal(id, 9);
            readOptions = options;
            return [{ id: 44, sender_type: 'bot', helpful: 1 }, { id: 45, sender_type: 'bot', helpful: null }];
        },
        async rateMessage() { rated++; return true; }
    };
    const harness = apiHarness({ support });
    const again = await harness.request('POST', '/api/support/rate', { body: { messageId: 44, helpful: false } });
    assert.equal(again.code, 409);
    assert.equal(again.body.error, 'This answer was already rated.');
    assert.equal(rated, 0);
    assert.deepEqual(readOptions, { limit: 200, latest: true });
    assert.deepEqual(harness.calls.rateLimit, [['support-rating', 10, 60]]);

    const fresh = await harness.request('POST', '/api/support/rate', { body: { messageId: 45, helpful: true } });
    assert.equal(fresh.code, 200);
    assert.deepEqual(fresh.body, { ok: true });
    assert.equal(rated, 1);
});

test('rating refuses a message the backend cannot record', async () => {
    const support = {
        async findOpenConversation() { return null; },
        async findLatestConversation() { return { id: 9, status: 'closed' }; },
        async listMessages() { return [{ id: 44, sender_type: 'bot', helpful: null }]; },
        async rateMessage() { return false; }
    };
    const result = await apiHarness({ support }).request('POST', '/api/support/rate', { body: { messageId: 44, helpful: true } });
    assert.equal(result.code, 409);
    assert.equal(result.body.error, 'This answer cannot be rated.');
});

// ---------- /handoff ----------
test('a student handoff looks at the newest messages and passes the latest student text to the ticket', async () => {
    let readOptions = null;
    let ticket = null;
    const statuses = [];
    const messages = [];
    const support = {
        async findOpenConversation() { return { id: 23, status: 'bot', subject: 'Old subject' }; },
        async listMessages(id, options) { assert.equal(id, 23); readOptions = options; return [
            { sender_type: 'student', body: 'older question' },
            { sender_type: 'bot', body: 'an answer' },
            { sender_type: 'student', body: 'newest question' }
        ]; },
        async createStudentEscalation(input) { ticket = input; return 91; },
        async setStatus(id, status) { statuses.push([id, status]); },
        async addMessage(id, message) { messages.push([id, message]); }
    };
    const result = await apiHarness({ support }).request('POST', '/api/support/handoff');
    assert.equal(result.code, 200);
    assert.deepEqual(readOptions, { limit: 200, latest: true });
    assert.equal(ticket.reason, 'newest question');
    assert.deepEqual(statuses, [[23, 'waiting_staff']]);
    assert.equal(messages.length, 1);
});

// ---------- inbox error wording ----------
test('inbox database errors name the real backend, not MongoDB when MongoDB is not in use', async () => {
    const handler = await loadPage('pages/team/support/index.jsx');
    let logged;
    const response = makeResponse();
    await handler({
        query: {}, path: '/team/support',
        team: {
            staff: { name: 'Support admin', role: 'admin' },
            support: { kind: 'postgres', async listInbox() { throw new Error('ECONNREFUSED 127.0.0.1:5432'); } }
        },
        app: { locals: { runtimeMonitor: { recordError(error, context) { logged = { error, context }; } } } }
    }, response);
    assert.equal(response.code, 503);
    assert.match(response.body, /Check the database connection and network access/);
    assert.doesNotMatch(response.body, /MongoDB/);
    assert.equal(logged.context.kind, 'support-inbox');
});

// ---------- bot settings page ----------
test('saving bot settings while paused keeps the pause unless an explicit switch value changes it', async () => {
    const handler = await loadPage('pages/team/support/bot.jsx');
    const saved = [];
    const events = [];
    let settings = { botEnabled: true, chatSwitchedOff: false, chatPausedUntil: '2099-01-01T00:00:00.000Z', chatEnabled: false };
    const support = {
        async getSettings() { return settings; },
        async saveSettings(values) { saved.push(values); return true; }
    };
    const store = { async recordSecurityEvent(event) { events.push(event); return true; } };
    const makeReq = body => ({
        method: 'POST', query: {}, body, team: {
            staff: { name: 'Admin', role: 'admin' }, support, store, rest: ['settings'],
            allow() { return true; }
        }
    });

    let res = makeResponse();
    await handler(makeReq({ chatEnabled: 'paused', botEnabled: 'true', greeting: 'Hello' }), res);
    assert.equal(res.code, 303);
    assert.deepEqual(saved.at(-1), { botEnabled: true, greeting: 'Hello', supportHoursEnabled: false, supportHoursStart: '08:00', supportHoursEnd: '17:00', supportHoursTimezone: 'Asia/Colombo', supportHoursDays: '1,2,3,4,5', supportOfflineMessage: '' });
    assert.match(events.at(-1).detail, /Chat paused, bot on/);

    res = makeResponse();
    await handler(makeReq({ chatEnabled: 'true', botEnabled: 'true', greeting: 'Hello' }), res);
    assert.deepEqual(saved.at(-1), { chatEnabled: true, chatPausedUntil: null, botEnabled: true, greeting: 'Hello', supportHoursEnabled: false, supportHoursStart: '08:00', supportHoursEnd: '17:00', supportHoursTimezone: 'Asia/Colombo', supportHoursDays: '1,2,3,4,5', supportOfflineMessage: '' });
    assert.match(events.at(-1).detail, /Chat on, bot on/);
});

test('support agents can manage bot answers while only admins can change global settings', async () => {
    const handler = await loadPage('pages/team/support/bot.jsx');
    let allowed = false;
    const allowedCalls = [];
    const saved = [];
    const support = {
        async getSettings() { return { botEnabled: true, chatSwitchedOff: false, chatPausedUntil: null, chatEnabled: true, greeting: 'Hi' }; },
        async listKb() { return []; },
        async listCanned() { return []; },
        async saveKb(values) { saved.push(values); return true; },
        async saveSettings() { saved.push('settings'); return true; },
        async saveCanned() { saved.push('canned'); return true; }
    };
    const team = { staff: { name: 'Maya', role: 'support' }, support, store: { async recordSecurityEvent() {} }, allow(res, permission) { allowedCalls.push(permission); if (!allowed) { res.status(403).send('Forbidden'); return false; } return true; } };
    const page = makeResponse();
    await handler({ method: 'GET', query: {}, team: { ...team, rest: [] } }, page);
    assert.equal(page.code, 200);
    assert.match(page.body, /Only an admin can change these settings/);
    assert.doesNotMatch(page.body, /action="\/team\/support\/bot\/settings"/);

    for (const [rest, body] of [
        [['settings'], { chatEnabled: 'false', botEnabled: 'true', greeting: 'x' }],
        [['kb'], { title: 'T', keywords: 'k', answer: 'A' }],
        [['canned'], { title: 'T', body: 'B' }]
    ]) {
        const res = makeResponse();
        await handler({ method: 'POST', query: {}, body, team: { ...team, rest } }, res);
        assert.equal(res.code, 403);
    }
    assert.deepEqual(allowedCalls, ['support.bot.configure', 'support.bot.manage', 'support.bot.manage']);
    assert.deepEqual(saved, []);

    allowed = true;
    const adminTeam = { ...team, allow: (res, permission) => { allowedCalls.push(permission); return true; } };
    for (const linkUrl of ['javascript:alert(1)', '//evil.example/path', 'http://example.com']) {
        const res = makeResponse();
        await handler({ method: 'POST', query: {}, body: { title: 'T', keywords: 'k', answer: 'A', linkUrl }, team: { ...adminTeam, rest: ['kb'] } }, res);
        assert.equal(res.code, 303);
        assert.match(res.location, /err=The%20link%20must%20start/);
    }
    for (const linkUrl of ['/account/settings', 'https://example.com/guide']) {
        const res = makeResponse();
        await handler({ method: 'POST', query: {}, body: { title: 'T', keywords: 'k', answer: 'A', linkUrl, enabled: '1' }, team: { ...adminTeam, rest: ['kb'] } }, res);
        assert.equal(res.code, 303);
        assert.match(res.location, /ok=Answer%20saved/);
        assert.equal(saved.at(-1).linkUrl, linkUrl);
    }
});

// ---------- staff pages ----------
test('a failed staff enable/disable does not record a security event; removed accounts are shown without an enable button', async () => {
    const handler = await loadPage('pages/team/support/staff.jsx');
    const events = [];
    let changedResult = false;
    const support = {
        async getSettings() { return { staffLimit: 5 }; },
        async countStaff() { return { active: 1, pending: 1 }; },
        async listStaff() { return [
            { id: 9, username: 'new-agent', display_name: 'New Agent', email: 'new@example.com', role: 'support', active: false, approval: 'pending', created_at: new Date().toISOString(), last_login_at: null },
            { id: 5, username: 'maya', display_name: 'Maya', role: 'support', active: true, approval: 'approved', last_login_at: null },
            { id: 6, username: 'ruwan', display_name: 'Ruwan', role: 'support', active: false, approval: 'approved', removed_at: '2026-01-01T00:00:00.000Z', last_login_at: null },
            { id: 7, username: 'blocked', display_name: 'Blocked', role: 'support', active: false, approval: 'approved', blocked_permanent: true, last_login_at: null },
            { id: 8, username: 'boss', display_name: 'Boss', role: 'admin', active: true, approval: 'approved', last_login_at: '2026-01-01T00:00:00.000Z' }
        ]; },
        async listStaffPage({ page = 1, pageSize = 25, search = '', status = 'all' } = {}) {
            let rows = (await this.listStaff()).filter(row => row.approval !== 'pending');
            const allCount = rows.length;
            const term = String(search || '').trim().toLowerCase();
            if (term) rows = rows.filter(row => [row.username, row.display_name, row.role].some(value => String(value || '').toLowerCase().includes(term)));
            if (status === 'active') rows = rows.filter(row => row.active && !row.removed_at && !row.blocked_permanent && !(row.blocked_until && Date.parse(row.blocked_until) > Date.now()));
            if (status === 'disabled') rows = rows.filter(row => !row.active && !row.removed_at && !row.blocked_permanent && !(row.blocked_until && Date.parse(row.blocked_until) > Date.now()));
            if (status === 'blocked') rows = rows.filter(row => row.blocked_permanent || (row.blocked_until && Date.parse(row.blocked_until) > Date.now()));
            if (status === 'removed') rows = rows.filter(row => row.removed_at);
            const total = rows.length;
            return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), statusCounts: { total_all: allCount, active: 1, disabled: 0, blocked: 1, removed: 1 } };
        },
        async setStaffActive() { return changedResult; }
    };
    const store = { async recordSecurityEvent(event) { events.push(event); return true; } };
    const baseTeam = { staff: { name: 'Boss', role: 'admin' }, support, store, allow() { return true; } };

    for (const action of ['disable', 'enable']) {
        const res = makeResponse();
        await handler({ method: 'POST', query: {}, body: {}, team: { ...baseTeam, rest: ['5', action] } }, res);
        assert.equal(res.code, 303);
        assert.match(res.location, /err=/);
        assert.equal(events.length, 0);
    }

    const page = makeResponse();
    await handler({ method: 'GET', query: {}, team: { ...baseTeam, rest: [] } }, page);
    assert.equal(page.code, 200);
    assert.match(page.body, /\/team\/support\/staff\/5\/disable/);
    assert.match(page.body, /team-staff-status is-removed/);
    assert.ok(page.body.includes('>Removed</span>'));
    assert.match(page.body, /team-staff-status is-blocked/);
    assert.ok(page.body.includes('>Blocked</span>'));
    assert.match(page.body, /class="team-staff-directory-table"/);
    assert.equal((page.body.match(/class="team-staff-directory-row"/g) || []).length, 4);
    assert.match(page.body, /Pending Approval Requests/);
    assert.match(page.body, /new-agent/);
    assert.match(page.body, /class="team-staff-security-grid"/);
    assert.match(page.body, /name="confirmErase"[^>]*pattern="ERASE"/);
    assert.doesNotMatch(page.body, /<table class="admin-table"><caption class="admin-sr-only">Support staff/);
    assert.match(page.body, /\/team\/support\/staff\/6\/restore/);
    assert.match(page.body, /\/team\/support\/staff\/7\/unblock/);
    assert.doesNotMatch(page.body, /\/team\/support\/staff\/6\/enable/);
    assert.doesNotMatch(page.body, /\/team\/support\/staff\/7\/enable/);
    assert.match(page.body, /manage in the admin panel/);

    const filteredPage = makeResponse();
    await handler({ method: 'GET', query: { q: 'mAyA', status: 'active', sort: 'name' }, team: { ...baseTeam, rest: [] } }, filteredPage);
    assert.equal(filteredPage.code, 200);
    assert.match(filteredPage.body, /Showing <strong>1–1<\/strong> of <strong>1<\/strong> team members/);
    assert.equal((filteredPage.body.match(/class="team-staff-directory-row"/g) || []).length, 1, 'search and status filters narrow the directory');
    assert.match(filteredPage.body, /@maya/);
    assert.doesNotMatch(filteredPage.body, /@ruwan|@blocked|@boss/);
    assert.match(filteredPage.body, /name="status" value="active"/);
    assert.match(filteredPage.body, /value="name" selected/);
    assert.match(filteredPage.body, /team-staff-filter-chip is-active is-selected/);
});

function adminStore() {
    const events = [];
    const store = {
        async initialize() {},
        async recordSecurityEvent(event) { events.push(event); return true; },
        async getSession(token, type) { return token === 'good' && type === 'admin' ? 'boss' : null; },
        staffCredentials: { async currentUsername() { return 'boss'; }, async mustChange() { return false; } }
    };
    return { store, events };
}

test('admin support-staff handles a missing action result and only records successful changes', async () => {
    const handler = await loadPage('pages/team/admin/support-staff.jsx');
    const { store, events } = adminStore();
    const results = [];
    const support = {
        async getSettings() { return { staffLimit: 5 }; },
        async countStaff() { return { active: 1, pending: 0 }; },
        async setStaffState() { return results.shift(); },
        async setStaffActive() { return results.shift(); }
    };
    const call = body => handler({
        method: 'POST', body, query: {}, id: 'req-1',
        headers: { cookie: 'adminSessionToken=good' },
        app: { locals: { portalStore: store, supportStore: support } }
    }, makeResponse());

    results.push(undefined);
    let res = await call({ action: 'disable', id: '5' });
    assert.equal(res.code, 303);
    assert.match(res.location, /err=Could%20not%20disable%20that%20staff%20account/);
    assert.equal(events.length, 0);

    results.push({ ok: false, error: 'Cannot remove the last admin.' });
    res = await call({ action: 'disable', id: '5' });
    assert.match(res.location, /err=Cannot%20remove%20the%20last%20admin/);
    assert.equal(events.length, 0);

    results.push({ ok: true, username: 'maya' });
    res = await call({ action: 'disable', id: '5' });
    assert.match(res.location, /ok=Account%20disabled/);
    assert.equal(events.at(-1).eventType, 'staff_disabled');

    results.push(false);
    res = await call({ action: 'enable', id: '5' });
    assert.match(res.location, /err=That%20account%20could%20not%20be%20enabled/);
    assert.equal(events.length, 1);

    results.push(true);
    res = await call({ action: 'enable', id: '5' });
    assert.match(res.location, /ok=Account%20enabled/);
    assert.equal(events.at(-1).eventType, 'staff_enabled');
});

// ---------- handoffs ----------
test('handoff detail reads the request with getHandoff and answering clears the bot unmatched count', async () => {
    const handler = await loadPage('pages/team/support/handoffs.jsx');
    let listCalled = 0;
    const calls = [];
    const detail = {
        id: 12, kind: 'student_to_support', status: 'open', title: 'Broken link', body: 'Please check.',
        created_at: new Date().toISOString(), conversation_id: 7, created_by: 'kasun', student_username: 'kasun',
        contact_email: 'kasun@example.test', category: 'resources',
        messages: [{ sender: 'Maya', role: 'support', body: 'Internal note visible here', created_at: new Date().toISOString() }]
    };
    const support = {
        async getHandoff(id) { calls.push(['getHandoff', id]); return detail; },
        async listHandoffs() { listCalled++; return []; },
        async resolveHandoff(id, answer, by) { calls.push(['resolve', id, answer, by]); return { id, conversation_id: 7 }; },
        async addMessage(id, message) { calls.push(['chat', id, message]); },
        async setStatus(id, status) { calls.push(['status', id, status]); },
        async resetUnmatched(id) { calls.push(['reset', id]); return true; }
    };
    const team = { staff: { name: 'Boss', role: 'admin' }, support, allow() { return true; } };
    let res = makeResponse();
    await handler({ method: 'GET', query: {}, team: { ...team, rest: ['12'] } }, res);
    assert.equal(res.code, 200);
    assert.equal(listCalled, 0);
    assert.deepEqual(calls[0], ['getHandoff', 12]);
    assert.match(res.body, /Internal note visible here/);

    calls.length = 0;
    res = makeResponse();
    await handler({ method: 'POST', query: {}, body: { resolution: 'Link fixed.' }, team: { ...team, rest: ['12', 'answer'] } }, res);
    assert.equal(res.code, 303);
    assert.deepEqual(calls.slice(0, 3).map(item => item[0]), ['resolve', 'chat', 'status']);
    assert.deepEqual(calls[3], ['reset', 7]);
    assert.equal(calls[2][2], 'waiting_student', 'a final answer is the student\'s turn, like any team reply');
});

test('admin handoffs reads an older request directly and clears unmatched on answer', async () => {
    const handler = await loadPage('pages/team/admin/handoffs.jsx');
    const { store, events } = adminStore();
    const calls = [];
    const older = {
        id: 500, kind: 'student_to_support', status: 'open', title: 'An old request', body: 'Old body',
        created_at: new Date().toISOString(), conversation_id: null, student_username: 'kasun', category: 'other',
        messages: [{ sender: 'kasun', role: 'student', body: 'Older question body', created_at: new Date().toISOString() }]
    };
    const support = {
        async listHandoffs() { return []; },
        async getHandoff(id) { calls.push(['getHandoff', id]); return older; },
        async listMessages() { return []; },
        async listCanned() { return []; },
        async resolveHandoff(id, answer, by) { calls.push(['resolve', id, answer, by]); return { id, conversation_id: 7 }; },
        async addMessage(id, message) { calls.push(['chat', id, message]); },
        async setStatus(id, status) { calls.push(['status', id, status]); },
        async resetUnmatched(id) { calls.push(['reset', id]); return true; }
    };
    const baseReq = { query: {}, id: 'req-1', headers: { cookie: 'adminSessionToken=good' }, app: { locals: { portalStore: store, supportStore: support } } };
    let res = makeResponse();
    await handler({ ...baseReq, method: 'GET', query: { id: '500' }, body: null }, res);
    assert.equal(res.code, 200);
    assert.match(res.body, /Older question body/);
    assert.deepEqual(calls[0], ['getHandoff', 500]);

    calls.length = 0;
    res = makeResponse();
    await handler({ ...baseReq, method: 'POST', body: { action: 'answer', id: '12', resolution: 'Fixed.' } }, res);
    assert.equal(res.code, 303);
    assert.equal(res.location, '/team/admin/handoffs?done=answer');
    assert.ok(calls.some(item => item[0] === 'chat' && item[1] === 7));
    assert.ok(calls.some(item => item[0] === 'status' && item[1] === 7 && item[2] === 'waiting_student'));
    assert.deepEqual(calls.find(item => item[0] === 'reset'), ['reset', 7]);
    assert.equal(events.at(-1).eventType, 'admin_handoff_answered');
});

// ---------- staff conversation ----------
test('staff reply checks the lock with the newest messages; notes stay internal and do not change the status', async () => {
    const handler = await loadPage('pages/team/support/conversation.jsx');
    const calls = [];
    let messages = [];
    const support = {
        async getConversation(id) { return { id, status: 'open', assigned_staff: null }; },
        async listMessages(id, options) { calls.push(['listMessages', id, options]); return messages; },
        async addMessage(id, message) { calls.push(['addMessage', id, message]); return { id: 1 }; },
        async setStatus(id, status, options) { calls.push(['setStatus', id, status, options]); },
        async assign(id, name) { calls.push(['assign', id, name]); },
        async answerStudentHandoffForConversation(id, answer, staff) { calls.push(['answerStudentHandoffForConversation', id, answer, staff]); },
        async resetUnmatched(id) { calls.push(['resetUnmatched', id]); return true; },
        async listCanned() { return []; }
    };
    const req = (method, body) => ({
        method, query: {}, body: body || {}, headers: { 'x-requested-with': 'fetch' },
        get(name) { return name === 'x-requested-with' ? 'fetch' : null; },
        team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12', 'reply'] }
    });

    let res = makeResponse();
    await handler(req('POST', { body: 'Hello student' }), res);
    assert.equal(res.code, 200);
    assert.deepEqual(calls[0], ['listMessages', 12, { includeInternal: false, limit: 200, latest: true }]);
    assert.deepEqual(calls.find(item => item[0] === 'setStatus'), ['setStatus', 12, 'waiting_student', { assignTo: 'Maya', firstResponse: true }]);
    assert.deepEqual(calls.find(item => item[0] === 'answerStudentHandoffForConversation'), ['answerStudentHandoffForConversation', 12, 'Hello student', 'Maya']);

    calls.length = 0;
    res = makeResponse();
    await handler(req('POST', { body: 'Internal note', internal: '1' }), res);
    assert.equal(res.code, 200);
    assert.equal(calls.some(item => item[0] === 'setStatus'), false, 'an internal note does not hand the chat back to the student');
    assert.equal(calls.find(item => item[0] === 'addMessage')[2].isInternal, true);
    assert.equal(calls.some(item => item[0] === 'assign'), false, 'an internal note does not take ownership of an unassigned chat');
    assert.equal(calls.some(item => item[0] === 'answerStudentHandoffForConversation'), false, 'an internal note does not resolve the student request');

    calls.length = 0;
    messages = [{ id: 5, sender_type: 'student', sender_name: 'kasun', body: 'Hi', created_at: new Date().toISOString() }];
    await handler({ method: 'GET', query: {}, team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12'] } }, makeResponse());
    assert.deepEqual(calls[0], ['listMessages', 12, { includeInternal: true, limit: 500, latest: true }]);
});

test('public replies to guest chats are emailed to the contact address; internal notes are never emailed', async () => {
    const handler = await loadPage('pages/team/support/conversation.jsx');
    const sent = [];
    const support = {
        async getConversation(id) { return { id, status: 'waiting_staff', assigned_staff: null, contact_email: 'visitor@example.test', subject: 'Guest request' }; },
        async listMessages() { return []; },
        async addMessage(id, message) { return { id: 10, body: message.body }; },
        async setStatus() { return true; },
        async answerStudentHandoffForConversation() { return null; },
        async listCanned() { return []; }
    };
    const app = { locals: { mailService: { async sendSupportReply(...args) { sent.push(args); } } } };
    const request = body => ({
        method: 'POST', query: {}, body, app,
        team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12', 'reply'] }
    });
    await handler(request({ body: 'Your guest request has been handled.' }), makeResponse());
    assert.deepEqual(sent, [['visitor@example.test', 'Guest request', 'Your guest request has been handled.']]);

    sent.length = 0;
    await handler(request({ body: 'Private staff note', internal: '1' }), makeResponse());
    assert.deepEqual(sent, [], 'internal-only notes must not be emailed to the visitor');
});

test('a staff member can release only their own conversation back to the unassigned queue', async () => {
    const handler = await loadPage('pages/team/support/conversation.jsx');
    const calls = [];
    const support = {
        async getConversation(id) { return { id, status: 'open', assigned_staff: 'Maya' }; },
        async listMessages() { return []; },
        async listCanned() { return []; },
        async assign(id, owner) { calls.push(['assign', id, owner]); return true; },
        async addMessage(id, message) { calls.push(['addMessage', id, message]); return { id: 2 }; }
    };
    const res = makeResponse();
    await handler({
        method: 'POST', query: {}, body: {},
        team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12', 'unassign'] }
    }, res);
    assert.equal(res.code, 303);
    assert.deepEqual(calls[0], ['assign', 12, null]);
    assert.equal(calls[1][0], 'addMessage');
    assert.equal(calls[1][2].isInternal, true);

    const stranger = makeResponse();
    await handler({
        method: 'POST', query: {}, body: {},
        team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['12', 'unassign'] }
    }, stranger);
    assert.equal(calls.length, 2, 'another staff member cannot release an assignment they do not own');
});

test('an already-escalated conversation does not show another Send to admin form', async () => {
    const handler = await loadPage('pages/team/support/conversation.jsx');
    const support = {
        async getConversation(id) { return { id, status: 'escalated', assigned_staff: 'Maya', subject: 'Need help' }; },
        async listMessages() { return []; },
        async listCanned() { return []; }
    };
    const res = makeResponse();
    await handler({
        method: 'GET', query: {},
        team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12'] }
    }, res);
    assert.match(res.body, /already been sent to an admin/);
    assert.doesNotMatch(res.body, /class="team-escalate"/);
});

// ---------- support sign-in ----------
test('a blocked or removed support account is told so at sign-in, and a normal account still signs in', async () => {
    const handler = await loadPage('pages/team/support/login.jsx');
    const makeReq = (row, valid) => ({
        method: 'POST', body: { username: 'maya', password: 'correct-horse-1' },
        team: {
            staff: null,
            security: {
                async rateLimit() { return true; },
                async checkThrottle() { return { blocked: false }; },
                async describeWait() { return ''; },
                async recordSuccess() {},
                async recordFailure() { return { deviceBlocked: false }; }
            },
            async checkPassword() { return { row, valid }; },
            async signIn() {}
        }
    });

    const blocked = { id: 5, username: 'maya', active: false, approval: 'approved', removed_at: null, blocked_permanent: true, blocked_until: null };
    let res = makeResponse();
    await handler(makeReq(blocked, true), res);
    assert.equal(res.code, 403);
    assert.match(res.body, /blocked or removed/);

    const pending = { id: 6, username: 'newbie', active: false, approval: 'pending', removed_at: null, blocked_permanent: false, blocked_until: null };
    res = makeResponse();
    await handler(makeReq(pending, true), res);
    assert.equal(res.code, 403);
    assert.match(res.body, /waiting for admin approval/);

    const active = { id: 7, username: 'nimal', active: true, approval: 'approved', removed_at: null, blocked_permanent: false, blocked_until: null, must_change_password: false };
    res = makeResponse();
    await handler(makeReq(active, true), res);
    assert.equal(res.code, 303);
    assert.equal(res.location, '/team/support');

    res = makeResponse();
    await handler(makeReq(null, false), res);
    assert.equal(res.code, 401);
    assert.match(res.body, /Username or password is incorrect/);
});

// ---------- team chat polling ----------
test('the staff chat page reloads when a closed conversation reopens without a reply form', async () => {
    const timers = [];
    let reloads = 0;
    const thread = {
        dataset: { id: '7', last: '0' }, scrollHeight: 100, scrollTop: 0, clientHeight: 100,
        querySelectorAll() { return []; }
    };
    const document = {
        hidden: false, title: 'Chat', getElementById(id) { return id === 'thread' ? thread : null; },
        createElement() { return { content: { children: [] }, innerHTML: '' }; },
        addEventListener() {}
    };
    const sandbox = {
        document, URLSearchParams, FormData: class {}, console,
        setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
        fetch: async () => ({ status: 200, redirected: false, ok: true, json: async () => ({ html: '', status: 'open', label: 'Open' }) }),
        location: { href: '', reload() { reloads++; } }
    };
    sandbox.window = sandbox;
    vm.runInNewContext(read('pages/js/team-chat.js'), sandbox);
    assert.ok(timers.length >= 1);
    await timers[0]();
    assert.equal(reloads, 1, 'the reopened chat triggers a reload so the reply form comes back');
});

// ---------- widget features ----------
test('the support widget ships quick-question chips, a textarea composer and visible error recovery', () => {
    const widget = read('pages/js/support-widget.js');
    const css = read('pages/css/support-widget.css');
    assert.match(widget, /data-support-chips role="group"/);
    assert.match(widget, /<textarea data-support-input rows="1" maxlength="1000"[^>]*enterkeyhint="send"/);
    assert.match(widget, /const chipButton = label => \{ const chip = el\('button', 'support-chip', label\);/);
    assert.match(widget, /chip\.addEventListener\('click', \(\) => \{ sendText\(label\); \}\)/);
    assert.match(widget, /if \(Array\.isArray\(payload\.quick\)\) setChips\(payload\.quick\)/);
    assert.match(widget, /if \(event\.key === 'Enter' && !event\.shiftKey && !event\.isComposing\)/);
    assert.match(widget, /failed\(data\.error \|\| 'Could not send\. Please try again\.'\)/);
    assert.match(widget, /failed\('Could not send\. Check your connection\.'\)/);
    assert.match(widget, /Could not save your rating\. Please try again\./);
    assert.match(widget, /support\.greeting = [^;]*payload\.greeting/);
    assert.match(css, /\.support-chips/);
    assert.match(css, /\.support-chip\b/);
    assert.match(css, /textarea/);
});

// ---------- panel layout (the clipped header / cut-off button bug) ----------
test('the chat panel is header / one scrolling body / foot, sized to the room above the buttons', () => {
    const widget = read('pages/js/support-widget.js');
    const css = read('pages/css/support-widget.css');
    // markup: the log, quick questions and the rating card live in the body; the form and buttons in the foot
    assert.match(widget, /class="support-body" data-support-body/);
    assert.match(widget, /class="support-foot"/);
    assert.ok(widget.indexOf('data-support-body') < widget.indexOf('data-support-chips') && widget.indexOf('data-support-chips') < widget.indexOf('class="support-foot"'));
    // the script measures the free height above the buttons and gives it to the CSS
    assert.match(widget, /setProperty\('--sw-room'/);
    assert.match(widget, /setProperty\('--sw-bottom'/);
    assert.match(widget, /function fitPanel\(\)/);
    // the panel never grows past that room; only the body scrolls, the message list itself does not
    assert.match(css, /\.support-panel \{[^}]*max-height: var\(--sw-room, [^}]*overflow: hidden;/);
    assert.match(css, /\.support-body \{[^}]*flex: 1 1 auto;[^}]*min-height: 0;[^}]*overflow-y: auto;/);
    assert.match(css, /\.support-foot \{[^}]*flex: none;/);
    assert.match(css, /\.support-head \{[^}]*flex: none;/);
    assert.doesNotMatch(css, /\.support-log \{[^}]*(min-height: 150px|max-height: 380px|overflow-y: auto)/);
    // small screens: a phone gets a bottom sheet above the buttons, a phone on its side gets a scrolling panel with a sticky header
    assert.match(css, /@media \(max-width: 520px\) \{[^}]*\.support-panel \{[^}]*position: fixed;[^}]*bottom: var\(--sw-bottom/);
    assert.match(css, /@media \(max-height: 420px\)/);
    assert.match(css, /prefers-reduced-motion/);
});

test('the chat panel and the display panel never stay open together', () => {
    const widget = read('pages/js/support-widget.js');
    const prefs = read('pages/js/site-preferences.js');
    assert.match(widget, /new CustomEvent\('ullms:panel-open', \{ detail: 'support' \}\)/);
    assert.match(widget, /addEventListener\('ullms:panel-open', event => \{ if \(event\.detail !== 'support' && !supportPanel\.hidden\) closePanel\(\); \}\)/);
    assert.match(prefs, /new CustomEvent\('ullms:panel-open', \{ detail: 'display' \}\)/);
    assert.match(prefs, /addEventListener\('ullms:panel-open', event => \{ if \(event\.detail === 'support'\) closePanel\(\); \}\)/);
    assert.match(prefs, /Support chat could not be loaded\. Press again to retry\./);
    assert.ok(widget.split('\n').length < 400 && prefs.split('\n').length < 400, 'both scripts stay under the 400-line limit');
});

test('the rating card is a real star control and the thumbs say what they are for', () => {
    const widget = read('pages/js/support-widget.js');
    const css = read('pages/css/support-widget.css');
    assert.match(widget, /Was this helpful\?/);
    assert.match(widget, /paintStars/);
    assert.match(widget, /Thank you for rating the support team/);
    assert.match(css, /\.support-team-rating-options button\.is-on/);
    assert.match(css, /\.support-rate span/);
});

// ---------- staff see the student's rating ----------
test('staff see the star rating a student gave, on the conversation page and in the closed inbox', async () => {
    const conversationPage = await loadPage('pages/team/support/conversation.jsx');
    const support = {
        async getConversation(id) { return { id, status: 'closed', student_username: 'kasun', category: 'other', subject: 'Help', assigned_staff: null, support_rating: { score: 4, at: new Date().toISOString() } }; },
        async listMessages() { return []; },
        async listCanned() { return []; }
    };
    const res = makeResponse();
    await conversationPage({ method: 'GET', query: {}, team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12'] } }, res);
    assert.match(res.body, /student rating <strong>★★★★☆<\/strong> \(4 \/ 5\)/);

    const inboxPage = await loadPage('pages/team/support/index.jsx');
    const inboxRes = makeResponse();
    const row = { id: 12, status: 'closed', student_username: 'kasun', subject: 'Help', category: 'other', priority: 50, last_message_at: new Date().toISOString(), created_at: new Date().toISOString(), last_message: null };
    await inboxPage({ query: { f: 'closed' }, path: '/team/support', team: { staff: { name: 'Maya', role: 'support' }, support: { kind: 'database', async listInbox() { return [{ ...row, support_rating: 5 }, { ...row, id: 13, support_rating: null }]; } } } }, inboxRes);
    assert.equal((inboxRes.body.match(/★ \d\/5/g) || []).length, 1, 'only the chat with a rating shows one');
    assert.match(inboxRes.body, /★ 5\/5/);
});

// ---------- store guards ----------
test('staff account guards block self-disable, the last admin, plain enable of removed/blocked accounts and slot overflow', async () => {
    const rows = [
        { id: 1, username: 'maya', role: 'support', active: true, approval: 'approved', removed_at: null, blocked_permanent: false, blocked_until: null },
        { id: 2, username: 'boss', role: 'admin', active: true, approval: 'approved', removed_at: null, blocked_permanent: false, blocked_until: null },
        { id: 3, username: 'removed', role: 'support', active: false, approval: 'approved', removed_at: '2026-01-01T00:00:00.000Z', blocked_permanent: false, blocked_until: null },
        { id: 4, username: 'blocked', role: 'support', active: false, approval: 'approved', removed_at: null, blocked_permanent: true, blocked_until: null },
        { id: 5, username: 'timed', role: 'support', active: false, approval: 'approved', removed_at: null, blocked_permanent: false, blocked_until: '2099-01-01T00:00:00.000Z' },
        { id: 6, username: 'idle', role: 'support', active: false, approval: 'approved', removed_at: null, blocked_permanent: false, blocked_until: null }
    ];
    let staffLimit = 1;
    const deletedSessions = [];
    let cacheCleared = 0;
    const db = {
        rows,
        async query(text, params = []) {
            if (/FROM public\.portal_system_settings/.test(text)) return { rows: [{ setting_key: 'support_staff_limit', setting_value: String(staffLimit) }], rowCount: 1 };
            if (/SELECT COUNT\(\*\)::INT AS c FROM public\.portal_staff WHERE role = 'admin'/.test(text)) {
                return { rows: [{ c: rows.filter(r => r.role === 'admin' && r.active && !r.removed_at && !r.blocked_permanent && (!r.blocked_until || Date.parse(r.blocked_until) <= Date.now())).length }], rowCount: 1 };
            }
            if (/SELECT id, username, display_name, role, active, approval, removed_at, blocked_permanent, blocked_until FROM public\.portal_staff WHERE id = \$1/.test(text)) {
                const found = rows.find(r => r.id === params[0]);
                return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
            }
            if (/SELECT id, username, display_name, role, active, approval FROM public\.portal_staff WHERE id = \$1/.test(text)) {
                const found = rows.find(r => r.id === params[0]);
                return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
            }
            if (/SELECT id, username, display_name, role FROM public\.portal_staff WHERE id = \$1/.test(text)) {
                const found = rows.find(r => r.id === params[0]);
                return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
            }
            if (/SELECT COUNT\(\*\)::INT AS active FROM public\.portal_staff WHERE role = 'support'/.test(text)) {
                return { rows: [{ active: rows.filter(r => r.role === 'support' && r.active && r.approval === 'approved').length }], rowCount: 1 };
            }
            if (/UPDATE public\.portal_staff SET active = \$2.*WHERE id = \$1 RETURNING username/.test(text)) {
                const found = rows.find(r => r.id === params[0]);
                if (!found) return { rows: [], rowCount: 0 };
                found.active = params[1];
                return { rows: [{ username: found.username }], rowCount: 1 };
            }
            if (/DELETE FROM public\.portal_sessions WHERE username = \$1/.test(text)) { deletedSessions.push(params[0]); return { rows: [], rowCount: 1 }; }
            if (/DELETE FROM public\.portal_staff WHERE id = \$1/.test(text)) {
                const index = rows.findIndex(r => r.id === params[0]);
                if (index >= 0) rows.splice(index, 1);
                return { rows: [], rowCount: index >= 0 ? 1 : 0 };
            }
            return { rows: [], rowCount: 0 };
        }
    };
    const store = {
        getPool: () => ({ custom: true, query: (text, params) => db.query(text, params) }),
        ensurePlatformSchema: async () => {},
        getSystemSettings: async () => ({ supportBotEnabled: false }),
        clearSessionCache: () => { cacheCleared++; }
    };
    const support = createSupportStore(store, { env: {}, chat: {} });

    assert.equal(await support.setStaffActive(1, false, 'Maya'), false, 'cannot disable yourself');
    assert.equal(rows.find(r => r.id === 1).active, true);
    assert.equal(await support.setStaffActive(2, false, 'Maya'), false, 'cannot disable the last active admin');
    assert.equal(await support.setStaffActive(2, false, 'boss'), false, 'not even yourself');
    assert.equal(await support.setStaffActive(3, true, 'boss'), false, 'removed accounts stay removed');
    assert.equal(await support.setStaffActive(4, true, 'boss'), false, 'blocked accounts stay blocked');
    assert.equal(await support.setStaffActive(5, true, 'boss'), false, 'timed-blocked accounts stay blocked');
    // Overflow: this is the first settings read for this store, so it remembers staffLimit = 1 and one active support is full.
    assert.equal(await support.setStaffActive(6, true, 'boss'), false, 'team limit is enforced');
    assert.equal((await support.setStaffState(6, { action: 'block', days: 7 }, 'boss')).reason, 'inactive', 'a disabled account is not given a timed block that could later re-enable it');

    // A successful enable needs a store that has not remembered a full limit yet (settings are memoized for 15 s).
    staffLimit = 5;
    const support2 = createSupportStore(store, { env: {}, chat: {} });
    assert.equal(await support2.setStaffActive(6, true, 'boss'), true);
    assert.equal(rows.find(r => r.id === 6).active, true);
    assert.equal(await support2.setStaffActive(6, false, 'boss'), true);
    assert.deepEqual(deletedSessions, ['idle']);
    assert.ok(cacheCleared >= 1);

    // eraseStaff still protects the last active admin and counts only active admins.
    rows.push({ id: 7, username: 'old-admin', role: 'admin', active: false, approval: 'approved', removed_at: '2026-01-01T00:00:00.000Z', blocked_permanent: false, blocked_until: null });
    rows.splice(0, rows.length,
        { id: 7, username: 'old-admin', role: 'admin', active: false, approval: 'approved', removed_at: '2026-01-01T00:00:00.000Z', blocked_permanent: false, blocked_until: null },
        { id: 8, username: 'gone', role: 'support', active: false, approval: 'approved', removed_at: '2026-01-01T00:00:00.000Z', blocked_permanent: false, blocked_until: null }
    );
    assert.equal((await support.eraseStaff(7, 'boss')).reason, 'last_admin');
    assert.equal((await support.eraseStaff(8, 'boss')).ok, true);
    assert.equal(rows.some(r => r.id === 8), false);
});


// ---------- critical regressions from the staff-panel review ----------
test('staff closing a conversation also closes its open student-to-support request', async () => {
    const handler = await loadPage('pages/team/support/conversation.jsx');
    const calls = [];
    const support = {
        async getConversation(id) { return { id, status: 'open', assigned_staff: 'Maya' }; },
        async listMessages() { return []; },
        async listCanned() { return []; },
        async addMessage(id, message) { calls.push(['addMessage', id, message]); return { id: 9 }; },
        async setStatus(id, status) { calls.push(['setStatus', id, status]); return true; },
        async closeStudentHandoffForConversation(...args) { calls.push(['closeStudentHandoffForConversation', ...args]); return { id: 4 }; }
    };
    const res = makeResponse();
    await handler({
        method: 'POST', query: {}, body: {},
        team: { staff: { name: 'Maya', role: 'support' }, support, store: {}, rest: ['12', 'close'] }
    }, res);
    assert.equal(res.code, 303);
    assert.deepEqual(calls.find(call => call[0] === 'setStatus'), ['setStatus', 12, 'closed']);
    assert.deepEqual(calls.find(call => call[0] === 'closeStudentHandoffForConversation'), ['closeStudentHandoffForConversation', 12, 'Closed with the conversation.', 'Maya']);
});

test('a student closing their chat also closes the linked support request', async () => {
    const conversation = { id: 31, status: 'open' };
    const calls = [];
    const support = {
        async getSettings() { return { chatEnabled: true, botEnabled: false }; },
        async findOpenConversation() { return conversation; },
        async findLatestConversation() { return conversation; },
        async setStatus(id, status) { calls.push(['setStatus', id, status]); return true; },
        async closeStudentHandoffForConversation(...args) { calls.push(['closeStudentHandoffForConversation', ...args]); return { id: 8 }; }
    };
    const result = await apiHarness({ support }).request('POST', '/api/support/close');
    assert.equal(result.code, 200);
    assert.deepEqual(calls, [
        ['setStatus', 31, 'closed'],
        ['closeStudentHandoffForConversation', 31, 'Closed by the student.', 'kasun']
    ]);
});

test('a student reply after a staff response returns the conversation to the waiting-staff queue', async () => {
    const conversation = { id: 71, status: 'waiting_student', first_response_at: new Date().toISOString() };
    const statuses = [];
    const support = {
        async getSettings() { return { chatEnabled: true, botEnabled: false }; },
        async checkSpam() { return { allowed: true }; },
        async findOpenConversation() { return conversation; },
        async addMessage() { return { id: 701 }; },
        async setStatus(id, status) { statuses.push([id, status]); }
    };
    const result = await apiHarness({ support }).request('POST', '/api/support/message', { body: { text: 'It is still not working' } });
    assert.equal(result.code, 200);
    assert.deepEqual(statuses, [[71, 'waiting_staff']]);
});

test('an expired temporary staff block restores an approved, non-removed account', () => {
    const source = read('lib/support-store.js');
    const start = source.indexOf('async function releaseExpiredStaffBlocks()');
    const end = source.indexOf('\n    }', start);
    const body = source.slice(start, end);
    assert.match(body, /SET active = TRUE/);
    assert.match(body, /approval = 'approved'/);
    assert.match(body, /removed_at IS NULL/);
    assert.match(body, /blocked_until <= NOW\(\)/);
});

test('guest account lock-outs receive a queue priority comparable to ordinary student requests', () => {
    assert.equal(computePriority({ isStudent: false, category: 'account' }), 50);
    assert.equal(computePriority({ isStudent: false, category: 'other' }), 30);
    assert.equal(computePriority({ isStudent: true, category: 'other' }), 50);
});

test('an admin final answer does not reopen a conversation that was already closed', async () => {
    const handler = await loadPage('pages/team/support/handoffs.jsx');
    const calls = [];
    const support = {
        async resolveHandoff(id, answer) { calls.push(['resolve', id, answer]); return { id: 8, conversation_id: 91 }; },
        async getConversation(id) { calls.push(['getConversation', id]); return { id, status: 'closed' }; },
        async addMessage(id, message) { calls.push(['addMessage', id, message]); return true; },
        async answerStudentHandoffForConversation(...args) { calls.push(['answerStudentHandoffForConversation', ...args]); return { id: 9 }; },
        async setStatus(...args) { calls.push(['setStatus', ...args]); },
        async resetUnmatched(id) { calls.push(['resetUnmatched', id]); return true; }
    };
    const res = makeResponse();
    await handler({
        method: 'POST', query: {}, body: { resolution: 'The issue is resolved.' },
        team: { staff: { name: 'Admin', role: 'admin' }, support, rest: ['8', 'answer'], allow() { return true; } }
    }, res);
    assert.equal(res.code, 303);
    assert.ok(calls.some(item => item[0] === 'addMessage'));
    assert.deepEqual(calls.find(item => item[0] === 'answerStudentHandoffForConversation'), ['answerStudentHandoffForConversation', 91, 'The issue is resolved.', 'Admin']);
    assert.equal(calls.some(item => item[0] === 'setStatus'), false);
});
