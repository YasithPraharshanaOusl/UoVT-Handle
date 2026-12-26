// The learning library gets its data only through GET /api/student/library (no database, no express: stand-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { registerStudentApi } from '../api/student.js';
import { API_ROUTES } from '../api/registry.js';
import { clearLibraryCache } from '../lib/library-data.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const PROFILE = {
    username: 'nimal', display_name: 'Nimal', university_index_no: 'ET2024001', department: 'BST', faculty: 'Engineering Technology',
    university: 'ULLMS', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01',
    university_email: 'n@example.com', terms_accepted_at: '2026-01-01', telephone: null
};
function build(extra = {}, { mail = false } = {}) {
    const calls = [];
    const store = {
        initialize: async () => {},
        getSession: async token => (token === 'good' ? 'nimal' : null),
        getSystemSettings: async () => ({ emailVerificationRequired: false, requireAdminApproval: false }),
        findUser: async () => ({ username: 'nimal', emailVerified: true }),
        getStudentProfile: async () => PROFILE,
        getPortalDatabase: async department => { calls.push(['database', department]); return { lectureVideo: { 1: [{ title: 'Maths', links: [{ id: 5, url: 'https://x.lk', label: 'Open', type: 'yt' }] }] } }; },
        getStudentPins: async (username, department) => { calls.push(['pins', username, department]); return [{ resource_id: 5 }, { resource_id: '7' }, { resource_id: 'bad' }, { resource_id: -1 }]; },
        ...extra
    };
    let handler;
    const app = { locals: { portalStore: store, mailService: mail ? { isConfigured: () => true } : undefined }, get: (p, h) => { if (p === '/api/student/library') handler = h; } };
    registerStudentApi(app);
    return {
        calls,
        ask: async cookie => {
            const out = { headers: {}, status: 200, body: undefined };
            const res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
            await handler({ headers: { cookie: cookie || '' }, query: {}, secure: true, app }, res);
            return out;
        }
    };
}

test('signed in: the library of the student\'s department and the clean pinned ids, private (no-store)', async () => {
    clearLibraryCache();
    const { ask, calls } = build();
    const answer = await ask('sessionToken=good');
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['Cache-Control'], 'no-store');
    assert.deepEqual(Object.keys(answer.body), ['database', 'pinnedIds', 'lastVisitAt', 'myRatings']);
    assert.deepEqual(answer.body.pinnedIds, [5, 7], 'a word and a negative number are dropped');
    assert.equal(answer.body.database.lectureVideo[1][0].title, 'Maths');
    assert.deepEqual(calls.find(c => c[0] === 'database'), ['database', 2]);
    assert.deepEqual(calls.find(c => c[0] === 'pins'), ['pins', 'nimal', 2]);
});

test('no cookie, an unknown token or an unverified e-mail is 401 JSON and nothing is read', async () => {
    clearLibraryCache();
    const none = build();
    for (const cookie of ['', 'sessionToken=wrong', 'other=1']) {
        const answer = await none.ask(cookie);
        assert.equal(answer.status, 401, cookie);
        assert.equal(answer.headers['Cache-Control'], 'no-store');
        assert.equal(typeof answer.body.error, 'string');
    }
    assert.deepEqual(none.calls, []);
    const unverified = build({ getSystemSettings: async () => ({ emailVerificationRequired: true }), findUser: async () => ({ username: 'nimal', emailVerified: false }) }, { mail: true });
    assert.equal((await unverified.ask('sessionToken=good')).status, 401, 'verification is required and mail works: an unverified account is not let in');
    const noMail = build({ getSystemSettings: async () => ({ emailVerificationRequired: true }), findUser: async () => ({ username: 'nimal', emailVerified: false }) });
    assert.equal((await noMail.ask('sessionToken=good')).status, 200, 'no mail service: verification is off for that request (as in sign-in), so the account is not locked out');
});

test('a profile that is not complete is 403 with the page to go to; nothing of the library is read', async () => {
    clearLibraryCache();
    const { ask, calls } = build({ getStudentProfile: async () => ({ username: 'nimal' }) });
    const answer = await ask('sessionToken=good');
    assert.equal(answer.status, 403);
    assert.equal(answer.body.redirect, '/account/complete-profile');
    assert.deepEqual(calls, []);
});

test('the two reads are asked together, the department list is kept 30 s, a database failure is 503 JSON', async () => {
    clearLibraryCache();
    const log = [];
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const slow = (name, value) => async () => { log.push('start ' + name); await wait(40); log.push('end ' + name); return value; };
    const { ask } = build({ getPortalDatabase: slow('database', {}), getStudentPins: slow('pins', []) });
    const started = Date.now();
    await ask('sessionToken=good');
    assert.ok(Date.now() - started < 75, 'one wait, not two');
    assert.deepEqual(log.slice(0, 2).sort(), ['start database', 'start pins']);
    log.length = 0;
    await ask('sessionToken=good');
    assert.ok(!log.includes('start database'), 'the second ask comes from memory');

    clearLibraryCache();
    const original = console.error; console.error = () => {};
    try {
        const failed = await build({ getPortalDatabase: async () => { throw new Error('down'); } }).ask('sessionToken=good');
        assert.equal(failed.status, 503);
        assert.equal(failed.headers['Cache-Control'], 'no-store');
        assert.equal(typeof failed.body.error, 'string');
    } finally { console.error = original; }
});

test('registry: one student GET line for /api/student/library', () => {
    const lines = API_ROUTES.filter(r => r.path === '/api/student/library');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].method, 'GET');
    assert.equal(lines[0].access, 'student');
});

test('the learn page holds no library data: no database call, no data in the page, a data-label on each menu link, the script file', () => {
    const page = read('pages/account.jsx');
    const learn = page.slice(page.indexOf("if (action !== 'learn')"), page.indexOf("console.error('Account route error:'"));
    assert.doesNotMatch(learn, /getDatabase|getPortalDatabase|serializeForScript|portalData|headingMarkup|pinnedIds|<script>/);
    assert.match(learn, /<script src="\/js\/library-card\.js" defer><\/script>\s*<script src="\/js\/library\.js" defer><\/script>/);
    assert.match(learn, /id="library" data-category=.*data-semester=.*data-cache-key=/);
    assert.match(read('pages/js/portal-menu.js'), /link\.dataset\.category = category\.slug;\s*link\.dataset\.label = category\.label;/);
});

// ---------- the browser script, run in a small fake page ----------
function el(tag = 'div') {
    const e = { tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false, value: '',
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
        setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
        addEventListener(n, f) { (this.listeners[n] ||= []).push(f); },
        before() {}, insertBefore() {}, classList: { toggle() {}, add() {}, remove() {} }, querySelectorAll: () => [], querySelector: () => null };
    return e;
}
function runLibrary({ fetchImpl, stored = null }) {
    const root = el('main'); root.dataset = { category: 'lectureVideo', semester: '1', cacheKey: 'ullms-library-v4-x-nimal' };
    const search = el('input'), count = el('p'), results = el('div'), heading = el('div');
    const catLink = el('a'); catLink.dataset = { category: 'lectureVideo', label: 'Lecture videos' };
    const semLink = el('a'); semLink.dataset = { semester: '1' };
    const memory = new Map(stored ? [['ullms-library-v4-x-nimal', stored]] : []);
    const where = { assigned: null };
    const sandbox = {
        console: { error() {} }, Object, Array, Set, JSON, String, Number, Promise, URL, encodeURIComponent, Error,
        fetch: fetchImpl,
        sessionStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) },
        document: {
            getElementById: id => ({ library: root, resourceSearch: search, resourceCount: count, resourceResults: results })[id] || null,
            querySelectorAll: sel => (sel === 'a[data-category]' ? [catLink] : sel === '[data-semester]' ? [semLink] : []),
            querySelector: sel => (sel === '.content-heading' ? heading : null),
            createElement: el, createElementNS: (_, tag) => el(tag), body: el('body'), addEventListener() {}, contains: () => true
        },
        window: { location: { href: 'https://x.test/account/learn', assign: u => { where.assigned = u; } }, history: { pushState() {} }, addEventListener() {} }
    };
    sandbox.window.fetch = fetchImpl;
    vm.runInNewContext(read('pages/js/library-card.js'), sandbox);
    vm.runInNewContext(read('pages/js/library.js'), sandbox);
    return { results, count, heading, memory, where };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const ANSWER = { database: { lectureVideo: { 1: [{ title: '<b>Maths</b>', links: [{ id: 5, url: 'https://x.lk/a', label: 'Open', type: 'yt' }] }] } }, pinnedIds: [5] };
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(Boolean);

test('library script: shows "Loading…" first, then the subjects from the API as text, and keeps a copy for the next visit', async () => {
    const { results, memory, heading } = runLibrary({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ANSWER }) });
    assert.match(texts(results)[0], /Loading the library/);
    await tick();
    const all = texts(results);
    assert.ok(all.includes('<b>Maths</b>'), 'a subject title is shown as text, not markup');
    assert.ok(all.includes('Semester 1 subjects'));
    assert.equal(JSON.parse(memory.get('ullms-library-v4-x-nimal')).pinnedIds[0], 5);
    assert.equal(heading.children[0].textContent, 'Lecture videos');
    assert.equal(heading.children.length, 1, 'the compact heading does not repeat its title');
});

test('library script: a kept copy is shown at once, before the answer arrives', async () => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const { results } = runLibrary({ stored: JSON.stringify(ANSWER), fetchImpl: async () => { await gate; return { ok: true, status: 200, json: async () => ANSWER }; } });
    assert.ok(texts(results).includes('<b>Maths</b>'), 'shown from the copy while the API is still answering');
    release();
    await tick();
});

test('library script: 401 goes to sign-in, 403 to complete the profile, other errors show a message when nothing is shown', async () => {
    const run = async (status) => { const r = runLibrary({ fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }) }); await tick(); return r; };
    assert.equal((await run(401)).where.assigned, '/account/login');
    assert.equal((await run(403)).where.assigned, '/account/complete-profile');
    const failed = await run(503);
    assert.match(texts(failed.results)[0], /could not be loaded/);
    const offline = runLibrary({ fetchImpl: async () => { throw new Error('offline'); } });
    await tick();
    assert.match(texts(offline.results)[0], /could not be loaded/);
});

test('library script: when the network fails but a kept copy is shown, the copy stays', async () => {
    const { results } = runLibrary({ stored: JSON.stringify(ANSWER), fetchImpl: async () => { throw new Error('offline'); } });
    await tick();
    assert.ok(texts(results).includes('<b>Maths</b>'));
});

test('private ratings only include the signed-in student’s visible resources', async () => {
    clearLibraryCache();
    const {ask} = build({getStudentResourceRatings: async username => {
        assert.equal(username,'nimal');
        return [{resource_id:5,helpful:true},{resource_id:99,helpful:false}];
    }});
    assert.deepEqual((await ask('sessionToken=good')).body.myRatings, {'5':true});
});
