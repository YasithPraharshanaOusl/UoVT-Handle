// Tests for: the footer link to the team page, and the calmer student dashboard (2 x 2 numbers, profile meter, empty sections
// dimmed and last, quiet zero semesters, the main Pin Board only when something is pinned). No database, no browser.
// Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { SITE_PHRASES } from '../lib/site-phrases.js';
import { isMaintenanceExempt } from '../lib/maintenance-gate.js';
import { rawHexCount } from './css-colour-ratchet.test.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- footer ----------
test('the footer links to the team page, after Status, and the word is in the translator list', () => {
    const footer = read('component/footer.comp.jsx');
    assert.ok(footer.includes('<a href="/team">Team</a>'));
    assert.ok(footer.indexOf('<a href="/status">Status</a>') < footer.indexOf('<a href="/team">Team</a>'));
    assert.ok(SITE_PHRASES.includes('Team'));
    assert.ok(fs.existsSync(path.join(root, 'pages/team/index.jsx')), 'the link has a page behind it');
    assert.equal(isMaintenanceExempt('/team'), true, 'staff can still reach the team page in maintenance');
});

// ---------- dashboard script, run in a small fake page ----------
function el(tag = 'div') {
    return { tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, style: {},
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; }, setAttribute(k, v) { this.attrs[k] = v; } };
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(x => typeof x === 'string' && x);
const find = (node, test) => [node, ...(node.children || []).flatMap(child => find(child, test))].filter(test);
const tick = () => new Promise(resolve => setTimeout(resolve, 30));

function runDashboard(answer) {
    const ids = ['dashName', 'dashSubtitle', 'dashProfile', 'dashStats', 'dashLibraryTitle', 'dashCategories', 'dashBars'];
    const nodes = Object.fromEntries(ids.map(id => [id, el()]));
    const rootNode = el('main'); rootNode.dataset.cacheKey = 'k';
    const sandbox = {
        console: { error() {} }, Object, Array, Math, JSON, String, Number, Promise, encodeURIComponent, Error,
        fetch: async () => ({ ok: true, status: 200, json: async () => answer }),
        sessionStorage: { getItem: () => null, setItem() {} },
        document: { getElementById: id => (id === 'dashboard' ? rootNode : nodes[id] || null), createElement: el },
        window: { location: { assign() {} } }
    };
    vm.runInNewContext(read('pages/js/dashboard.js'), sandbox);
    return nodes;
}
const ANSWER = {
    name: 'Nimal', semester: '2', department: 'BST', faculty: 'Eng', university: 'ULLMS',
    stats: { memberDays: 1, memberSince: '1 Nov 2026', loginCount: 1, lastLogin: '', subjectsThisSemester: 1, linksThisSemester: 2, profilePercent: 86 },
    categories: [
        { slug: 'timetable', label: 'Timetable', icon: 'T', subjects: 0, links: 0 },
        { slug: 'lecture', label: 'Lectures', icon: 'L', subjects: 6, links: 6 },
        { slug: 'notes', label: 'Notes', icon: 'N', subjects: 0, links: 0 },
        { slug: 'papers', label: 'Papers', icon: 'P', subjects: 2, links: 3 }
    ],
    bySemester: [{ semester: 1, subjects: 4 }, { semester: 2, subjects: 3 }, { semester: 3, subjects: 0 }, { semester: 4, subjects: 0 }]
};

test('library sections with material come first, in their own order; empty ones follow, marked and worded plainly', async () => {
    const nodes = runDashboard(ANSWER);
    await tick();
    const cards = nodes.dashCategories.children;
    assert.deepEqual(cards.map(card => card.href.match(/class=([a-z]+)/)[1]), ['lecture', 'papers', 'timetable', 'notes']);
    assert.deepEqual(cards.map(card => card.className), ['dash-category', 'dash-category', 'dash-category is-empty', 'dash-category is-empty']);
    assert.ok(texts(cards[0]).includes('6 subjects · 6 links'));
    assert.ok(texts(cards[2]).includes('Nothing added yet') && !texts(cards[2]).some(t => t.includes('0 subjects')));
    assert.ok(cards[2].href.includes('class=timetable'), 'an empty section is still a working link');
});

test('profile complete shows a meter and links to the settings; at 100% it is plain text', async () => {
    const part = await (async () => { const nodes = runDashboard(ANSWER); await tick(); return nodes.dashStats.children[3]; })();
    assert.equal(part.className, 'dash-stat dash-stat-meter');
    assert.equal(find(part, n => n.className === 'dash-meter-fill')[0].style.width, '86%');
    const link = find(part, n => n.tag === 'a')[0];
    assert.equal(link.href, '/account/settings');
    assert.equal(link.textContent, 'Add the missing details in settings');
    const full = runDashboard({ ...ANSWER, stats: { ...ANSWER.stats, profilePercent: 100 } });
    await tick();
    const done = full.dashStats.children[3];
    assert.equal(find(done, n => n.tag === 'a').length, 0);
    assert.ok(texts(done).includes('All details filled in') && texts(done).includes('100%'));
    assert.equal(find(done, n => n.className === 'dash-meter-fill')[0].style.width, '100%');
    const others = runDashboard(ANSWER); await tick();
    assert.ok(others.dashStats.children.slice(0, 3).every(card => card.className === 'dash-stat'), 'only profile complete has a meter');
});

test('semesters with no subject are marked; the current one keeps only its own class when it has subjects', async () => {
    const nodes = runDashboard(ANSWER);
    await tick();
    assert.deepEqual(nodes.dashBars.children.map(row => row.className), ['', 'is-current', 'is-zero', 'is-zero']);
    const empty = runDashboard({ ...ANSWER, semester: '3' });
    await tick();
    assert.equal(empty.dashBars.children[2].className, 'is-current is-zero');
});

// ---------- the page, the menu script and the stylesheet ----------
test('the dashboard page loads the calm stylesheet and keeps its second Pin Board hidden until the menu script shows it', () => {
    const page = read('pages/account.jsx');
    const dashboard = page.slice(page.indexOf('async function handleDashboard'), page.indexOf('function renderStudentSidebar'));
    assert.ok(dashboard.includes('<link href="/css/dashboard-calm.css" rel="stylesheet">'));
    assert.equal(page.split('\n').length, 1602, 'one stylesheet link shares a line, and the degree-plan/library renderer additions fit the updated budget'); // 1601 lines + the final newline
    assert.ok(dashboard.indexOf('/css/account.css') < dashboard.indexOf('/css/dashboard-calm.css'), 'it loads after the rules it refines');
    assert.match(dashboard, /<section class="dash-panel dash-panel-pins" id="dashPinsPanel" hidden>\s*<section class="pin-board" id="dashPins" data-pin-board>/);
    const menu = read('pages/js/portal-menu.js');
    assert.match(menu, /const dashPanel = document\.getElementById\('dashPinsPanel'\);/);
    assert.match(menu, /if \(dashPanel\) dashPanel\.hidden = pins\.length === 0;/);
    assert.equal(page.split('dashboard-calm.css').length - 1, 1, 'only the dashboard loads it; the other student pages are untouched');
});

test('the calm stylesheet is token-only: no raw colour, no !important, motion respects the system setting, and a hidden panel stays hidden', () => {
    const css = read('pages/css/dashboard-calm.css');
    assert.equal(rawHexCount(css), 0);
    assert.ok(!css.includes('!important'));
    assert.match(css, /\.dash-panel\[hidden\] \{ display: none; \}/);
    assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{[^@]*animation: dash-wait/);
    assert.match(css, /\.dash-overview-grid \.dash-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
    assert.match(css, /\.dash-profile-avatar \{[^}]*var\(--t-accent[^}]*var\(--t-on-accent/, 'a text colour and its background move together');
    assert.ok(read('pages/css/account.css').includes('minmax(min(210px, 100%), 1fr)'), 'the old phone rule that another test guards is still there');
});
