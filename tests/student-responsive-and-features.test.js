// Tests for Student UI multi-device polish (Mobile, Desktop, Smart TV) and new student features:
// - Token-only responsive CSS (0 raw hex), mobile swipeable semester tabs, 44px touch targets, 1600px/2100px Smart TV scale, TV/Focus mode
// - CSS gzip budget stays well under 40 KB across Dashboard, Library, and Settings
// - TV/Focus mode, Keyboard/TV shortcuts dialog, '/' search jump, 'F' focus toggle, sidebar D-pad navigation in portal-menu.js
// - Clickable semester bars and quick action bar in dashboard.js
// - Platform filter chips, one-tap Copy link (card + details drawer), and Arrow-key semester tab navigation in library.js
// Run with:  npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { rawHexCount } from './css-colour-ratchet.test.js';
import { SITE_PHRASES } from '../lib/site-phrases.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('student-responsive.css uses theme tokens only, has no !important, and covers mobile, desktop, and Smart TV', () => {
    const css = read('pages/css/student-responsive.css');
    assert.equal(rawHexCount(css), 0);
    assert.ok(!css.includes('!important'));

    // Mobile: horizontal swipeable semester tabs + 44px touch targets
    assert.match(css, /@media \(max-width: 700px\)[\s\S]*\.semester-tabs-list[\s\S]*flex-wrap:\s*nowrap[\s\S]*overflow-x:\s*auto[\s\S]*scroll-snap-type:\s*x proximity/);
    assert.match(css, /@media \(max-width: 700px\)[\s\S]*min-height:\s*44px/);

    // No float overlap on top utility bar / bell, and dashboard overview stacks on tablet & mobile
    assert.ok(!/\.student-tools-bar\s*\{[^}]*float:\s*right/.test(css), 'tools bar must not float right beside hero');
    assert.match(css, /\.student-tools-bar\s*\{[^}]*padding-right:\s*52px/);
    assert.match(css, /\.student-tools-bar\s*~\s*\.account-bell/);
    assert.match(css, /@media \(max-width: 960px\)[\s\S]*\.dash-overview-grid[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\)/);

    const accountCss = read('pages/css/account.css');
    const overviewBaseIdx = accountCss.indexOf('.dash-overview-grid { display: grid;');
    const overviewMobileIdx = accountCss.lastIndexOf('.dash-overview-grid { grid-template-columns: 1fr;');
    assert.ok(overviewBaseIdx !== -1 && overviewMobileIdx > overviewBaseIdx, 'mobile 1-col .dash-overview-grid rule comes after desktop rule');

    // Smart TV / large display: 1600px and 2100px breakpoints + TV Focus mode + clear focus rings
    assert.match(css, /@media \(min-width: 1600px\)[\s\S]*width:\s*min\(100%, 1680px\)/);
    assert.match(css, /@media \(min-width: 2100px\)[\s\S]*width:\s*min\(100%, 1920px\)/);
    assert.match(css, /body\.is-tv-focus \.portal-sidebar\s*\{\s*display:\s*none;/);
    assert.match(css, /:focus-visible[\s\S]*outline:\s*4px solid var\(--t-focus/);
});

test('pages/account.jsx stays within its updated line budget and loads student-responsive.css on dashboard, library, and settings', () => {
    const page = read('pages/account.jsx');
    assert.ok(page.split('\n').length - 1 <= 1601, 'account page stays within its line budget');
    assert.equal((page.match(/href="\/css\/student-responsive\.css"/g) || []).length, 3);
});

test('all student pages stay safely under the 40 KB gzip CSS budget with student-responsive.css included', () => {
    const gz = name => zlib.gzipSync(fs.readFileSync(path.join(root, 'pages', 'css', name))).length;
    const shared = gz('theme.css') + gz('styles.css') + gz('loading.css') + gz('global.css') + gz('account.css') + gz('account-bell.css') + gz('portal-menu.css') + gz('student-responsive.css');
    const dashboard = shared + gz('dashboard-calm.css');
    const library = shared + gz('library-cards.css');
    const settings = shared + gz('settings-tabs.css') + gz('degree.css');

    for (const [label, size] of [['dashboard', dashboard], ['library', library], ['settings', settings]]) {
        assert.ok(size < 40 * 1024, `${label} CSS exceeded 40 KB gzip: ${(size / 1024).toFixed(2)} KB`);
    }
});

test('portal-menu.js provides TV/Focus toggle, shortcuts dialog, "/" search jump, and "F" toggle without innerHTML or localStorage', () => {
    const js = read('pages/js/portal-menu.js');
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(js));
    assert.ok(!/localStorage/.test(js));

    const listeners = { doc: {}, win: {} };
    const classes = new Set();
    let focusedEl = null;
    const makeEl = (tag = 'div') => {
        const node = {
            tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, listeners: {}, hidden: false,
            disabled: false, style: {}, id: '', type: '', tabIndex: 0,
            classList: {
                toggle(name, force) {
                    const add = force === undefined ? !classes.has(name) : !!force;
                    if (name === 'is-tv-focus') { if (add) classes.add(name); else classes.delete(name); }
                },
                add() { }
            },
            append(...items) { items.forEach(item => { if (item && typeof item === 'object') item.parentNode = node; }); node.children.push(...items); },
            before(item) { node._before = item; },
            replaceChildren(...items) { node.children = items; },
            setAttribute(k, v) { node.attrs[k] = v; },
            addEventListener(name, fn) { (node.listeners[name] ||= []).push(fn); },
            querySelector(sel) {
                if (sel === '.student-shortcuts-close') return node._closeBtn || findByClass(node, 'student-shortcuts-close');
                return null;
            },
            querySelectorAll() { return []; },
            focus() { focusedEl = node; },
            select() { },
            contains: () => true
        };
        return node;
    };
    const findByClass = (rootNode, cls) => {
        if (!rootNode || typeof rootNode !== 'object') return null;
        if (String(rootNode.className || '').split(/\s+/).includes(cls)) return rootNode;
        for (const child of rootNode.children || []) {
            const hit = findByClass(child, cls);
            if (hit) return hit;
        }
        return null;
    };

    const bellSlot = makeEl('div');
    const searchInput = makeEl('input');
    const body = makeEl('body');
    body.classList = {
        toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }
    };
    const session = new Map();
    const dispatched = [];

    const sandbox = {
        console: { error() { } }, Object, Array, Set, Map, JSON, String, Number, Promise, URL, encodeURIComponent, Error, RegExp,
        CustomEvent: class { constructor(name, opts) { this.type = name; this.detail = opts?.detail; } },
        fetch: async () => ({ ok: true, status: 200, json: async () => ({ categories: [], pins: [], announcements: [] }) }),
        sessionStorage: { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: k => session.delete(k) },
        document: {
            body,
            documentElement: { style: {}, lang: 'en' },
            activeElement: null,
            contains: () => true,
            createElement: makeEl,
            getElementById: id => ({
                menuCategories: makeEl('ul'),
                menuPins: makeEl('section'),
                menuNotices: makeEl('div'),
                accountBell: bellSlot,
                resourceSearch: searchInput
            })[id] || null,
            querySelector: () => null,
            addEventListener: (name, fn) => { (listeners.doc[name] ||= []).push(fn); }
        },
        window: {
            location: { href: 'https://x.test/account/learn', assign() { } },
            addEventListener: (name, fn) => { (listeners.win[name] ||= []).push(fn); },
            dispatchEvent: evt => dispatched.push(evt)
        }
    };

    vm.runInNewContext(js, sandbox);
    assert.ok(bellSlot._before && bellSlot._before.id === 'studentToolsBar', 'tools bar inserted before accountBell');
    const [focusBtn, shortcutsBtn] = bellSlot._before.children;
    assert.equal(focusBtn.textContent, 'TV / Focus view');

    // Click TV/Focus button
    focusBtn.listeners.click[0]();
    assert.equal(classes.has('is-tv-focus'), true);
    assert.equal(session.get('ullms-focus-mode'), '1');
    assert.equal(focusBtn.textContent, 'Exit TV view');

    // Toggle back off with 'F' key
    listeners.doc.keydown.forEach(fn => fn({ key: 'f', target: body, preventDefault() { } }));
    assert.equal(classes.has('is-tv-focus'), false);
    assert.equal(session.get('ullms-focus-mode'), '0');

    // '/' focuses search
    listeners.doc.keydown.forEach(fn => fn({ key: '/', target: body, preventDefault() { } }));
    assert.equal(focusedEl, searchInput);

    // Click Shortcuts button opens modal and Escape closes it
    shortcutsBtn.listeners.click[0]();
    const shade = body.children.find(c => c.className === 'student-shortcuts-shade');
    assert.ok(shade && shade.hidden === false);
    listeners.doc.keydown.forEach(fn => fn({ key: 'Escape', target: body, preventDefault() { } }));
    assert.equal(shade.hidden, true);

    // Smart TV UA auto-enables TV / Focus mode when no preference was saved
    const tvClasses = new Set();
    let tvFocused = null;
    const tvSearch = makeEl('input');
    tvSearch.tagName = 'INPUT';
    tvSearch.type = 'search';
    tvSearch.getBoundingClientRect = () => ({ left: 20, top: 100, width: 200, height: 44 });
    tvSearch.focus = () => { tvFocused = tvSearch; tvDoc.activeElement = tvSearch; };
    const tvSelect = makeEl('select');
    tvSelect.tagName = 'SELECT';
    tvSelect.getBoundingClientRect = () => ({ left: 20, top: 180, width: 200, height: 44 });
    tvSelect.focus = () => { tvFocused = tvSelect; tvDoc.activeElement = tvSelect; };
    const tvListeners = {};
    const tvDoc = {
        ...sandbox.document,
        activeElement: tvSearch,
        body: { ...makeEl('body'), classList: { toggle(n, f) { if (f) tvClasses.add(n); else tvClasses.delete(n); } } },
        getElementById: id => ({ menuCategories: makeEl('ul'), menuPins: makeEl('section'), menuNotices: makeEl('div'), accountBell: makeEl('div') })[id] || null,
        querySelectorAll: () => [tvSearch, tvSelect],
        addEventListener: (name, fn) => { (tvListeners[name] ||= []).push(fn); }
    };
    const tvSandbox = {
        ...sandbox,
        navigator: { userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5) AppleWebKit/537.36' },
        sessionStorage: { getItem: () => null, setItem() { }, removeItem() { } },
        document: tvDoc
    };
    vm.runInNewContext(js, tvSandbox);
    assert.equal(tvClasses.has('is-tv-focus'), true, 'Smart TV user agent auto-enables TV/Focus mode');

    // ArrowDown escapes search input to select, and ArrowUp escapes closed select back to search input
    tvListeners.keydown.forEach(fn => fn({ key: 'ArrowDown', target: tvSearch, preventDefault() { } }));
    assert.equal(tvFocused, tvSelect, 'ArrowDown moves focus out of search input');
    tvListeners.keydown.forEach(fn => fn({ key: 'Enter', target: tvSelect, preventDefault() { } }));
    tvListeners.keydown.forEach(fn => fn({ key: 'ArrowUp', target: tvSelect, preventDefault() { } }));
    assert.equal(tvFocused, tvSelect, 'open select keeps ArrowUp for option picking');
    tvListeners.change.forEach(fn => fn({ target: tvSelect }));
    tvListeners.keydown.forEach(fn => fn({ key: 'ArrowUp', target: tvSelect, preventDefault() { } }));
    assert.equal(tvFocused, tvSearch, 'after select change, ArrowUp moves focus out');

    // Row-first D-pad ordering: ArrowDown from top-right lands on the next row instead of skipping down to a far lower aligned item
    const row1Right = makeEl('button');
    row1Right.getBoundingClientRect = () => ({ left: 600, right: 700, top: 20, bottom: 64, width: 100, height: 44 });
    row1Right.focus = () => { tvFocused = row1Right; tvDoc.activeElement = row1Right; };
    const row2Left = makeEl('button');
    row2Left.getBoundingClientRect = () => ({ left: 20, right: 220, top: 100, bottom: 144, width: 200, height: 44 });
    row2Left.focus = () => { tvFocused = row2Left; tvDoc.activeElement = row2Left; };
    const row4Right = makeEl('button');
    row4Right.getBoundingClientRect = () => ({ left: 600, right: 700, top: 420, bottom: 464, width: 100, height: 44 });
    row4Right.focus = () => { tvFocused = row4Right; tvDoc.activeElement = row4Right; };
    tvDoc.querySelectorAll = () => [row1Right, row2Left, row4Right];
    row1Right.focus();
    tvListeners.keydown.forEach(fn => fn({ key: 'ArrowDown', target: row1Right, preventDefault() { } }));
    assert.equal(tvFocused, row2Left, 'ArrowDown moves row-by-row instead of skipping rows');
});

test('dashboard.js turns semester bars into direct library links and builds the quick actions bar', async () => {
    const js = read('pages/js/dashboard.js');
    assert.ok(!/localStorage/.test(js));
    assert.match(js, /make\('a', 'dash-bar-label'/);
    assert.match(js, /\/account\/learn\?semNumber=/);
    assert.match(js, /dash-quick-bar/);

    const makeEl = (tag = 'div') => ({
        tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, style: {}, listeners: {},
        append(...items) { this.children.push(...items); },
        after(item) { this._after = item; },
        replaceChildren(...items) { this.children = items; },
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); },
        querySelector: sel => (sel === '.account-hero' ? hero : null)
    });
    const hero = makeEl('section');
    const nodes = Object.fromEntries(['dashName', 'dashSubtitle', 'dashProfile', 'dashStats', 'dashLibraryTitle', 'dashCategories', 'dashBars']
        .map(id => [id, makeEl()]));
    const rootNode = makeEl('main');
    rootNode.dataset.cacheKey = 'ullms-dash-test';

    const answer = {
        name: 'Kasun', semester: '3', department: 'IT', faculty: 'Eng', university: 'ULLMS',
        stats: { memberDays: 5, memberSince: '1 Dec 2026', loginCount: 2, lastLogin: '', subjectsThisSemester: 2, linksThisSemester: 4, profilePercent: 100 },
        categories: [{ slug: 'notes', label: 'Notes', icon: '▤', subjects: 2, links: 4 }],
        bySemester: [{ semester: 1, subjects: 1 }, { semester: 3, subjects: 2 }]
    };

    const sandbox = {
        console: { error() { } }, Object, Array, Math, JSON, String, Number, Promise, encodeURIComponent, Error,
        CustomEvent: class { constructor(n) { this.type = n; } },
        fetch: async () => ({ ok: true, status: 200, json: async () => answer }),
        sessionStorage: { getItem: () => null, setItem() { } },
        document: { getElementById: id => (id === 'dashboard' ? rootNode : nodes[id] || null), createElement: makeEl, querySelector: () => null },
        window: { location: { assign() { } }, addEventListener() { }, dispatchEvent() { } }
    };

    vm.runInNewContext(js, sandbox);
    await new Promise(resolve => setTimeout(resolve, 30));

    // Quick bar sits inside the hero, shortcuts last
    const quickBar = hero.children.find(c => c.id === 'dashQuickBar');
    assert.ok(quickBar);
    assert.equal(quickBar.children.at(-1).textContent, '? Shortcuts');
    assert.equal(quickBar.children[0].href, '/account/learn?semNumber=3');

    // Semester bars keep 3 children and label is an anchor to that semester
    const row = nodes.dashBars.children[1];
    assert.equal(row.className, 'is-current');
    assert.equal(row.children[0].tag, 'a');
    assert.equal(row.children[0].href, '/account/learn?semNumber=3');
    assert.equal(row.children[1].children[0].style.width, '100%');
});

test('library.js supports platform filter chips, one-tap copy link, and arrow-key semester navigation', async () => {
    const js = read('pages/js/library.js');
    const cardScript = read('pages/js/library-card.js');
    const combined = js + cardScript;
    assert.ok(!/localStorage/.test(js));
    assert.match(combined, /id = 'libraryTypeFilters'/);
    assert.match(combined, /'resource-copy'/);
    assert.match(combined, /'library-details-copy'/);
    assert.match(js, /ArrowLeft/);
    assert.match(js, /ArrowRight/);

    const makeEl = (tag = 'div') => {
        const node = {
            tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, style: {}, listeners: {}, hidden: false,
            value: '', disabled: false, isConnected: true,
            classList: {
                _set: new Set(),
                add(c) { this._set.add(c); node.className = [...new Set([...node.className.split(' ').filter(Boolean), c])].join(' '); },
                remove(c) { this._set.delete(c); node.className = node.className.split(' ').filter(x => x && x !== c).join(' '); },
                toggle(c, f) { if (f === undefined ? !this._set.has(c) : f) this.add(c); else this.remove(c); }
            },
            append(...items) { node.children.push(...items); },
            before() { },
            insertBefore(item) { node.children.unshift(item); },
            replaceChildren(...items) { node.children = items; },
            setAttribute(k, v) { node.attrs[k] = v; },
            removeAttribute(k) { delete node.attrs[k]; },
            addEventListener(name, fn) { (node.listeners[name] ||= []).push(fn); },
            focus() { node._focused = true; },
            remove() { }
        };
        return node;
    };

    const semStrip = makeEl('div');
    semStrip.scrollWidth = 600;
    semStrip.clientWidth = 300;
    semStrip.scrollLeft = 0;
    const sem1 = makeEl('a'); sem1.dataset.semester = '1'; sem1.className = 'semester-tab active'; sem1.parentElement = semStrip; sem1.offsetLeft = 40; sem1.offsetWidth = 80;
    const sem2 = makeEl('a'); sem2.dataset.semester = '2'; sem2.className = 'semester-tab'; sem2.parentElement = semStrip; sem2.offsetLeft = 360; sem2.offsetWidth = 80;
    const toolsBox = makeEl('section');
    const searchInput = makeEl('input');
    const resultCount = makeEl('p');
    const results = makeEl('div');
    const rootNode = makeEl('main');
    rootNode.dataset.category = 'notes';
    rootNode.dataset.semester = '1';
    const copiedUrls = [];
    const votes = [];

    const db = {
        notes: {
            1: [
                {
                    title: 'Algorithms',
                    links: [
                        { id: 10, type: 'yt', label: 'Playlist', url: 'https://youtube.com/playlist?list=1' },
                        { id: 11, type: 'drive', label: 'PDF Pack', url: 'https://drive.google.com/drive/1' }
                    ]
                }
            ],
            2: [
                {
                    title: 'Databases',
                    links: [{ id: 12, type: 'drive', label: 'SQL Notes', url: 'https://drive.google.com/drive/2' }]
                }
            ]
        }
    };

    const sandbox = {
        console: { error() { } }, Object, Array, Set, Map, JSON, String, Number, Promise, URL, URLSearchParams, encodeURIComponent, Error, RegExp, Date, Math,
        CustomEvent: class { constructor(n) { this.type = n; } },
        setTimeout, clearTimeout, requestAnimationFrame: fn => fn(),
        navigator: { clipboard: { writeText: async url => { copiedUrls.push(url); } } },
        fetch: async (url, options) => {
            if (url === '/api/resource-rating') {
                const body = JSON.parse(options.body); votes.push(body);
                const myRating = body.remove ? null : body.helpful;
                return {ok:true,status:200,json:async()=>({myRating,helpful:myRating===true?1:0,notHelpful:myRating===false?1:0})};
            }
            return { ok: true, status: 200, json: async () => ({ database: db, pinnedIds: [], lastVisitAt: null, myRatings: {} }) };
        },
        sessionStorage: { getItem: () => null, setItem() { } },
        document: {
            body: makeEl('body'),
            contains: () => true,
            createElement: makeEl,
            createElementNS: (_, tag) => makeEl(tag),
            addEventListener() { },
            getElementById: id => ({
                library: rootNode,
                resourceSearch: searchInput,
                resourceCount: resultCount,
                resourceResults: results
            })[id] || null,
            querySelector: sel => (sel === '.resource-tools' ? toolsBox : null),
            querySelectorAll: sel => (sel === 'a[data-semester]' ? [sem1, sem2] : [])
        },
        window: {
            location: { href: 'https://x.test/account/learn?class=notes&semNumber=1', assign() { } },
            history: { pushState() { }, replaceState() { } },
            addEventListener() { },
            dispatchEvent() { }
        }
    };

    vm.runInNewContext(cardScript, sandbox);
    vm.runInNewContext(js, sandbox);
    await new Promise(resolve => setTimeout(resolve, 30));

    // Platform filter chips rendered when >= 2 types exist (All + YouTube + Google Drive)
    const filtersBox = toolsBox.children.find(c => c.id === 'libraryTypeFilters');
    assert.ok(filtersBox && filtersBox.hidden === false);
    assert.equal(filtersBox.children.length, 3);
    assert.match(filtersBox.children[0].textContent, /All types \(2\)/);
    assert.match(filtersBox.children[1].textContent, /YouTube \(1\)/);
    assert.match(filtersBox.children[2].textContent, /Google Drive \(1\)/);

    // Filter to YouTube only -> only 1 link rendered in Algorithms card
    filtersBox.children[1].listeners.click[0]();
    const gridAfterFilter = results.children.find(c => c.className === 'subject-grid');
    const cardLinks = gridAfterFilter.children[0].children.find(c => c.className === 'resource-links');
    assert.equal(cardLinks.children.length, 1);

    // Reset filter to All, then click Copy button on first item
    filtersBox.children[0].listeners.click[0]();
    const allGrid = results.children.find(c => c.className === 'subject-grid');
    const firstItem = allGrid.children[0].children.find(c => c.className === 'resource-links').children[0];
    const actionsRow = firstItem.children.find(c => c.className === 'resource-actions');
    const copyBtn = actionsRow.children.find(c => c.className === 'resource-copy');
    assert.ok(copyBtn);
    copyBtn.listeners.click[0]();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(copiedUrls, ['https://youtube.com/playlist?list=1']);
    assert.equal(copyBtn.attrs['aria-label'], 'Copied');
    assert.equal(copyBtn.children[0].tag, 'svg');

    // Like twice removes it; selecting dislike then like switches the one vote.
    const voteRow = actionsRow.children.find(c => c.className === 'resource-feedback');
    const [like, dislike] = voteRow.children.filter(c => c.tag === 'button');
    await like.listeners.click[0]();
    assert.equal(like.attrs['aria-pressed'], 'true');
    assert.equal(like.children[1].textContent, '1');
    await like.listeners.click[0]();
    assert.equal(like.attrs['aria-pressed'], 'false');
    assert.equal(like.children.length, 1);
    await dislike.listeners.click[0]();
    assert.equal(dislike.attrs['aria-pressed'], 'true');
    assert.equal(dislike.children[1].textContent, '1');
    await like.listeners.click[0]();
    assert.equal(dislike.attrs['aria-pressed'], 'false');
    assert.equal(dislike.children.length, 1);
    assert.deepEqual(votes, [{resourceId:10,helpful:true},{resourceId:10,remove:true},{resourceId:10,helpful:false},{resourceId:10,helpful:true}]);

    // ArrowRight on sem1 switches to sem2, moves focus, and scrolls active tab into view horizontally
    sem1.listeners.keydown[0]({ key: 'ArrowRight', preventDefault() { } });
    assert.equal(sem2._focused, true);
    assert.equal(rootNode.dataset.semester, '1');
    assert.match(resultCount.textContent, /1 subject/);
    assert.equal(semStrip.scrollLeft, 250);
});

test('new student UI strings are registered in lib/site-phrases.js for translation', () => {
    for (const phrase of ['TV / Focus view', 'Exit TV view', 'Keyboard & TV shortcuts', 'Copy link', 'All types', 'Filter by platform']) {
        assert.ok(SITE_PHRASES.includes(phrase), `Missing phrase in SITE_PHRASES: ${phrase}`);
    }
});

test('tv-dpad.js provides Smart TV & arrow-key navigation on public and sign-in/up pages without innerHTML or localStorage', () => {
    const js = read('pages/js/tv-dpad.js');
    assert.ok(!/innerHTML|insertAdjacentHTML|localStorage/.test(js));
    const srv = read('server.js');
    assert.match(srv, /\/js\/tv-dpad\.js/);

    const listeners = {};
    const classes = new Set();
    let focused = null;
    const authWrap = { className: 'student-auth-layout' };
    const makeField = (tagName, type, rect) => {
        const node = {
            tagName, type: type || '', checked: false, listeners: {},
            closest: sel => (sel.includes('.student-auth-layout') ? authWrap : null),
            getBoundingClientRect: () => rect,
            focus() { focused = node; doc.activeElement = node; },
            dispatchEvent() { }
        };
        return node;
    };
    const userInput = makeField('INPUT', 'text', { left: 40, right: 340, top: 100, bottom: 144, width: 300, height: 44 });
    userInput.value = '';
    const indexInput = makeField('INPUT', 'text', { left: 360, right: 660, top: 100, bottom: 144, width: 300, height: 44 });
    indexInput.value = '';
    const facultySelect = makeField('SELECT', '', { left: 40, right: 340, top: 170, bottom: 214, width: 300, height: 44 });
    facultySelect.id = 'facultyId';
    facultySelect.value = '';
    facultySelect.options = [{ value: '', textContent: 'Choose faculty', disabled: true }, { value: '1', textContent: 'Engineering', disabled: false }];
    const trustBox = makeField('INPUT', 'checkbox', { left: 40, right: 60, top: 240, bottom: 260, width: 20, height: 20 });
    const makeDom = (tag) => {
        const node = {
            tagName: String(tag).toUpperCase(), children: [], className: '', textContent: '', id: '', hidden: false, attrs: {}, listeners: {},
            append(...items) { items.forEach(i => { if (i && typeof i === 'object') i.parentNode = node; }); node.children.push(...items); },
            replaceChildren(...items) { items.forEach(i => { if (i && typeof i === 'object') i.parentNode = node; }); node.children = items; },
            setAttribute(k, v) { node.attrs[k] = v; },
            getAttribute(k) { return node.attrs[k] || ''; },
            addEventListener(n, fn) { (node.listeners[n] ||= []).push(fn); },
            querySelector(sel) {
                const walk = rootNode => {
                    if (!rootNode || typeof rootNode !== 'object') return null;
                    if (sel === '#tvSelectTitle' && rootNode.id === 'tvSelectTitle') return rootNode;
                    if (sel === '.tv-select-list' && rootNode.className === 'tv-select-list') return rootNode;
                    for (const ch of rootNode.children || []) { const hit = walk(ch); if (hit) return hit; }
                    return null;
                };
                return walk(node);
            },
            focus() { focused = node; doc.activeElement = node; }
        };
        return node;
    };
    const body = makeDom('body');
    body.classList = { toggle(n, f) { if (f) classes.add(n); else classes.delete(n); } };
    const doc = {
        activeElement: userInput,
        body,
        createElement: makeDom,
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [userInput, indexInput, facultySelect, trustBox],
        addEventListener: (n, fn) => { (listeners[n] ||= []).push(fn); }
    };
    const sandbox = {
        navigator: { userAgent: 'Mozilla/5.0 (Linux; Android TV; BRAVIA 4K)' },
        sessionStorage: { getItem: () => null, setItem() { } },
        CustomEvent: class { constructor(n, o) { this.type = n; this.detail = o?.detail; } },
        Event: class { constructor(n) { this.type = n; } },
        document: doc,
        window: { addEventListener() { }, dispatchEvent() { } }
    };
    vm.runInNewContext(js, sandbox);
    assert.equal(classes.has('is-tv-focus'), true, 'Smart TV auto-detected on public/auth pages');

    listeners.keydown.forEach(fn => fn({ key: 'ArrowRight', target: userInput, defaultPrevented: false, preventDefault() { } }));
    assert.equal(focused, indexInput, 'ArrowRight on empty username moves to index input in 2-col signup grid');

    listeners.keydown.forEach(fn => fn({ key: 'ArrowDown', target: userInput, defaultPrevented: false, preventDefault() { } }));
    assert.equal(focused, facultySelect, 'ArrowDown moves from username input to faculty select');

    // Enter on select in TV mode opens TV option picker modal and picking an option updates select + restores focus
    listeners.keydown.forEach(fn => fn({ key: 'Enter', target: facultySelect, defaultPrevented: false, preventDefault() { } }));
    const picker = body.children.find(c => c.className === 'tv-select-shade');
    assert.ok(picker && picker.hidden === false, 'TV select picker modal opened');
    const optBtn = picker.querySelector('.tv-select-list').children[0].children[0];
    assert.equal(optBtn.textContent, 'Engineering');
    optBtn.listeners.click[0]();
    assert.equal(facultySelect.value, '1');
    assert.equal(picker.hidden, true);
    assert.equal(focused, facultySelect);

    listeners.keydown.forEach(fn => fn({ key: 'ArrowDown', target: facultySelect, defaultPrevented: false, preventDefault() { } }));
    assert.equal(focused, trustBox, 'ArrowDown moves from faculty select to terms checkbox');

    listeners.keydown.forEach(fn => fn({ key: 'Enter', target: trustBox, defaultPrevented: false, preventDefault() { } }));
    assert.equal(trustBox.checked, true, 'Enter toggles checkbox on TV remote');
});

