// The student Public resources page (lib/public-resources.js): the filters and the sort, the category shortcuts, the summary line, the cards with
// their New badge and the Pin / Copy / Report buttons, the empty states, and the handler around it. No database, no browser: small stand-ins.
// Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    NEW_DAYS, SORTS, readFilters, filterShared, isNewRow, agoText, sortShared, groupShared, pageUrl, renderShared, querySharedResources, handlePublic
} from '../lib/public-resources.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-15T06:00:00Z');
const ago = days => new Date(NOW - days * DAY).toISOString();
const uni = (id, name) => ({ id, name });

const rows = [
    { id: 1, category: 'notes', category_label: 'Notes', subject_title: 'Maths', link_label: 'Drive', link_url: 'https://a.example/maths', created_at: ago(2), universities: [uni(1, 'UoVT'), uni(2, 'OUSL')] },
    { id: 2, category: 'video', category_label: 'Video', subject_title: 'Biology', link_label: 'Play', link_url: 'https://a.example/bio', created_at: ago(40), universities: [] },
    { id: 3, category: 'notes', category_label: 'Notes', subject_title: 'Algebra', link_label: 'PDF', link_url: 'https://a.example/alg', created_at: ago(20), universities: [uni(1, 'UoVT'), uni(2, 'OUSL'), uni(3, 'EUSL'), uni(4, 'SEUSL'), uni(5, 'RUSL')] },
    { id: 4, category: 'video', category_label: 'Video', subject_title: '<b>Intro', link_label: 'Play', link_url: 'javascript:alert(1)', created_at: ago(1), universities: [uni(1, 'UoVT')] }
];
const render = (query, extra) => renderShared(rows, query, { now: NOW, ...extra });
const count = (html, pattern) => (html.match(pattern) || []).length;

test('filters are read from the address, cleaned, and the sort is always one the page knows', () => {
    assert.deepEqual(readFilters({}), { university: '', category: '', q: '', sort: 'az' });
    assert.deepEqual(readFilters({ university: ' 2 ', category: 'notes', q: '  maths ', sort: 'newest' }), { university: '2', category: 'notes', q: 'maths', sort: 'newest' });
    assert.equal(readFilters({ sort: 'price' }).sort, 'az', 'an unknown sort is the default');
    assert.equal(readFilters({ sort: 'toString' }).sort, 'az', 'a name from Object.prototype is not a sort');
    assert.deepEqual(readFilters({ q: ['a', 'b'], university: { x: 1 } }), { university: '', category: '', q: '', sort: 'az' }, 'a repeated or nested parameter is ignored');
    assert.equal(readFilters({ q: 'x'.repeat(200) }).q.length, 80);
    assert.deepEqual(Object.keys(SORTS), ['az', 'newest']);
});

test('the Public page filters by university, category and keyword (as before)', () => {
    assert.deepEqual(filterShared(rows, { university: '2' }).map(row => row.id), [1, 3]);
    assert.deepEqual(filterShared(rows, { category: 'video' }).map(row => row.id), [2, 4]);
    assert.deepEqual(filterShared(rows, { q: 'MATH' }).map(row => row.id), [1], 'a keyword ignores case');
    assert.deepEqual(filterShared(rows, { q: 'pdf' }).map(row => row.id), [3], 'and also looks at the link label');
    assert.equal(filterShared(rows, { q: ['x'] }).length, 4);
    assert.deepEqual(filterShared(rows, { university: '1', category: 'notes', q: 'alg' }).map(row => row.id), [3], 'the filters add up');
    assert.deepEqual(filterShared(rows.map(({ created_at, id, ...rest }) => rest), {}).length, 4, 'a row without id and date still works');
});

test('a link is new for 14 days; no date means not new, and a clock a little ahead does not matter', () => {
    assert.equal(NEW_DAYS, 14);
    assert.equal(isNewRow({ created_at: ago(0) }, NOW), true);
    assert.equal(isNewRow({ created_at: ago(13) }, NOW), true);
    assert.equal(isNewRow({ created_at: ago(14) }, NOW), false);
    assert.equal(isNewRow({ created_at: ago(-0.5) }, NOW), true, 'half a day ahead: a different clock, still new');
    assert.equal(isNewRow({ created_at: ago(-3) }, NOW), false, 'three days ahead is not a real date for a new link');
    assert.equal(isNewRow({}, NOW), false);
    assert.equal(isNewRow({ created_at: 'not a date' }, NOW), false);
    assert.equal(isNewRow({ created_at: null }, NOW), false);
});

test('"Added today", "yesterday", days, months and years', () => {
    assert.equal(agoText(NOW - 3 * 60 * 60 * 1000, NOW), 'today');
    assert.equal(agoText(NOW - DAY, NOW), 'yesterday');
    assert.equal(agoText(NOW - 5 * DAY, NOW), '5 days ago');
    assert.equal(agoText(NOW - 30 * DAY, NOW), '30 days ago');
    assert.equal(agoText(NOW - 31 * DAY, NOW), '1 month ago');
    assert.equal(agoText(NOW - 90 * DAY, NOW), '3 months ago');
    assert.equal(agoText(NOW - 400 * DAY, NOW), '1 year ago');
    assert.equal(agoText(NOW - 800 * DAY, NOW), '2 years ago');
});

test('A to Z sorts by title and then by link label; newest first puts the links without a date last', () => {
    assert.deepEqual(sortShared(rows, 'az').map(row => row.subject_title), ['<b>Intro', 'Algebra', 'Biology', 'Maths']);
    assert.deepEqual(sortShared(rows, 'newest').map(row => row.id), [4, 1, 3, 2]);
    const undated = [{ id: 5, subject_title: 'B', link_label: 'x' }, { id: 6, subject_title: 'A', link_label: 'x', created_at: ago(1) }, { id: 7, subject_title: 'A', link_label: 'x' }];
    assert.deepEqual(sortShared(undated, 'newest').map(row => row.id), [6, 7, 5], 'dated first, then by title');
    const twin = [{ id: 1, subject_title: 'Same', link_label: 'Zed' }, { id: 2, subject_title: 'Same', link_label: 'Alpha' }];
    assert.deepEqual(sortShared(twin, 'az').map(row => row.id), [2, 1]);
    const input = [rows[1], rows[0]];
    sortShared(input, 'az');
    assert.deepEqual(input.map(row => row.id), [2, 1], 'the list that was given is not changed');
});

test('groups are the categories in A to Z order of their names', () => {
    assert.deepEqual(groupShared(rows).map(group => [group.slug, group.label, group.rows.length]), [['notes', 'Notes', 2], ['video', 'Video', 2]]);
    assert.deepEqual(groupShared([]).length, 0);
    assert.equal(groupShared([{ category: 'z', subject_title: 'x' }])[0].label, 'z', 'a category without a label shows its name');
});

test('the address of a filtered page leaves the defaults out and keeps the rest', () => {
    assert.equal(pageUrl({ university: '', category: '', q: '', sort: 'az' }), '/account/public');
    assert.equal(pageUrl({ university: '2', category: 'notes', q: 'a b', sort: 'newest' }), '/account/public?university=2&category=notes&q=a+b&sort=newest');
    assert.equal(pageUrl({ university: '2', category: 'notes', q: '', sort: 'az' }, { category: '' }), '/account/public?university=2');
    assert.equal(pageUrl({ category: '', q: '', university: '', sort: 'az' }, { category: 'a&b' }), '/account/public?category=a%26b');
});

test('the filter form: four controls, applies by itself with a script, works without one', () => {
    const html = render({});
    assert.match(html, /<form class="public-filters" method="get" action="\/account\/public" role="search" data-auto-submit>/);
    assert.match(html, /<select name="university"><option value="">All universities<\/option><option value="1">UoVT<\/option><option value="2">OUSL<\/option>/);
    assert.match(html, /<select name="category"><option value="">All categories<\/option><option value="notes">Notes<\/option><option value="video">Video<\/option>/);
    assert.match(html, /<select name="sort"><option value="az" selected>A to Z<\/option><option value="newest">Newest first<\/option><\/select>/);
    assert.match(html, /<input type="search" name="q" maxlength="80" value="" list="recentSearches" autocomplete="off" placeholder="Search resources">/);
    assert.match(html, /<button type="submit"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg> Apply<\/button>/, 'the button stays for anyone who wants it');
    assert.match(html, /<datalist id="recentSearches"><\/datalist>/);
    assert.equal(count(html, /<option value="1">/g), 1, 'a university shared by several links is listed once');
    const chosen = render({ university: '2', category: 'video', q: 'x"y', sort: 'newest' });
    assert.match(chosen, /<option value="2" selected>OUSL/);
    assert.match(chosen, /<option value="video" selected>Video/);
    assert.match(chosen, /<option value="newest" selected>Newest first/);
    assert.match(chosen, /value="x&quot;y"/, 'the keyword is escaped inside the attribute');
});

test('category shortcuts show how many links each would show, mark the open one and dim the empty ones', () => {
    const all = render({});
    assert.match(all, /<nav class="public-chips" aria-label="Categories">/);
    assert.match(all, /<a class="public-chip is-active" href="\/account\/public" aria-current="true">All <b>4<\/b><\/a>/);
    assert.match(all, /<a class="public-chip" href="\/account\/public\?category=notes">Notes <b>2<\/b><\/a>/);
    assert.match(all, /<a class="public-chip" href="\/account\/public\?category=video">Video <b>2<\/b><\/a>/);
    const open = render({ category: 'notes', university: '2' });
    assert.match(open, /<a class="public-chip" href="\/account\/public\?university=2">All <b>2<\/b><\/a>/, 'the other filters stay when a shortcut is used');
    assert.match(open, /<a class="public-chip is-active" href="\/account\/public\?university=2&amp;category=notes" aria-current="true">Notes <b>2<\/b><\/a>/);
    assert.match(open, /<a class="public-chip is-empty" href="\/account\/public\?university=2&amp;category=video">Video <b>0<\/b><\/a>/, 'a category with nothing for this university is dim, but still there');
    const one = renderShared([rows[0]], {}, { now: NOW });
    assert.doesNotMatch(one, /public-chips/, 'one category needs no shortcuts');
});

test('the summary line counts what is shown, says how many are new, and offers to clear the filters', () => {
    assert.match(render({}), /<p class="public-summary" role="status">4 resources · 2 categories · 5 universities · <span class="public-new-count">2 new<\/span><\/p>/);
    const filtered = render({ category: 'video' });
    assert.match(filtered, /Showing 2 of 4 resources · <span class="public-new-count">1 new<\/span> <a class="public-clear" href="\/account\/public">Clear filters<\/a>/);
    assert.match(render({ sort: 'newest' }), /<a class="public-clear" href="\/account\/public">Clear filters<\/a>/, 'a changed sort can be cleared too');
    assert.doesNotMatch(render({}), /public-clear/);
    assert.match(renderShared([rows[1]], {}, { now: NOW }), /1 resource · 1 category · 0 universities<\/p>/, 'singular words, and no "new" when nothing is new');
});

test('A to Z shows the categories as groups with their count; newest first is one list', () => {
    const grouped = render({});
    assert.equal(count(grouped, /<section class="public-group"/g), 2);
    assert.match(grouped, /<h2 id="group-notes">Notes <small>2<\/small><\/h2>/);
    assert.ok(grouped.indexOf('group-notes') < grouped.indexOf('group-video'));
    const titles = [...grouped.matchAll(/<div class="public-card-head"><strong>([^<]*)<\/strong>/g)].map(match => match[1]);
    assert.deepEqual(titles, ['Algebra', 'Maths', '&lt;b&gt;Intro', 'Biology'], 'A to Z inside each group');
    const flat = render({ sort: 'newest' });
    assert.equal(count(flat, /<section class="public-group"/g), 0);
    assert.equal(count(flat, /<ul class="public-list">/g), 1);
    assert.deepEqual([...flat.matchAll(/data-resource-id="(\d+)"/g)].map(match => match[1]), ['4', '1', '3', '2']);
});

test('a card: title, New badge, where it is shared, when it was added, and the buttons', () => {
    const html = render({});
    const maths = /<li class="public-card" data-resource-id="1">[\s\S]*?<\/li>/.exec(html)[0];
    assert.match(maths, /<strong>Maths<\/strong><span class="public-new">New<\/span>/);
    assert.match(maths, /<small class="public-meta">Notes · <span title="UoVT, OUSL">UoVT, OUSL<\/span> · Added 2 days ago<\/small>/);
    assert.match(maths, /<a class="public-open" href="https:\/\/a\.example\/maths" target="_blank" rel="noopener noreferrer" data-open>Drive<\/a>/);
    assert.match(maths, /<button type="button" class="public-pin" data-pin aria-pressed="false">☆ Pin<\/button>/);
    assert.match(maths, /<button type="button" class="public-copy" data-copy>Copy link<\/button>/);
    assert.match(maths, /<button type="button" class="public-report" data-report title="Link not working\? Tell the admin" aria-label="Report that the link for Maths does not work">⚠ Report<\/button>/);
    const bio = /<li class="public-card" data-resource-id="2">[\s\S]*?<\/li>/.exec(html)[0];
    assert.doesNotMatch(bio, /public-new/, 'forty days old: no badge');
    assert.match(bio, /<span title="Everyone">Everyone<\/span> · Added 1 month ago/);
    const alg = /<li class="public-card" data-resource-id="3">[\s\S]*?<\/li>/.exec(html)[0];
    assert.match(alg, /UoVT, OUSL, EUSL \+2 more/, 'long lists of universities are cut after three');
    assert.match(alg, /title="UoVT, OUSL, EUSL, SEUSL, RUSL"/, 'the whole list is in the tooltip');
    assert.match(alg, /Added 20 days ago/);
});

test('titles are escaped, and only https links get a button (no javascript: link ever)', () => {
    const html = render({});
    assert.ok(html.includes('&lt;b&gt;Intro'));
    assert.ok(!html.includes('<b>Intro'));
    assert.ok(!html.includes('javascript:'));
    const intro = /<li class="public-card" data-resource-id="4">[\s\S]*?<\/li>/.exec(html)[0];
    assert.doesNotMatch(intro, /<a |<button/, 'a link that is not https has no button at all');
    assert.match(intro, /public-new/, 'but it is still listed, and still new');
    const hostile = renderShared([{ ...rows[0], subject_title: '"><img src=x onerror=alert(1)>', category: 'a"b', category_label: '<i>x', universities: [uni(1, '<u>U')] }, rows[1]], {}, { now: NOW });
    assert.ok(!hostile.includes('<img'), 'a title cannot add an element');
    assert.ok(!hostile.includes('<i>x'), 'a category label cannot add an element');
    assert.ok(!hostile.includes('<u>U'), 'a university name cannot add an element');
    assert.ok(!/id="group-a"b"/.test(hostile), 'a category name cannot break out of the id attribute');
});

test('a link the student pinned shows as pinned; rows without an id (older callers) get no buttons that need one', () => {
    const html = render({}, { pinned: [1, '3'] });
    assert.match(html, /<button type="button" class="public-pin is-pinned" data-pin aria-pressed="true">★ Pinned<\/button>/);
    assert.equal(count(html, /is-pinned/g), 2);
    const plain = renderShared(rows.map(({ id, ...rest }) => rest), {}, { now: NOW });
    assert.doesNotMatch(plain, /data-pin|data-copy|data-report|data-resource-id/);
    assert.match(plain, /data-open/, 'the Open link is still there');
});

test('empty states: nothing shared yet, and nothing that matches', () => {
    const none = renderShared([], {}, { now: NOW });
    assert.match(none, /<div class="public-empty">[\s\S]*?<strong>No public resources yet<\/strong><p>Nothing is shared between universities yet\./);
    assert.doesNotMatch(none, /public-summary|public-chips/);
    const missed = render({ q: 'zzz' });
    assert.match(missed, /<div class="public-empty">[\s\S]*?<strong>No matching resources<\/strong><p>No shared resources match\. <a class="public-clear" href="\/account\/public">Clear filters<\/a><\/p><\/div>/);
    assert.match(missed, /Showing 0 of 4 resources/);
    assert.equal(count(missed, /public-card/g), 0);
});

test('without a date the page still works (no badge, no "Added")', () => {
    const html = renderShared(rows.map(({ created_at, ...rest }) => rest), {}, { now: NOW });
    assert.doesNotMatch(html, /public-new|Added /);
    assert.match(html, /public-card/);
});

// ---------- the query ----------
test('the query reads the date of each link and the universities it is shared with', async () => {
    const calls = [];
    const pool = {
        query: async (sql, params) => {
            calls.push({ sql, params });
            if (calls.length === 1) return { rows: [{ id: 7, category: 'notes', category_label: 'Notes', subject_title: 'Maths', link_label: 'Drive', link_url: 'https://a.example', created_at: new Date(NOW) }, { id: 8, category: 'video', category_label: 'Video', subject_title: 'Bio', link_label: 'Play', link_url: 'https://b.example', created_at: null }] };
            return { rows: [{ resource_id: '7', id: 1, name: 'UoVT' }, { resource_id: 7, id: 2, name: 'OUSL' }, { resource_id: 9, id: 3, name: 'Other' }] };
        }
    };
    const found = await querySharedResources(pool, 4, 11);
    assert.deepEqual(calls[0].params, [4, 11]);
    assert.match(calls[0].sql, /resource\.created_at/);
    assert.match(calls[0].sql, /resource\.active = TRUE/);
    assert.match(calls[0].sql, /category\.active = TRUE/);
    assert.match(calls[0].sql, /visible_to_all_departments = TRUE OR \(SELECT COUNT\(DISTINCT shared\.university_id\)/, 'everyone, or two universities or more');
    assert.match(calls[0].sql, /ORDER BY LOWER\(resource\.subject_title\)/);
    assert.deepEqual(found.map(row => [row.id, row.universities.map(item => item.name)]), [[7, ['UoVT', 'OUSL']], [8, []]], 'a resource id may arrive as text or as a number');
});

// ---------- the handler ----------
function exchange({ method = 'GET', session = 'nimal', complete = true, pins, shared = rows, query = {} } = {}) {
    const calls = [];
    const store = {
        getStudentProfile: async () => ({ username: 'nimal', department_id: 2, degree_course_id: 9, current_semester: 3, complete }),
        getSharedResources: async (...args) => { calls.push(['shared', ...args]); return shared; },
        getStudentPins: async (...args) => { calls.push(['pins', ...args]); if (pins instanceof Error) throw pins; return (pins || []).map(id => ({ resource_id: id })); }
    };
    const out = { headers: {}, status: 200, body: '', redirect: null };
    const res = {
        setHeader: (name, value) => { out.headers[name] = value; },
        redirect: (code, to) => { out.redirect = [code, to]; return res; },
        status: code => { out.status = code; return res; },
        send: body => { out.body = body; return res; }
    };
    const deps = {
        getSessionUsername: async () => session,
        isStudentProfileComplete: profile => profile.complete === true,
        renderStudentSidebar: ({ active }) => `<aside data-active="${active}"></aside>`,
        pageTitle: title => title + ' | ULLMS', nav: '<nav>NAV</nav>', footer: '<footer>FOOT</footer>'
    };
    return { run: () => handlePublic({ method, query, app: { locals: { appVersion: '9.9' } } }, res, store, deps), out, calls };
}

test('only GET; a visitor goes to sign-in, an unfinished profile to the profile form', async () => {
    const post = exchange({ method: 'POST' });
    await post.run();
    assert.equal(post.out.status, 405);
    assert.equal(post.out.body, 'Method not allowed.');
    const visitor = exchange({ session: '' });
    await visitor.run();
    assert.deepEqual(visitor.out.redirect, [302, '/account/login']);
    const unfinished = exchange({ complete: false });
    await unfinished.run();
    assert.deepEqual(unfinished.out.redirect, [302, '/account/complete-profile']);
    assert.deepEqual(unfinished.calls, [], 'nothing is read for someone who may not see the page');
});

test('the page: private, the student\'s own department and course, the new styles and scripts in the right order', async () => {
    const page = exchange({ pins: [1], query: { sort: 'newest' } });
    await page.run();
    const html = page.out.body;
    assert.equal(page.out.headers['Cache-Control'], 'private, no-store');
    assert.deepEqual(page.calls, [['shared', 2, 9], ['pins', 'nimal', 2, 9]]);
    assert.match(html, /<title>Public resources \| ULLMS<\/title>/);
    assert.match(html, /<aside data-active="public">/);
    assert.match(html, /<h1>Public resources<\/h1>/);
    assert.match(html, /is-pinned/, 'the pinned link shows as pinned');
    assert.match(html, /<option value="newest" selected>/, 'the address is read');
    assert.ok(html.indexOf('/css/student-responsive.css') < html.indexOf('/css/student-kit.css') && html.indexOf('/css/student-kit.css') < html.indexOf('/css/public-resources.css'));
    const scripts = [...html.matchAll(/<script src="(\/js\/[a-z-]+\.js)" defer>/g)].map(match => match[1]);
    assert.deepEqual(scripts, ['/js/category-icons.js', '/js/portal-menu.js', '/js/portal-sidebar-jumps.js', '/js/portal-drawer.js', '/js/student-kit.js', '/js/public-page.js', '/js/overview-hero.js', '/js/tv-keypad.js'], 'the shared helpers load before the scripts that use them');
    assert.doesNotMatch(html, /<script src="\/js\/tv-polyfills\.js/, 'the polyfills are put first in <head> by server.js, not by the page');
    // portal-menu.js adds the announcements bell, the Focus mode / Shortcuts bar and the TV quick links to this slot, as on the other student pages
    assert.equal((html.match(/id="accountBell"/g) || []).length, 1);
    assert.ok(html.indexOf('id="accountBell"') < html.indexOf('class="account-hero"'), 'the slot comes before the heading');
    assert.match(html, /<link href="\/css\/account-bell\.css" rel="stylesheet">/);
});

test('a Pin Board that cannot be read does not hide the page', async () => {
    const page = exchange({ pins: new Error('down') });
    await page.run();
    assert.match(page.out.body, /public-card/);
    assert.doesNotMatch(page.out.body, /is-pinned/);
});

test('every file the page links exists', () => {
    for (const file of ['pages/css/account-bell.css', 'pages/css/student-kit.css', 'pages/css/public-resources.css', 'pages/js/student-kit.js', 'pages/js/public-page.js', 'pages/js/overview-hero.js', 'pages/js/tv-keypad.js', 'pages/js/portal-menu.js']) {
        assert.ok(fs.existsSync(path.join(root, file)), file);
    }
});

test('the styles know every class the page writes', () => {
    const css = fs.readFileSync(path.join(root, 'pages/css/public-resources.css'), 'utf8');
    const html = [render({}, { pinned: [1] }), render({ category: 'notes', university: '2' }), render({ q: 'zzz' })].join('');
    const classes = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap(match => match[1].split(/\s+/)));
    for (const name of ['public-filters', 'public-chips', 'public-chip', 'is-active', 'is-empty', 'public-summary', 'public-new-count', 'public-clear', 'public-group', 'public-list', 'public-card', 'public-card-head', 'public-new', 'public-meta', 'public-actions', 'public-open', 'public-pin', 'is-pinned', 'public-copy', 'public-report']) {
        assert.ok(classes.has(name), name + ' is written by the page');
        if (name === 'public-copy') continue; // styled with the other buttons: `.public-actions button`
        assert.ok(css.includes('.' + name), name + ' is styled');
    }
    assert.ok(css.includes('.public-empty'));
    assert.ok(css.includes('.public-actions button'));
});

test('the styles do not rely on flex gap beside a text (older TVs ignore it) and the Report button stays beside the others', () => {
    const css = fs.readFileSync(path.join(root, 'pages/css/public-resources.css'), 'utf8');
    assert.doesNotMatch(css, /\.public-chip \{[^}]*\bgap:/, 'the category shortcut puts its count apart with a margin');
    assert.match(css, /\.public-chip b \{[^}]*margin-left: 8px/);
    assert.doesNotMatch(css, /\.public-group > h2[^{]*\{[^}]*\bgap:/, 'the group heading puts its count apart with a margin');
    assert.match(css, /\.public-group > h2 small \{[^}]*margin-left/);
    assert.doesNotMatch(css, /public-report[^}]*margin-left/, 'no pushing of the Report button to the far edge');
});
