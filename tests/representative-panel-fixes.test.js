// Tests for the representative panel fixes: the send that ended in "draftKey is not defined", a second tap sending twice,
// admin messages being marked read by the page itself, long chats arriving out of order, and the old product name.
// Run with:  npm test      (no database, no browser: the page script runs in a small fake page)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRepresentativeStore } from '../lib/representative-store.js';
import { registerRepresentativeApi } from '../api/representative.js';
import { RepresentativeScreens } from '../component/rep-ui.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

// A stand-in for any page element: it accepts every property and call, so the script can run from top to bottom.
function anything(overrides = {}) {
    const target = function () {};
    return new Proxy(target, {
        get(_, key) {
            if (key in overrides) return overrides[key];
            if (key === Symbol.toPrimitive) return () => '';
            if (key === Symbol.iterator) return undefined;
            if (key === 'then') return undefined;
            return anything();
        },
        set() { return true; },
        apply() { return anything(); }
    });
}

// Runs pages/js/representative.js against a fake page that holds one "send one link" form and the chat box.
function runScript({ source = read('pages/js/representative.js'), respond = async () => ({ ok: true, status: 201, json: async () => ({}) }), hash = '' } = {}) {
    const listeners = {};
    const notice = { textContent: '', classList: { add() {}, remove() {} } };
    const submitButton = { disabled: false };
    const success = { hidden: true };
    const storage = new Map([['rep-draft-single', '{"course":"x"}']]);
    const timers = [];
    const requested = [];
    const form = {
        dataset: { form: 'single' },
        elements: Object.assign([], {
            url: { value: '', addEventListener() {}, setCustomValidity() {} },
            title: { value: '', placeholder: '', addEventListener() {} },
            linkType: { value: 'yt', addEventListener() {} }
        }),
        classList: { toggle() {} },
        addEventListener(type, handler) { (listeners['form:' + type] ||= []).push(handler); },
        querySelector(selector) {
            if (selector === '[data-form-notice]') return notice;
            if (selector === '[type="submit"]') return submitButton;
            if (selector === '[data-success-state]') return success;
            return null;
        },
        querySelectorAll() { return []; }
    };
    const textarea = { form: { requestSubmit() { requested.push('chat'); } }, addEventListener(type, handler) { listeners['textarea:' + type] = handler; } };
    const fetched = [];
    const document = {
        hidden: false,
        querySelectorAll(selector) {
            if (selector === '.rep-form' || selector === '[data-form="single"], [data-form="bulk"]') return [form];
            if (selector === '[data-chat-form] textarea') return [textarea];
            return [];
        },
        querySelector(selector) {
            if (selector === '[data-form="single"]') return form;
            if (['[data-confetti]', '[data-video-preview]', '[data-url-feedback]'].includes(selector)) return anything();
            return null;
        },
        addEventListener(type, handler) { (listeners['document:' + type] ||= []).push(handler); },
        createElement() { return anything(); }
    };
    class FakeFormData { constructor() { this.rows = [['course', 'Maths'], ['url', 'https://youtu.be/abc']]; } entries() { return this.rows[Symbol.iterator](); } getAll() { return []; } }
    const location = { hash, pathname: '/team/representative', search: '', reload() { timers.reload = true; } };
    const context = vm.createContext({
        document, FormData: FakeFormData, location, history: { replaceState() {} }, console,
        localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) },
        fetch: async (url, options) => { fetched.push({ url, options }); return respond(url, options); },
        matchMedia: () => ({ matches: true }),
        setInterval() {}, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        window: { scrollTo() {}, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, setInterval() {}, location },
        performance: { now: () => 0 }, requestAnimationFrame() {}, Intl, Math, Number, Object, String, Array, URL, JSON, Date, Promise, Symbol
    });
    context.window.location = location;
    vm.runInContext(source, context);
    return { listeners, notice, submitButton, success, storage, timers, fetched, requested, location, textarea, form };
}

const submitEvent = { preventDefault() {} };

test('a good send clears the saved draft, keeps the button off and reloads: no "draftKey is not defined"', async () => {
    const page = runScript();
    const [submit] = page.listeners['form:submit'];
    await submit(submitEvent);
    assert.equal(page.notice.textContent, '', 'no error text after a send that worked');
    assert.equal(page.success.hidden, false);
    assert.equal(page.storage.has('rep-draft-single'), false, 'the saved draft is gone');
    assert.equal(page.submitButton.disabled, true, 'a second tap cannot send the same link again');
    assert.equal(page.fetched.length, 1);
    assert.equal(page.fetched[0].url, '/api/representative/submissions');
    assert.ok(page.timers.some(timer => timer.ms === 1800), 'the page reloads after the thank-you');
});

test('a refused send shows the reason and turns the button back on', async () => {
    const page = runScript({ respond: async () => ({ ok: false, status: 400, json: async () => ({ error: 'Choose a semester: COM, Pre-acd or 1 to 8.' }) }) });
    await page.listeners['form:submit'][0](submitEvent);
    assert.equal(page.notice.textContent, 'Choose a semester: COM, Pre-acd or 1 to 8.');
    assert.equal(page.submitButton.disabled, false);
    assert.equal(page.storage.has('rep-draft-single'), true, 'the draft stays so nothing typed is lost');
});

test('Enter sends the chat message, but not while an input method is still composing a word', () => {
    const page = runScript();
    const keydown = page.listeners['textarea:keydown'];
    let prevented = 0;
    keydown({ key: 'Enter', shiftKey: false, isComposing: true, preventDefault() { prevented++; } });
    assert.equal(page.requested.length, 0);
    keydown({ key: 'Enter', shiftKey: true, isComposing: false, preventDefault() { prevented++; } });
    assert.equal(page.requested.length, 0);
    keydown({ key: 'Enter', shiftKey: false, isComposing: false, preventDefault() { prevented++; } });
    assert.deepEqual(page.requested, ['chat']);
    assert.equal(prevented, 1);
});

test('the page script keeps the draft key in one place and shows messages by their number', () => {
    const script = read('pages/js/representative.js');
    assert.equal(script.match(/const draftKey\b/g).length, 1);
    // at the top level of the script (inside the one wrapping function), not inside a block the submit handler cannot reach
    const before = script.slice(0, script.indexOf('const draftKey'));
    const depth = [...before].reduce((level, char) => level + (char === '{' ? 1 : char === '}' ? -1 : 0), 0);
    assert.equal(depth, 1);
    assert.match(script, /Number\(item\.dataset\.messageId\) > id/);
    assert.match(script, /read=1/);
});

function apiApp(store) {
    const handlers = new Map();
    const app = {
        locals: { portalStore: store, security: { parseCookies: () => ({ sessionToken: 't' }), async rateLimit() { return true; } } },
        get(path, handler) { handlers.set('GET ' + path, handler); },
        post(path, handler) { handlers.set('POST ' + path, handler); },
        delete(path, handler) { handlers.set('DELETE ' + path, handler); }
    };
    registerRepresentativeApi(app);
    return handlers;
}

test('listing the chat marks admin messages read only when the page says the chat is open (read=1)', async () => {
    const options = [];
    const store = {
        async getSession() { return 'riya'; },
        async getStudentProfile() { return { username: 'riya', department_id: 7 }; },
        async getRepresentativeRequest() { return { status: 'approved' }; },
        async listRepresentativeMessages(username, option) { options.push(option); return []; }
    };
    const get = apiApp(store).get('GET /api/representative/messages');
    const response = () => ({ set() { return this; }, json(body) { this.body = body; return this; }, status(code) { this.statusCode = code; return this; } });
    await get({ query: { after: '0' } }, response());
    await get({ query: { after: '0', read: '1' } }, response());
    await get({ query: { after: '5', read: '1' } }, response());
    assert.deepEqual(options.map(option => option.markRead), [false, true, true]);
});

test('opening the dashboard does not mark messages read, and it brings the whole recent chat', async () => {
    const queries = [];
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            return { rows: [{ status: 'approved', department_id: 7, degree_course_id: null }], rowCount: 1 };
        }
    };
    const store = createRepresentativeStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, saveResourceInTransaction: async () => ({}), clearMemo: () => {} });
    await store.getRepresentativeDashboard('riya');
    assert.equal(queries.some(query => /UPDATE portal_representative_messages/.test(query.sql)), false);
    const messageQuery = queries.find(query => /FROM portal_representative_messages/.test(query.sql) && /ORDER BY created_at DESC/.test(query.sql));
    assert.equal(messageQuery.params[2], 100);
});

test('old messages that carry the old product name are shown with the current one', async () => {
    const queries = [];
    const pool = { async query(sql, params) { queries.push(sql); return { rows: [], rowCount: 0 }; } };
    const store = createRepresentativeStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, saveResourceInTransaction: async () => ({}), clearMemo: () => {} });
    await store.listRepresentativeMessages('riya');
    await store.getAdminRepresentativeMessages('riya');
    assert.equal(queries.filter(sql => /THEN 'ULLMS Admin' ELSE sender_name END AS sender_name/.test(sql)).length, 2);
});

test('the representative pages use the name ULLMS, and the unread number can be cleared by the page script', () => {
    const html = RepresentativeScreens({ rep: { name: 'Riya Perera', department: 'IT' }, request: { status: 'approved' }, dashboard: { unread_count: 3 } });
    assert.match(html, /ULLMS Admin/);
    assert.match(html, /data-unread-count/);
    assert.doesNotMatch(html, /Student Hub/);
    // only the one line that maps the old stored name may keep the old words
    for (const file of ['component/rep-ui.js', 'pages/team/representative/layout.jsx', 'pages/team/representative/page.jsx', 'api/representative.js', 'pages/js/representative.js']) {
        assert.doesNotMatch(read(file), /Student Hub/, file);
    }
    const store = read('lib/representative-store.js').split('\n').filter(line => /Student Hub/.test(line));
    assert.equal(store.length, 1);
});

test('the request-access page is kept out of search results like the rest of the workspace', async () => {
    const store = {
        async getSession() { return 'riya'; },
        async getStudentProfile() { return { username: 'riya', display_name: 'Riya', department_id: 7, department: 'Information Technology' }; },
        async initialize() {},
        async getRepresentativeDashboard() { return { request: null, dashboard: null, submissions: [], messages: [] }; },
        async getRepresentativeCourses() { return []; },
        async getResourceCategories() { return []; }
    };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/representative/page');
    const req = { app: { locals: { portalStore: store, security: { parseCookies: () => ({ sessionToken: 't' }) } } } };
    const res = { redirect() { throw new Error('should not redirect'); }, send(html) { this.html = html; return this; }, status() { return this; } };
    await handler(req, res);
    assert.match(res.html, /data-request-access/);
    assert.match(res.html, /<meta name="robots" content="noindex, nofollow">/);
});
