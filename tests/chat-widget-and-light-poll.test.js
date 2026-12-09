// Tests for: support chat widget in its own file (loaded on first press), the light poll, theme-color and lang that follow the saved choices.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { pollFromCollections } from '../lib/support-store.js';
import { registerSupportApi } from '../api/support.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const lines = file => read(file).split('\n').length;
const braces = css => { const clean = css.replace(/\/\*[\s\S]*?\*\//g, ''); return [clean.split('{').length - 1, clean.split('}').length - 1]; };

// ---------- the chat widget is its own file ----------
test('chat widget lives in support-widget.js and support-widget.css, each file under 400 lines', () => {
    const prefs = read('pages/js/site-preferences.js');
    const widget = read('pages/js/support-widget.js');
    assert.ok(lines('pages/js/site-preferences.js') < 400 && lines('pages/js/support-widget.js') < 400);
    for (const gone of ['support-panel', 'data-support-log', '/api/support/', 'pollSupport', 'addSupportBubble', 'supportRatingOptions']) {
        assert.ok(!prefs.includes(gone), `site-preferences.js no longer has ${gone}`);
    }
    for (const kept of ['support-panel', 'data-support-log', '/api/support/poll', '/api/support/message', '/api/support/handoff', '/api/support/close', '/api/support/rate-support']) {
        assert.ok(widget.includes(kept), `support-widget.js has ${kept}`);
    }
    // the display settings stay where they were
    for (const kept of ['site-preference-panel', 'site-theme-select', 'applyLanguage', 'renderStyle']) assert.ok(prefs.includes(kept), kept);
    const css = read('pages/css/support-widget.css');
    assert.ok(css.includes('.support-panel') && css.includes('.support-msg') && css.includes('.support-team-rating'));
    assert.ok(css.includes('html[data-theme="dark"] .support-panel') && css.includes('@media (max-width: 520px)'));
    const [open, close] = braces(css);
    assert.equal(open, close, 'balanced braces');
    // the button style stays in theme.css (the button is on the page before the panel files arrive); no panel rule is left there
    const theme = read('pages/css/theme.css');
    assert.ok(theme.includes('.support-bot-trigger'));
    assert.ok(!/(^|\n)\.support-(panel|log|msg|form|team-rating)\b/.test(theme), 'no panel rule left in theme.css');
    assert.deepEqual(braces(theme).slice(0, 1), braces(theme).slice(1));
});

test('the chat button is on the page at once and the widget files are fetched on the first press only', () => {
    const prefs = read('pages/js/site-preferences.js');
    assert.match(prefs, /class="floating-tool-button support-bot-trigger"/);
    assert.ok(!/aria-controls="supportPanel"/.test(prefs), 'the panel does not exist yet, so the button does not point at it');
    assert.match(prefs, /addEventListener\('click', onFirstSupportClick, \{ once: true \}\)/);
    assert.match(prefs, /\/css\/support-widget\.css\?v=/);
    assert.match(prefs, /\/js\/support-widget\.js\?v=/);
    assert.match(prefs, /dataset\.appVersion/);
    // a failed download can be tried again by pressing the button again
    assert.match(prefs, /supportTrigger\.addEventListener\('click', onFirstSupportClick, \{ once: true \}\); \/\/ press again to retry/);
    // the page itself never carries the widget files
    const server = read('server.js');
    assert.ok(!server.includes('support-widget'), 'server.js does not add the widget to any page');
    const widget = read('pages/js/support-widget.js');
    assert.match(widget, /supportTrigger\.click\(\);\s*\}\)\(\);\s*$/, 'opens straight away after loading');
    assert.match(widget, /if \(!controls \|\| !supportTrigger \|\| controls\.querySelector\('\.support-panel'\)\) return;/, 'a second load does nothing');
});

// ---------- the light poll ----------
function fakeConversations(rows) {
    const log = { finds: [], messageReads: 0 };
    return {
        log,
        collection: {
            find(where) {
                log.finds.push(where);
                return { sort: () => ({ limit: () => ({ toArray: async () => [...rows].sort((a, b) => b._id - a._id) }) }) };
            }
        }
    };
}
const WHERE = { $or: [{ student_username: 'kasun' }] };
const reader = (log, messages = []) => async (id, options) => { log.messageReads++; log.lastRead = { id, options }; return messages; };

test('poll: nothing new costs exactly one query and never reads messages', async () => {
    const rows = [{ _id: 5, status: 'open', last_message_id: 40, student_username: 'kasun' }];
    const { collection, log } = fakeConversations(rows);
    const result = await pollFromCollections(collection, WHERE, { conversationId: 5, after: 40, status: 'open', rated: false }, reader(log));
    assert.deepEqual(result, { unchanged: true });
    assert.equal(log.finds.length, 1);
    assert.equal(log.messageReads, 0);
});

test('poll: a student with no chat at all costs one query and gets an empty answer', async () => {
    const { collection, log } = fakeConversations([]);
    assert.deepEqual(await pollFromCollections(collection, WHERE, {}, reader(log)), { unchanged: true });
    assert.equal(log.finds.length, 1);
    assert.equal(log.messageReads, 0);
    // a missing owner (guest without a device key) needs no query
    const none = fakeConversations([]);
    assert.deepEqual(await pollFromCollections(none.collection, null, {}, reader(none.log)), { unchanged: true });
    assert.equal(none.log.finds.length, 0);
});

test('poll: a new message, a new status, a rating or a vanished chat each give a full answer', async () => {
    const msg = { id: 41, body: 'hello' };
    let q = fakeConversations([{ _id: 5, status: 'open', last_message_id: 41 }]);
    let result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'open', rated: false }, reader(q.log, [msg]));
    assert.equal(result.unchanged, false);
    assert.deepEqual(result.messages, [msg]);
    assert.equal(result.conversation.id, 5);
    assert.deepEqual(q.log.lastRead, { id: 5, options: { after: 40 } });

    q = fakeConversations([{ _id: 5, status: 'waiting_staff', last_message_id: 40 }]);
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'bot', rated: false }, reader(q.log));
    assert.equal(result.unchanged, false, 'status changed');
    assert.equal(result.conversation.status, 'waiting_staff');

    q = fakeConversations([{ _id: 5, status: 'closed', last_message_id: 40, support_rating: { score: 5 } }]);
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'closed', rated: false }, reader(q.log));
    assert.equal(result.unchanged, false, 'rating appeared');
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'closed', rated: true }, reader(q.log));
    assert.equal(result.unchanged, true, 'rating already known');

    q = fakeConversations([]);
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'open' }, reader(q.log));
    assert.deepEqual(result, { unchanged: false, conversation: null, messages: [] }, 'the chat was removed');

    q = fakeConversations([{ _id: 6, status: 'bot', last_message_id: 0 }]);
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 0, after: 0, status: '' }, reader(q.log));
    assert.equal(result.unchanged, false, 'first poll of a chat the widget has not seen');
});

test('poll: rows written before last_message_id existed still work (one extra query, answer stays correct)', async () => {
    let q = fakeConversations([{ _id: 5, status: 'open' }]);
    let result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'open' }, reader(q.log, []));
    assert.deepEqual(result, { unchanged: true });
    assert.equal(q.log.messageReads, 1);
    q = fakeConversations([{ _id: 5, status: 'open' }]);
    result = await pollFromCollections(q.collection, WHERE, { conversationId: 5, after: 40, status: 'open' }, reader(q.log, [{ id: 41 }]));
    assert.equal(result.unchanged, false);
});

test('poll: the open chat wins over a newer closed one, like the old lookup', async () => {
    const q = fakeConversations([{ _id: 9, status: 'closed', last_message_id: 90 }, { _id: 4, status: 'open', last_message_id: 30 }]);
    const result = await pollFromCollections(q.collection, WHERE, { conversationId: 0 }, reader(q.log, []));
    assert.equal(result.conversation.id, 4);
});

test('the store records the newest public message id on the conversation', () => {
    for (const file of ['lib/support-chat-mongo.js', 'lib/support-chat-database.js']) {
        const store = read(file);
        assert.match(store, /listMessages, pollChanges, hasPublicStaffReply/, `${file} offers the poll`);
        // internal notes must not move it (the student cannot see them), so the update stays inside the public branch
        const branch = store.slice(store.indexOf('if (!isInternal) {'), store.indexOf('return ', store.indexOf('if (!isInternal) {')));
        assert.ok(branch.includes('last_message_id'), `${file}: a public message updates last_message_id`);
    }
    const mongo = read('lib/support-chat-mongo.js');
    assert.match(mongo, /last_message_id: 0,/, 'new chats start at 0');
    assert.match(mongo, /\$max: \{ last_message_id: message\._id \}/, 'a public message raises it, concurrent writers never lower it');
    assert.match(read('lib/support-chat-database.js'), /last_message_id = GREATEST\(last_message_id, \$3\)/, 'the same rule in SQL');
    assert.match(read('lib/support-chat-sql.js'), /last_message_id BIGINT NOT NULL DEFAULT 0/, 'new chats start at 0 in the table too');
});

// ---------- GET /api/support/poll ----------
function pollHarness(pollResult, extra = {}) {
    const handlers = new Map();
    const calls = { poll: [], hasStaffReply: 0, listMessages: 0, findOpen: 0 };
    const support = {
        async pollChanges(who, state) { calls.poll.push({ who, state }); return pollResult; },
        async hasPublicStaffReply() { calls.hasStaffReply++; return extra.staffReplied ?? false; },
        async listMessages() { calls.listMessages++; return []; },
        async findOpenConversation() { calls.findOpen++; return null; }
    };
    const app = {
        locals: {
            portalStore: { async getSession(token) { return token === 'student-token' ? 'kasun' : null; } },
            security: { parseCookies: () => ({ sessionToken: 'student-token' }), async rateLimit() { return true; }, identify: () => ({ deviceHash: 'guest-hash' }) },
            supportStore: support,
            runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(route, handler) { handlers.set(`GET ${route}`, handler); },
        post(route, handler) { handlers.set(`POST ${route}`, handler); }
    };
    registerSupportApi(app);
    const response = { headers: {}, set(name, value) { this.headers[name] = value; return this; }, json(body) { this.body = body; return this; }, status(code) { this.statusCode = code; return this; } };
    const run = query => handlers.get('GET /api/support/poll')({ path: '/api/support/poll', query, headers: {} }, response).then(() => response);
    return { run, calls, response };
}

test('GET /api/support/poll passes what the widget has and answers { unchanged: true } without touching anything else', async () => {
    const { run, calls } = pollHarness({ unchanged: true });
    const response = await run({ after: '40', cid: '5', st: 'open', rated: '1' });
    assert.deepEqual(response.body, { unchanged: true });
    assert.equal(calls.poll.length, 1, 'one store call per poll');
    assert.deepEqual(calls.poll[0].who, { studentUsername: 'kasun', guestKey: null });
    assert.deepEqual(calls.poll[0].state, { conversationId: 5, after: 40, status: 'open', rated: true });
    assert.equal(calls.hasStaffReply + calls.listMessages + calls.findOpen, 0, 'no other support query');
    assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('GET /api/support/poll cleans bad input and returns the same shape as /thread when something changed', async () => {
    const conversation = { id: 5, status: 'closed', support_rating: null };
    const message = { id: 41, sender_type: 'staff', sender_name: 'Nimali', body: 'Done', created_at: '2026-11-09T08:00:00Z', helpful: null };
    const { run, calls } = pollHarness({ unchanged: false, conversation, messages: [message] }, { staffReplied: true });
    const response = await run({ after: '-3', cid: 'abc', st: 'x'.repeat(100), rated: 'yes' });
    assert.deepEqual(calls.poll[0].state, { conversationId: 0, after: 0, status: 'x'.repeat(20), rated: false });
    assert.deepEqual(response.body.conversation, { id: 5, status: 'closed', label: response.body.conversation.label, supportRating: null, canRateSupport: true });
    assert.equal(response.body.messages[0].id, 41);
    assert.equal(response.body.messages[0].from, 'staff');

    const gone = pollHarness({ unchanged: false, conversation: null, messages: [] });
    assert.deepEqual((await gone.run({})).body, { conversation: null, messages: [] });
});

// ---------- theme-color and lang follow the saved choices ----------
function bootPage({ saved = {}, pathname = '/', hour = 12, tags } = {}) {
    const metas = (tags || [
        { name: 'theme-color', content: '#f8fafc', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#0f1420', media: '(prefers-color-scheme: dark)' }
    ]).map(attrs => makeMeta(attrs));
    const head = {
        children: metas,
        querySelectorAll(selector) {
            assert.equal(selector, 'meta[name="theme-color"]');
            return this.children.filter(node => node.attrs.name === 'theme-color');
        },
        querySelector(selector) {
            assert.equal(selector, 'meta[data-ullms-theme-color]');
            return this.children.find(node => 'data-ullms-theme-color' in node.attrs) || null;
        },
        insertBefore(node, before) { const at = before ? this.children.indexOf(before) : this.children.length; this.children.splice(at, 0, node); }
    };
    const root_ = { dataset: {}, style: {} };
    const RealDate = Date;
    const context = {
        document: { documentElement: root_, head, createElement: () => makeMeta({}) },
        location: { pathname },
        localStorage: { getItem: key => saved[key] ?? null },
        Date: class extends RealDate { constructor() { super(); } getHours() { return hour; } },
        window: {}
    };
    vm.runInNewContext(read('pages/js/theme-boot.js'), context);
    return { head, root: root_, api: context.window.ullmsTheme };
}
function makeMeta(attrs) {
    const node = { attrs: { ...attrs } };
    node.getAttribute = name => (name in node.attrs ? node.attrs[name] : null);
    node.setAttribute = (name, value) => { node.attrs[name] = value; };
    node.hasAttribute = name => name in node.attrs;
    return node;
}
const override = head => head.children.filter(node => 'data-ullms-theme-color' in node.attrs);

test('theme-color: light and dark use the colours the server wrote for this page', () => {
    let page = bootPage({ saved: { 'ullms-theme': 'light' } });
    assert.equal(override(page.head).length, 1);
    assert.equal(override(page.head)[0].attrs.content, '#f8fafc');
    assert.equal(page.head.children[0], override(page.head)[0], 'placed before the page\'s own tags so it wins');
    page = bootPage({ saved: { 'ullms-theme': 'dark' } });
    assert.equal(override(page.head)[0].attrs.content, '#0f1420', 'dark chosen on a light phone still gets the dark bar');
    page = bootPage({ saved: { 'ullms-theme': 'night' } });
    assert.equal(override(page.head)[0].attrs.content, '#0f1420');
});

test('theme-color: every tone theme has its own bar colour on student and public pages', () => {
    const expected = { rose: '#fff6f9', lavender: '#f9f6ff', eyecare: '#fffaf0', sepia: '#f4ecd8', ocean: '#f0f9ff', forest: '#f4fbf6', sunset: '#fffaf5' };
    for (const [theme, color] of Object.entries(expected)) {
        assert.equal(override(bootPage({ saved: { 'ullms-theme': theme }, pathname: '/account' }).head)[0].attrs.content, color, theme);
    }
    // Auto at 17:00 resolves to Eye care
    assert.equal(override(bootPage({ saved: {}, hour: 17 }).head)[0].attrs.content, '#fffaf0');
    // the colours match the page colours in the theme files (palettes live in tokens.css)
    const css = read('pages/css/tokens.css') + read('pages/css/theme.css');
    for (const color of Object.values(expected)) assert.ok(css.includes(color), `${color} is a page colour in the theme files`);
});

test('theme-color: staff pages keep their own colours; applying again changes the one tag, never adds another', () => {
    const staff = bootPage({ saved: { 'ullms-theme': 'rose' }, pathname: '/team/admin/login', tags: [
        { name: 'theme-color', content: '#f4f6fb', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#0c1322', media: '(prefers-color-scheme: dark)' }
    ] });
    assert.equal(override(staff.head)[0].attrs.content, '#f4f6fb');
    const page = bootPage({ saved: { 'ullms-theme': 'rose' } });
    page.api.applyTheme('dark');
    page.api.applyTheme('sepia');
    page.api.applyTheme('light');
    assert.equal(override(page.head).length, 1);
    assert.equal(override(page.head)[0].attrs.content, '#f8fafc');
    assert.equal(page.head.children.filter(node => node.attrs.name === 'theme-color').length, 3);
});

test('theme-color: a page with no theme-color tags is left alone, and a broken head never stops the theme', () => {
    const none = bootPage({ saved: { 'ullms-theme': 'dark' }, tags: [] });
    assert.equal(override(none.head).length, 0);
    assert.equal(none.root.dataset.theme, 'dark');
    const context = { document: { documentElement: { dataset: {}, style: {} }, head: { querySelectorAll() { throw new Error('boom'); } } }, localStorage: { getItem: () => 'rose' }, window: {} };
    vm.runInNewContext(read('pages/js/theme-boot.js'), context);
    assert.equal(context.document.documentElement.dataset.tone, 'rose');
});

test('lang follows the saved language before first paint, only on pages that translate', () => {
    assert.equal(bootPage({ saved: { 'ullms-language': 'si' }, pathname: '/about' }).root.lang, 'si');
    assert.equal(bootPage({ saved: { 'ullms-language': 'ta' }, pathname: '/' }).root.lang, 'ta');
    assert.equal(bootPage({ saved: {}, pathname: '/' }).root.lang, 'en');
    assert.equal(bootPage({ saved: { 'ullms-language': 'pt-BR' }, pathname: '/' }).root.lang, 'pt-BR');
    assert.equal(bootPage({ saved: { 'ullms-language': '"><script>' }, pathname: '/' }).root.lang, 'en', 'a hostile saved value is dropped');
    assert.equal(bootPage({ saved: { 'ullms-language': 'si' }, pathname: '/team/support/index' }).root.lang, undefined, 'staff pages are not translated: they keep the lang the page wrote');
    assert.equal(bootPage({ saved: { 'ullms-language': 'si' }, pathname: '/team/representative' }).root.lang, 'si');
});

test('theme-boot.js and server.js agree on which pages are staff pages', () => {
    const pattern = source => source.match(/STAFF_PAGE = (\/.*\/);/)[1];
    assert.equal(pattern(read('pages/js/theme-boot.js')), pattern(read('server.js')));
});
