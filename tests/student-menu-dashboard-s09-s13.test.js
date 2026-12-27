// S-09 (dashboard search), S-11 (empty sections last in the menu), S-12 (menu folds on a phone), S-13 (bars switch).
// No browser here, so the scripts run against small stand-ins and the markup and styles are checked as text; the real look
// (10 themes, 1280px and 390px) is S-14 and is checked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { registerStudentApi } from '../api/student.js';
import { periodCounts, clearLibraryCache } from '../lib/library-data.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const page = read('pages/account.jsx');

// ---------- S-12: the phone fold
test('S-12: the sidebar scroll shell contains the native menu, open in markup, within its line budget', () => {
    assert.match(page, /<aside class="portal-sidebar"><div class="sidebar-scroll-shell"><details class="sidebar-fold" id="sidebarFold" open><summary class="sidebar-fold-toggle">/);
    assert.match(page, /<\/details><nav class="sidebar-dot-rail"[^>]*hidden><\/nav><\/div><\/aside>`;/);
    assert.ok(page.split('\n').length - 1 <= JSON.parse(read('tests/file-size-baseline.json'))['pages/account.jsx'], 'account.jsx stays within its line budget');
    const links = page.match(/\/css\/portal-menu\.css/g) || [];
    assert.equal(links.length, 3, 'dashboard, learning library and settings load the menu stylesheet');
});

test('S-12: the stylesheet hides the button on a wide screen, shows it up to 700px, and uses tokens only', () => {
    const css = read('pages/css/portal-menu.css');
    assert.match(css, /\.sidebar-fold > summary \{ display: none; \}/);
    assert.match(css, /@media \(max-width: 700px\)[\s\S]*\.sidebar-fold > summary \{[\s\S]*display: flex/);
    assert.match(css, /min-height: 48px/, 'a comfortable thumb target');
    assert.match(css, /:focus-visible/);
    assert.match(css, /::details-content \{ content-visibility: visible; \}/);
    assert.doesNotMatch(css.replace(/var\([^)]*\)/g, ''), /#[0-9a-fA-F]{3,8}\b/, 'no colour outside a var() fallback');
});

function foldHarness(phoneNow) {
    const fold = { open: true, listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
    let changeHandler = null;
    const phone = { matches: phoneNow, addEventListener: (type, fn) => { if (type === 'change') changeHandler = fn; } };
    const el = () => ({ children: [], append() {}, replaceChildren() {}, addEventListener() {}, setAttribute() {}, classList: { toggle() {} }, dataset: {}, style: {} });
    const sandbox = {
        window: { matchMedia: query => { assert.equal(query, '(max-width: 700px)'); return phone; }, location: { search: '', href: 'https://x.lk/account' }, addEventListener() {} },
        document: { getElementById: id => (id === 'sidebarFold' ? fold : null), createElement: el },
        sessionStorage: { getItem: () => null, setItem() {} }, fetch: () => new Promise(() => {}), URL, URLSearchParams
    };
    vm.runInNewContext(read('pages/js/portal-menu.js'), sandbox);
    return { fold, phone, change: () => changeHandler };
}

test('S-12: on a phone the menu starts folded, on a wide screen open, and it follows the screen size', () => {
    const phone = foldHarness(true);
    assert.equal(phone.fold.open, false);
    phone.phone.matches = false; phone.change()();
    assert.equal(phone.fold.open, true, 'a wide window opens it again');
    assert.equal(foldHarness(false).fold.open, true);
});

test('S-12: choosing a library section on a phone folds the menu again, and not on a wide screen', () => {
    const made = foldHarness(true);
    made.fold.open = true;
    const target = { closest: selector => (selector === 'a[data-category]' ? target : null) };
    made.fold.listeners.click({ target });
    assert.equal(made.fold.open, false);
    const wide = foldHarness(false);
    wide.fold.listeners.click({ target });
    assert.equal(wide.fold.open, true);
});

// ---------- S-11: empty sections last
test('S-11: periodCounts lists only the periods that hold subjects', () => {
    const database = { notes: { '1': [{ title: 'a' }, { title: 'b' }], '3': [], '6': [{ title: 'c' }], x: [{ title: 'bad key' }] } };
    assert.deepEqual(periodCounts(database, 'notes'), { '1': 2, '6': 1 });
    assert.deepEqual(periodCounts(database, 'missing'), {});
    assert.deepEqual(periodCounts(null, 'notes'), {});
});

function portalApi(extra = {}) {
    const store = {
        initialize: async () => {}, getSession: async token => (token === 'good' ? 'nimal' : null),
        getSystemSettings: async () => ({ emailVerificationRequired: false }), findUser: async () => ({ username: 'nimal', emailVerified: true }),
        getStudentProfile: async () => ({ username: 'nimal', display_name: 'Nimal', university_index_no: 'ET1', department: 'BST', faculty: 'F', university: 'U', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01', university_email: 'n@example.com', terms_accepted_at: '2026-01-01' }),
        getResourceCategories: async () => [{ slug: 'notes', label: 'Notes', icon: 'N' }, { slug: 'papers', label: 'Papers', icon: 'P' }],
        getStudentPins: async () => [], getStudentAnnouncements: async () => [], ...extra
    };
    let handler;
    registerStudentApi({ locals: { portalStore: store }, get: (p, h) => { if (p === '/api/student/portal') handler = h; } });
    return async () => {
        const out = { status: 200, body: undefined };
        const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
        await handler({ headers: { cookie: 'sessionToken=good' }, query: {}, secure: true, app: { locals: { portalStore: store } } }, res);
        return out;
    };
}

test('S-11: the portal answer says how many subjects each section holds per period; a failing library read only drops that', async () => {
    clearLibraryCache();
    const ok = await portalApi({ getPortalDatabase: async () => ({ notes: { '2': [{ title: 'x', links: [] }] }, papers: {} }) })();
    assert.deepEqual(ok.body.categories.map(item => item.periods), [{ '2': 1 }, {}]);
    clearLibraryCache();
    const down = await portalApi({ getPortalDatabase: async () => { throw new Error('down'); } })();
    assert.equal(down.status, 200);
    assert.ok(down.body.categories.every(item => !('periods' in item)), 'nothing is dimmed when the counts are unknown');
    clearLibraryCache();
});

function el() {
    return { children: [], className: '', textContent: '', dataset: {}, attrs: {}, hidden: false, append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
        setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, classList: { toggle() {}, add() {} }, querySelectorAll: () => [], remove() {} };
}
function drawMenu(answer, href) {
    const list = el(); list.dataset.cacheKey = 'ullms-portal-v1-x-nimal';
    const sandbox = {
        console: { error() {} }, Object, Array, Set, JSON, String, Number, Promise, URL, encodeURIComponent, Error, RegExp,
        CustomEvent: class { constructor(name) { this.type = name; } }, fetch: () => new Promise(() => {}),
        sessionStorage: { getItem: () => JSON.stringify(answer), setItem() {}, removeItem() {} },
        document: { getElementById: id => ({ menuCategories: list, menuPins: el(), menuNotices: el() })[id] || null, createElement: el },
        window: { location: { href, assign() {} }, dispatchEvent() {} }
    };
    vm.runInNewContext(read('pages/js/portal-menu.js'), sandbox);
    return list.children.map(item => item.children[0]);
}
const MENU = [
    { slug: 'notes', label: 'Notes', icon: 'N', periods: { '3': 2 } },
    { slug: 'papers', label: 'Papers', icon: 'P', periods: { '1': 1 } },
    { slug: 'videos', label: 'Videos', icon: 'V', periods: { '3': 1, '4': 1 } },
    { slug: 'handbook', label: 'Handbook', icon: 'H', periods: {} }
];

test('S-11: a section with nothing in the chosen period is marked, while keeping a stable menu order', () => {
    const links = drawMenu({ categories: MENU, pins: [], announcements: [] }, 'https://x.test/account/learn?class=notes&semNumber=3');
    assert.deepEqual(links.map(link => link.dataset.category), ['notes', 'papers', 'videos', 'handbook']);
    assert.deepEqual(links.map(link => link.className), ['', 'is-empty', '', 'is-empty']);
    assert.equal(links[1].title, 'Nothing added yet');
    const other = drawMenu({ categories: MENU, pins: [], announcements: [] }, 'https://x.test/account/learn?class=notes&semNumber=1');
    assert.deepEqual(other.map(link => link.dataset.category), ['notes', 'papers', 'videos', 'handbook'], 'order stays stable');
    assert.deepEqual(other.map(link => link.className), ['is-empty', '', 'is-empty', 'is-empty'], 'the period decides which ones are marked empty');
});

test('S-11: a kept copy from before the counts existed dims nothing and keeps the old order', () => {
    const old = MENU.map(({ periods, ...rest }) => rest);
    const links = drawMenu({ categories: old, pins: [], announcements: [] }, 'https://x.test/account/learn?semNumber=3');
    assert.deepEqual(links.map(link => link.dataset.category), ['notes', 'papers', 'videos', 'handbook']);
    assert.ok(links.every(link => link.className === ''));
});

test('S-11: the library tells the menu only when the period changes, and the open section never looks empty', () => {
    const library = read('pages/js/library.js');
    assert.match(library, /announcedPeriod === state\.semester/);
    assert.match(read('pages/js/portal-menu.js'), /'ullms-period-change'/);
    assert.match(read('pages/css/portal-menu.css'), /a\.is-empty:not\(\.active\)/);
});

// ---------- S-13: the bars switch
test('S-13: the switch sits next to the bars heading and the bars redraw from the kept answer', () => {
    assert.match(page, /<h2>Subjects available per [^\n]*<\/h2><label class="dash-switch"><input type="checkbox" role="switch" id="dashBarsOnly">/);
    const script = read('pages/js/dashboard.js');
    assert.match(script, /bySemester\.filter\(item => item\.subjects > 0\)/);
    assert.match(script, /Math\.max\(1, \.\.\.bySemester\.map/, 'the scale stays that of the whole list');
    assert.match(script, /sessionStorage\.setItem\(BARS_KEY/);
    assert.ok(!/localStorage/.test(script), 'student pages keep nothing in localStorage');
});

// ---------- S-09: the dashboard search
test('S-09: the dashboard has a labelled search form that opens the library with the words and the semester', () => {
    assert.match(page, /<form class="dash-search" action="\/account\/learn" method="get" role="search">/);
    assert.match(page, /<label class="dash-search-label" for="dashSearch">Search the library<\/label>/);
    assert.match(page, /<input id="dashSearch" type="search" name="q" maxlength="80"/);
    assert.match(page, /<input type="hidden" name="semNumber" value="\$\{semester\}">/);
});

test('S-09: the library reads ?q, jumps once to the first section with a match, and lists the other sections that match', () => {
    const script = read('pages/js/library.js');
    assert.match(script, /startUrl\.searchParams\.get\('q'\)/);
    assert.match(script, /pendingJump = !!startWords && !startUrl\.searchParams\.get\('class'\)/, 'a named section in the address is never overridden');
    assert.match(script, /Also found in: /);
    assert.match(script, /replaceState/);
    const css = read('pages/css/library-cards.css');
    assert.match(css, /\.search-elsewhere/);
});
