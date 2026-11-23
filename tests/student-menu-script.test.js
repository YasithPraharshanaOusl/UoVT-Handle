// The learning page frame and the menu script (portal-menu.js), run in a small fake page (no browser, no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function el(tag = 'div') {
    const e = { tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
        setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(n, f) { (this.listeners[n] ||= []).push(f); },
        classList: { toggle() {}, add() {} }, querySelectorAll: () => [], remove() {} };
    return e;
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(x => typeof x === 'string' && x);
const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const ANSWER = {
    categories: [{ slug: 'notes', label: '<i>Notes</i>', icon: '▧' }],
    pins: [{ resourceId: 5, label: '<b>Slides</b>', subject: 'Maths', url: 'javascript:alert(1)', category: 'Notes', icon: '★' }],
    announcements: [{ id: 4, severity: 'info', title: 'Hi', message: '<u>x</u>' }]
};

function run({ fetchImpl, stored = null, withMenu = true, noticeBox = true, href = 'https://x.test/account/learn?class=notes&semNumber=3', listSemester = null }) {
    const list = el('ul'); list.dataset.cacheKey = 'ullms-portal-v1-x-nimal';
    if (listSemester) list.dataset.semester = listSemester;
    const board = el('section'), notices = el('div');
    const memory = new Map(stored ? [['ullms-portal-v1-x-nimal', stored]] : []);
    const events = [];
    const where = { assigned: null };
    const sandbox = {
        console: { error() {} }, Object, Array, Set, JSON, String, Number, Promise, URL, encodeURIComponent, Error, RegExp,
        CustomEvent: class { constructor(name) { this.type = name; } },
        fetch: fetchImpl,
        sessionStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) },
        document: { getElementById: id => (withMenu ? ({ menuCategories: list, menuPins: board, menuNotices: noticeBox ? notices : null })[id] : null) || null, createElement: el },
        window: { location: { href, assign: u => { where.assigned = u; } }, dispatchEvent: e => events.push(e.type) }
    };
    vm.runInNewContext(read('pages/js/portal-menu.js'), sandbox);
    return { list, board, notices, memory, events, where };
}
const good = async () => ({ ok: true, status: 200, json: async () => ANSWER });

test('menu script: draws categories, Pin Board and notices from the API as text, keeps a copy, tells library.js', async () => {
    const { list, board, notices, memory, events } = run({ fetchImpl: good });
    await tick();
    const link = list.children[0].children[0];
    assert.equal(link.dataset.category, 'notes');
    assert.equal(link.dataset.label, '<i>Notes</i>');
    assert.equal(link.href, '/account/learn?class=notes&semNumber=3', 'the semester of the address is kept');
    assert.ok(texts(board).includes('<b>Slides</b>') && texts(board).includes('1/5'));
    assert.ok(texts(notices).includes('<u>x</u>') && texts(notices).includes('NOTICE'));
    assert.equal(JSON.parse(memory.get('ullms-portal-v1-x-nimal')).pins[0].resourceId, 5);
    assert.ok(events.includes('ullms-menu-ready'));
});

test('menu script: a pin with a link that is not https is not opened (the link goes nowhere)', async () => {
    const { board } = run({ fetchImpl: good });
    await tick();
    const anchor = board.children[1].children[0].children[0];
    assert.equal(anchor.href, '#');
    assert.equal(anchor.rel, 'noopener noreferrer');
});

test('menu script: a kept copy is drawn at once; 401 and 403 move the student on; an error keeps what is shown', async () => {
    const early = run({ stored: JSON.stringify(ANSWER), fetchImpl: async () => new Promise(() => {}) });
    assert.equal(early.list.children.length, 1);
    assert.ok(early.events.includes('ullms-menu-ready'));
    assert.equal((await (async () => { const r = run({ fetchImpl: async () => ({ ok: false, status: 401 }) }); await tick(); return r; })()).where.assigned, '/account/login');
    assert.equal((await (async () => { const r = run({ fetchImpl: async () => ({ ok: false, status: 403 }) }); await tick(); return r; })()).where.assigned, '/account/complete-profile');
    const offline = run({ stored: JSON.stringify(ANSWER), fetchImpl: async () => { throw new Error('offline'); } });
    await tick();
    assert.equal(offline.list.children.length, 1);
});

test('menu script: a page without the menu frame does nothing', () => {
    const { events, list } = run({ fetchImpl: good, withMenu: false });
    assert.deepEqual(events, []);
    assert.equal(list.children.length, 0);
});

test('the learning page is a frame: no menu data, no menu reads, both scripts in the right order; the menu is drawn by the script on every student page', () => {
    const page = read('pages/account.jsx');
    const learn = page.slice(page.indexOf("if (action !== 'learn')"), page.indexOf("console.error('Account route error:'"));
    assert.doesNotMatch(learn, /getResourceCategories|getStudentPins|getStudentAnnouncements|renderAnnouncementBanner|renderPinBoard/);
    assert.ok(learn.indexOf('/js/portal-menu.js') > 0 && learn.indexOf('/js/portal-menu.js') < learn.indexOf('/js/library.js'));
    assert.match(learn, /id="menuNotices"/);
    assert.doesNotMatch(page, /libraryLinks|renderPinBoard|renderAnnouncementBanner|DEFAULT_RESOURCE_CATEGORIES/, 'no server-drawn menu is left');
    assert.equal((page.match(/[$][{]renderStudentSidebar[(]/g) || []).length, 3, 'learn, settings and dashboard all use the frame');
});

test('library script reads the menu links again when the menu is drawn, and takes clicks from the menu list', () => {
    const lib = read('pages/js/library.js');
    assert.match(lib, /window\.addEventListener\('ullms-menu-ready'/);
    assert.match(lib, /getElementById\('menuCategories'\)/);
    assert.match(lib, /function readMenu\(\)/);
});

test('menu script on the settings page: no notice box is fine, and the links use the student\'s own semester', async () => {
    const { list, board, events } = run({ fetchImpl: good, noticeBox: false, href: 'https://x.test/account/settings', listSemester: '5' });
    await tick();
    assert.equal(list.children[0].children[0].href, '/account/learn?class=notes&semNumber=5');
    assert.ok(texts(board).includes('<b>Slides</b>'));
    assert.ok(events.includes('ullms-menu-ready'));
    const plain = run({ fetchImpl: good, href: 'https://x.test/account/settings?saved=profile' });
    await tick();
    assert.equal(plain.list.children[0].children[0].href, '/account/learn?class=notes&semNumber=1', 'no semester anywhere: 1');
});

test('the settings page is a frame too: no categories read, the menu shell and the script; the form itself is unchanged', () => {
    const page = read('pages/account.jsx');
    const handler = page.slice(page.indexOf('async function handleSettings'), page.indexOf('async function handleSettings') + 1200);
    assert.doesNotMatch(handler, /getResourceCategories/);
    const settings = page.slice(page.indexOf('function renderSettingsPage'));
    assert.match(settings, /renderStudentSidebar\(\{ active: 'settings'.*shell:/);
    assert.ok(settings.indexOf('/js/portal-menu.js') > 0);
    assert.match(settings, /action="\/account\/settings"|settings-tab/, 'the settings form markup is still there');
    assert.doesNotMatch(page.slice(page.indexOf('function renderSettingsPage'), page.indexOf('function renderSettingsPage') + 400), /categories/);
});

test('menu script draws the Pin Board a second time in the dashboard\'s main area when that box exists', () => {
    const script = read('pages/js/portal-menu.js');
    assert.match(script, /getElementById\('dashPins'\)/);
    assert.match(script, /if \(dashBoard\) renderPins\(dashBoard, pins\)/);
});
