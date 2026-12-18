// "What's new" on the student dashboard: the newest links (added in the last 30 days) that this student may see.
// The store (lib/student-new-store.js), the dashboard answer (lib/dashboard-stats.js, api/student.js) and the panel (pages/js/dashboard.js).
// Run with:  npm test      (no database, no browser: stand-ins)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStudentNewStore, NEW_WINDOW_DAYS, NEW_LIMIT } from '../lib/student-new-store.js';
import { buildDashboard } from '../lib/dashboard-stats.js';
import { registerStudentApi } from '../api/student.js';
import { API_ROUTES } from '../api/registry.js';
import { clearLibraryCache } from '../lib/library-data.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-15T06:00:00Z');
const ago = days => new Date(NOW - days * DAY);
const row = (id, days, extra = {}) => ({
    resource_id: id, created_at: ago(days), category: 'notes', semester: 2, subject_title: 'Subject ' + id, link_type: 'drive', link_label: 'Link ' + id,
    link_url: 'https://x.example/' + id, category_label: 'Notes', category_icon: 'N', ...extra
});

// ---------- the store ----------
function storeWith(rows) {
    const queries = [];
    const store = createStudentNewStore({ getPool: () => ({ query: async (sql, params) => { queries.push({ sql, params }); return { rows }; } }) });
    return { store, queries };
}

test('the store reads the newest rows this student may see, with plain SQL that is the same on PostgreSQL and MySQL', async () => {
    const { store, queries } = storeWith([]);
    await store.getStudentNewResources(2, 9);
    assert.deepEqual(queries[0].params, [2, 9]);
    const sql = queries[0].sql;
    assert.match(sql, /FROM portal_resources AS resource/);
    assert.match(sql, /JOIN portal_resource_categories AS category ON category\.slug = resource\.category AND category\.active = TRUE/);
    assert.match(sql, /resource\.active = TRUE/);
    assert.match(sql, /portal_resource_departments/, 'only what this student may see today (the library rule)');
    assert.match(sql, /admin_only/, 'an admin-only link is never shown');
    assert.match(sql, /ORDER BY resource\.created_at DESC, resource\.id DESC/);
    assert.match(sql, /LIMIT 40/);
    assert.doesNotMatch(sql, /INTERVAL|NOW\(\)|CURRENT_TIMESTAMP|GROUP BY|DISTINCT ON/, 'no date arithmetic in SQL: the age is checked in the code');
    assert.equal(NEW_WINDOW_DAYS, 30);
    assert.equal(NEW_LIMIT, 6);
});

test('only links added in the last 30 days, at most six, newest first as the database sorted them', async () => {
    const rows = [row(1, 0.1), row(2, 3), row(3, 10), row(4, 29.5), row(5, 31), row(6, 100), row(7, 2), row(8, 2), row(9, 2)];
    const { store } = storeWith(rows);
    assert.deepEqual((await store.getStudentNewResources(2, null, { now: NOW })).map(item => item.resource_id), [1, 2, 3, 4, 7, 8], 'older than 30 days is left out; six at most');
    assert.deepEqual((await store.getStudentNewResources(2, null, { now: NOW, limit: 2 })).map(item => item.resource_id), [1, 2]);
    assert.deepEqual((await store.getStudentNewResources(2, null, { now: NOW, days: 5 })).map(item => item.resource_id), [1, 2, 7, 8, 9]);
    assert.deepEqual((await store.getStudentNewResources(2, null, { now: NOW, days: 'x', limit: 'y' })).length, 6, 'nonsense options fall back to the defaults');
    assert.equal((await store.getStudentNewResources(2, null, { now: NOW, limit: 4 })).length, 4);
    const crowd = storeWith(Array.from({ length: 30 }, (_, index) => row(index + 1, 1))).store;
    assert.equal((await crowd.getStudentNewResources(2, null, { now: NOW, limit: 9999 })).length, 20, 'the limit is capped at 20');
});

test('a bad date is skipped, and a date a day ahead (another clock) is kept but three days ahead is not', async () => {
    const rows = [row(1, 1), row(2, -0.5), row(3, -3), { ...row(4, 1), created_at: null }, { ...row(5, 1), created_at: 'garbage' }, { ...row(6, 1), created_at: ago(1).toISOString() }];
    const { store } = storeWith(rows);
    assert.deepEqual((await store.getStudentNewResources(2, 9, { now: NOW })).map(item => item.resource_id), [1, 2, 6]);
});

test('without options it uses the clock of this server', async () => {
    const { store } = storeWith([{ ...row(1, 0), created_at: new Date() }, { ...row(2, 0), created_at: new Date(Date.now() - 40 * DAY) }]);
    assert.deepEqual((await store.getStudentNewResources(2)).map(item => item.resource_id), [1]);
});

// ---------- the answer ----------
const profile = { current_semester: 2, department: 'BST', display_name: 'Nimal' };
const activity = { created_at: new Date(), login_count: 1 };

test('the dashboard answer carries up to six clean items under whatsNew', () => {
    const answer = buildDashboard(profile, activity, {}, [], [], [row(1, 2), row(2, 3), row(3, 4), row(4, 5), row(5, 6), row(6, 7), row(7, 8)]);
    assert.equal(answer.whatsNew.length, 6);
    assert.deepEqual(answer.whatsNew[0], {
        resourceId: 1, label: 'Link 1', subject: 'Subject 1', url: 'https://x.example/1', category: 'Notes', categorySlug: 'notes', semester: 2, icon: 'N', addedAt: ago(2).toISOString()
    });
    assert.deepEqual(buildDashboard(profile, activity, {}, []).whatsNew, [], 'no list given: an empty one');
    assert.deepEqual(buildDashboard(profile, activity, {}, [], [], 'nonsense').whatsNew, []);
});

test('a missing or bad value becomes a safe one (empty text, no semester)', () => {
    const [item] = buildDashboard(profile, activity, {}, [], [], [{ resource_id: 9, created_at: 'garbage', link_url: 'https://z.example', semester: null }]).whatsNew;
    assert.equal(item.addedAt, '');
    assert.equal(item.label, 'Resource');
    assert.equal(item.category, 'Other');
    assert.equal(item.icon, '★');
    assert.equal(item.semester, null);
    assert.equal(item.subject, '');
    const [zero] = buildDashboard(profile, activity, {}, [], [], [{ resource_id: 1, semester: 0, link_url: 'https://z.example', created_at: ago(1) }]).whatsNew;
    assert.equal(zero.semester, 0, 'semester 0 is Common, not "none"');
    const [text] = buildDashboard(profile, activity, {}, [], [], [{ resource_id: 1, semester: 'abc', link_url: 'https://z.example' }]).whatsNew;
    assert.equal(text.semester, null);
});

// ---------- the route ----------
function dashboardApi(extra) {
    clearLibraryCache();
    const store = {
        initialize: async () => {}, getSession: async token => (token === 'good' ? 'nimal' : null), getSystemSettings: async () => ({ emailVerificationRequired: false }),
        getStudentProfile: async () => ({ username: 'nimal', display_name: 'Nimal', university_index_no: 'ET1', department: 'BST', faculty: 'F', university: 'U', university_id: 1, department_id: 2, degree_course_id: 9, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01', university_email: 'n@example.com', terms_accepted_at: '2026-01-01' }),
        getStudentActivity: async () => ({ created_at: new Date(), previous_login_at: null, login_count: 1 }), getPortalDatabase: async () => ({}), getResourceCategories: async () => [], ...extra
    };
    let handler;
    registerStudentApi({ locals: { portalStore: store }, get: (p, h) => { if (p === '/api/student/dashboard') handler = h; } });
    return async () => {
        const out = { status: 200, body: undefined };
        const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
        await handler({ headers: { cookie: 'sessionToken=good' }, query: {}, secure: true, app: { locals: { portalStore: store } } }, res);
        return out;
    };
}

test('the dashboard route reads what is new for this department and course; if that fails the rest still shows', async () => {
    const calls = [];
    const ok = await dashboardApi({ getStudentNewResources: async (...args) => { calls.push(args); return [row(1, 1)]; } })();
    assert.deepEqual(calls[0], [2, 9]);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.whatsNew.length, 1);
    assert.equal(ok.body.whatsNew[0].label, 'Link 1');
    const failing = await dashboardApi({ getStudentNewResources: async () => { throw new Error('down'); } })();
    assert.equal(failing.status, 200);
    assert.deepEqual(failing.body.whatsNew, []);
    assert.equal(failing.body.name, 'Nimal', 'the rest of the dashboard is there');
    assert.deepEqual((await dashboardApi({})()).body.whatsNew, [], 'a store without the function adds none');
});

test('the route list and the real store know about it', async () => {
    const route = API_ROUTES.find(item => item.method === 'GET' && item.path === '/api/student/dashboard');
    assert.match(route.answers, /recent, whatsNew/);
    assert.match(route.summary, /what is new/);
    const { createPortalStore } = await import('../lib/portal-store.js');
    assert.equal(typeof createPortalStore().getStudentNewResources, 'function');
});

// ---------- the panel (dashboard.js in a small fake page) ----------
function el(tag = 'div') {
    return {
        tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, style: {}, hidden: false, href: '', listeners: {},
        append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; }, setAttribute(name, value) { this.attrs[name] = value; },
        addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    };
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(text => typeof text === 'string' && text);
const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const BASE = {
    name: 'Nimal', semester: '2', department: 'BST', faculty: 'Eng', university: 'ULLMS',
    stats: { memberDays: 1, memberSince: '1 Nov 2026', loginCount: 1, lastLogin: '', subjectsThisSemester: 1, linksThisSemester: 2, profilePercent: 100 },
    categories: [], bySemester: [{ semester: 2, subjects: 1 }]
};
function runDashboard(answer, { withPanel = true } = {}) {
    const ids = ['dashName', 'dashSubtitle', 'dashProfile', 'dashStats', 'dashLibraryTitle', 'dashCategories', 'dashBars', ...(withPanel ? ['dashNewPanel', 'dashNew', 'dashNewMore'] : [])];
    const nodes = Object.fromEntries(ids.map(id => [id, el(id === 'dashNewMore' ? 'a' : id === 'dashNew' ? 'ul' : 'div')]));
    if (withPanel) nodes.dashNewPanel.hidden = true;
    const root = el('main'); root.dataset.cacheKey = 'ullms-dashboard-v1-x-nimal';
    const fetched = [];
    const sandbox = {
        // the clock stands still at NOW, so "added today" does not depend on the day the test is run
        console: { error() {} }, Object, Array, Math, JSON, String, Number, Promise, Date: class extends Date { static now() { return NOW; } }, encodeURIComponent, Error, RegExp,
        fetch: async (url, options) => { fetched.push({ url, options }); return url === '/api/student/dashboard' ? { ok: true, status: 200, json: async () => answer } : { ok: true, status: 200, json: async () => ({}) }; },
        sessionStorage: { getItem: () => null, setItem() {} },
        document: { getElementById: id => (id === 'dashboard' ? root : nodes[id] || null), createElement: el },
        window: { location: { assign() {} } }
    };
    vm.runInNewContext(read('pages/js/dashboard.js'), sandbox);
    return { nodes, fetched };
}
const item = (id, days, extra = {}) => ({ resourceId: id, label: 'Slides ' + id, subject: 'Maths', url: 'https://x.example/' + id, category: 'Notes', categorySlug: 'notes', semester: 2, icon: 'N', addedAt: ago(days).toISOString(), ...extra });

test('the panel shows each new link as a card with subject, category and how long ago, and opens the library for the current semester', async () => {
    const { nodes } = runDashboard({ ...BASE, whatsNew: [item(1, 0.2), item(2, 1.5), item(3, 12), item(4, 70)] });
    await tick();
    assert.equal(nodes.dashNewPanel.hidden, false);
    assert.equal(nodes.dashNew.children.length, 4);
    const first = nodes.dashNew.children[0].children[0];
    assert.equal(first.className, 'dash-recent-item');
    assert.equal(first.href, 'https://x.example/1');
    assert.equal(first.target, '_blank');
    assert.equal(first.rel, 'noopener noreferrer');
    assert.deepEqual(texts(first), ['N', 'Slides 1', 'Maths · Notes · added today']);
    assert.ok(texts(nodes.dashNew.children[1]).includes('Maths · Notes · added yesterday'));
    assert.ok(texts(nodes.dashNew.children[2]).includes('Maths · Notes · added 12 days ago'));
    assert.ok(texts(nodes.dashNew.children[3]).includes('Maths · Notes · added 2 months ago'));
    assert.equal(nodes.dashNewMore.href, '/account/learn?semNumber=2');
});

test('a click on a new link is counted like any open in the library', async () => {
    const { nodes, fetched } = runDashboard({ ...BASE, whatsNew: [item(7, 1)] });
    await tick();
    const link = nodes.dashNew.children[0].children[0];
    link.listeners.click[0]();
    const click = fetched.find(call => call.url === '/api/resource-click');
    assert.ok(click);
    assert.equal(click.options.method, 'POST');
    assert.deepEqual(JSON.parse(click.options.body), { resourceId: 7 });
    assert.equal(click.options.keepalive, true);
    assert.equal(click.options.credentials, 'same-origin');
});

test('the panel stays hidden with nothing new, with only links that are not https, and with an answer kept by an older version', async () => {
    for (const answer of [{ ...BASE, whatsNew: [] }, { ...BASE, whatsNew: [item(1, 1, { url: 'javascript:alert(1)' }), item(2, 1, { url: 'http://x.example' }), item(3, 1, { url: '' })] }, { ...BASE }, { ...BASE, whatsNew: 'oops' }]) {
        const { nodes } = runDashboard(answer);
        await tick();
        assert.equal(nodes.dashNewPanel.hidden, true, JSON.stringify(answer.whatsNew));
        assert.equal(nodes.dashNew.children.length, 0);
    }
});

test('at most six are drawn, and text from the database is never read as markup', async () => {
    const many = Array.from({ length: 9 }, (_, index) => item(index + 1, 1));
    const { nodes } = runDashboard({ ...BASE, whatsNew: many });
    await tick();
    assert.equal(nodes.dashNew.children.length, 6);
    const hostile = runDashboard({ ...BASE, whatsNew: [item(1, 1, { label: '<img src=x onerror=alert(1)>', subject: '<b>x</b>' })] });
    await tick();
    assert.ok(texts(hostile.nodes.dashNew).includes('<img src=x onerror=alert(1)>'), 'it is text, not an element');
    assert.doesNotMatch(read('pages/js/dashboard.js').slice(read('pages/js/dashboard.js').indexOf('function drawNew')), /innerHTML|insertAdjacentHTML/);
});

test('a page without the panel still draws everything else', async () => {
    const { nodes } = runDashboard({ ...BASE, whatsNew: [item(1, 1)] }, { withPanel: false });
    await tick();
    assert.equal(nodes.dashName.textContent, 'Hi, Nimal!');
});

// ---------- the page ----------
test('the dashboard page has the empty panel (hidden), its own heading and a link to the library; nothing else moved', () => {
    const page = read('pages/account.jsx');
    assert.match(page, /<section class="dash-panel dash-new-panel" id="dashNewPanel" aria-labelledby="dashNewTitle" hidden><h2 id="dashNewTitle">What's new<\/h2>/);
    assert.match(page, /<ul class="dash-recent dash-new" id="dashNew"><\/ul><a class="dash-new-more" id="dashNewMore" href="\/account\/learn">Open the library →<\/a><\/section>/);
    assert.ok(page.indexOf('id="dashRecentPanel"') < page.indexOf('id="dashNewPanel"') && page.indexOf('id="dashNewPanel"') < page.indexOf('class="dash-overview-grid"'), 'it comes after "Continue where you left off" and before the numbers');
    const css = read('pages/css/dashboard-calm.css');
    assert.match(css, /\.dash-new-more/);
    assert.match(css, /\.dash-panel\[hidden\] \{ display: none; \}/, 'a hidden panel stays hidden whatever else sets its display');
});

test('the dashboard and the library load the shared search pieces in the right order, and the search boxes offer recent searches', () => {
    const page = read('pages/account.jsx');
    const library = page.slice(page.indexOf('async function handleLearn') >= 0 ? page.indexOf('async function handleLearn') : 0);
    for (const html of [page]) {
        assert.equal((html.match(/<script src="\/js\/student-kit\.js" defer><\/script>/g) || []).length, 2, 'the library and the dashboard');
        assert.equal((html.match(/<script src="\/js\/tv-keypad\.js" defer><\/script>/g) || []).length, 2);
        assert.equal((html.match(/<link href="\/css\/student-kit\.css" rel="stylesheet">/g) || []).length, 2);
        assert.equal((html.match(/<datalist id="recentSearches"><\/datalist>/g) || []).length, 2);
    }
    assert.match(page, /<input id="dashSearch" type="search" name="q" maxlength="80" placeholder="Search subjects…" autocomplete="off" list="recentSearches">/);
    assert.match(page, /<input id="resourceSearch" type="search" placeholder="Search subjects\.\.\." autocomplete="off" list="recentSearches">/);
    assert.ok(page.indexOf('/js/student-kit.js') < page.indexOf('/js/library-card.js'), 'the kit loads before the library script');
    assert.ok(page.indexOf('/js/library.js') < page.indexOf('/js/tv-keypad.js'), 'the keypad loads after the scripts whose search box it uses');
    assert.ok(library.length > 0);
});
