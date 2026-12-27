import { servedCssGzipSize } from './helpers/served-css-budget.js';
// Tests for DEG-06, DEG-07, DEG-08, DEG-10, DEG-11, DEG-12, DEG-13, DEG-14, DEG-15, UX-01, UX-04, UX-05, UX-06, UX-09.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createResourceStore } from '../lib/resource-store.js';
import { createResourceAdminStore } from '../lib/resource-admin-store.js';
import { createResourceMetaStore } from '../lib/resource-meta-store.js';
import { visibleToStudentSql } from '../lib/resource-scope.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('DEG-06: resource store saves semester, study_year, programme, admin_only, and groups library buckets cleanly', async () => {
    const saved = [];
    const libraryRows = [
        { id: 1, category: 'notes', semester: 3, study_year: null, subject_title: 'Thermo', link_type: 'drive', link_label: 'S3 pack', link_url: 'https://x.lk/s3' },
        { id: 2, category: 'notes', semester: null, study_year: 2, subject_title: 'Year 2 Project', link_type: 'drive', link_label: 'Year 2 brief', link_url: 'https://x.lk/y2' },
        { id: 3, category: 'degreeHandbook', semester: null, study_year: null, subject_title: 'BTech Handbook', link_type: 'default', link_label: 'Read handbook', link_url: 'https://x.lk/hb' }
    ];
    const client = {
        async query(sql, params) {
            if (/INSERT INTO portal_resources/.test(sql)) { saved.push(params); return { rows: [{ id: saved.length }], rowCount: 1 }; }
            return { rows: [], rowCount: 0 };
        },
        release() {}
    };
    const pool = {
        async query() { return { rows: libraryRows, rowCount: libraryRows.length }; },
        async connect() { return client; }
    };
    const rStore = createResourceStore({
        getPool: () => pool,
        memo: async (_k, _s, load) => load(),
        memoSeconds: 30,
        ensureLegacyImport: async () => {},
        getResourceCategories: async () => [{ slug: 'notes' }, { slug: 'degreeHandbook' }],
        validateVisibility: v => (v.all || v.adminOnly ? [] : v.departmentIds)
    });

    await rStore.saveResource('notes', { kind: 'year', year: 2 }, { title: 'Year 2 Project', link: { type: 'drive', label: 'Brief', url: 'https://x.lk/y2' } }, { all: true, departmentIds: [] });
    await rStore.saveResource('degreeHandbook', { kind: 'programme' }, { title: 'Handbook', link: { type: 'default', label: 'Read', url: 'https://x.lk/hb' } }, { all: false, adminOnly: true, departmentIds: [] });

    assert.equal(saved[0][1], null, 'year resource stores NULL semester');
    assert.equal(saved[0][2], 2, 'year resource stores study_year = 2');
    assert.equal(saved[1][1], null, 'programme resource stores NULL semester');
    assert.equal(saved[1][2], null, 'programme resource stores NULL study_year');
    assert.equal(saved[1][8], true, 'admin-only resource stores admin_only = true');

    const lib = await rStore.getPortalDatabase(1, null);
    assert.equal(lib.notes['3'].length, 1);
    assert.equal(lib.notes['year:2'].length, 1);
    assert.equal(lib.degreeHandbook.programme.length, 1);
});

test('UX-06 / UX-05: visibleToStudentSql hides admin_only, and category store reads & updates semester_wise', async () => {
    assert.match(visibleToStudentSql('r', '$1', '$2'), /COALESCE\(r\.admin_only, FALSE\) = FALSE/);

    const queries = [];
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (/SELECT category\.slug/.test(sql)) return { rows: [{ slug: 'handbook', label: 'Handbook', semester_wise: false }], rowCount: 1 };
            return { rows: [{ slug: 'handbook', label: 'Handbook', semester_wise: true }], rowCount: 1 };
        }
    };
    const meta = createResourceMetaStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, clearMemo: () => {} });
    const cats = await meta.getResourceCategories();
    assert.equal(cats[0].semester_wise, false);
    await meta.updateResourceCategory('handbook', 'Handbook', '▤', false);
    assert.ok(queries.some(q => /semester_wise = COALESCE\(\$6, semester_wise\)/.test(q.sql) && q.params[5] === false));
});

test('DEG-07 / UX-04 / UX-06 / UX-09 / DEG-12: submit page maps the semester selector and supports university/faculty/admin visibility', async () => {
    const keepAdmin = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'admin';
    try {
    const saved = [];
    const bulkSaved = [];
    const store = {
        initialize: async () => {},
        getSession: async () => 'admin',
        getSystemSettings: async () => ({}),
        getActiveDepartments: async () => [
            { id: 10, name: 'Engineering', faculty: 'Tech', university: 'Open Partner Uni' },
            { id: 11, name: 'Media Arts Production Technology', faculty: 'Industrial', university: 'ULLMS' }
        ],
        getUniversities: async () => [{ id: 1, name: 'ULLMS', active: true }, { id: 2, name: 'Open Partner Uni', active: true }],
        getFaculties: async () => [{ id: 5, name: 'Industrial', university: 'ULLMS', active: true, university_active: true }],
        getResourceCategories: async () => [{ slug: 'degreeHandbook', label: 'Degree handbook', semester_wise: false }],
        getAllDegreeCourseRows: async () => [{ active: true, duration_years: 5, semesters_per_year: 2 }],
        saveResource: async (...args) => { saved.push(args); return true; },
        bulkSaveResources: async entries => { bulkSaved.push(entries); return { imported: entries.length, failed: 0, errors: [] }; },
        recordSecurityEvent: async () => {}
    };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/admin/submit');
    const out = { html: '', status: 200 };
    const res = { send(b) { out.html = b; return this; }, status(c) { out.status = c; return this; }, redirect(c) { out.status = c; return this; }, setHeader() {} };

    // POST a semester-specific resource to a partner university.
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' },
        body: {
            pageClass: 'degreeHandbook', semNumber: '4',
            title: 'Year 2 Handbook', linkType: 'default', label: 'Open handbook', url: 'https://x.lk/h',
            visibilityMode: 'university', universityIds: ['2']
        },
        app: { locals: { portalStore: store } }
    }, res);
    assert.equal(saved[0][1], '4');
    assert.deepEqual(saved[0][3].universityIds, [2]);

    // Both fixed scopes map to their canonical semester codes even if the hidden dropdown has a semester value.
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' },
        body: {
            pageClass: 'degreeHandbook', periodKind: 'pre-academic', semNumber: '1',
            title: 'Orientation Plan', linkType: 'default', label: 'Open orientation', url: 'https://x.lk/orientation',
            visibilityMode: 'admin'
        },
        app: { locals: { portalStore: store } }
    }, res);
    assert.equal(saved[1][1], '9', 'Pre-academic is stored as semester nine');
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' },
        body: {
            pageClass: 'degreeHandbook', periodKind: 'common', semNumber: '1',
            title: 'Internal Plan', linkType: 'default', label: 'Plan', url: 'https://x.lk/internal',
            visibilityMode: 'admin'
        },
        app: { locals: { portalStore: store } }
    }, res);
    assert.equal(saved[2][1], '0', 'Common is stored as semester zero');
    assert.equal(saved[2][3].adminOnly, true);

    // Blank import semester cells use the chosen fixed-scope fallback.
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' }, resourceTab: 'import',
        body: { action: 'bulk-import', defaultPeriodKind: 'pre-academic', defaultSemester: '1', defaultCategory: 'degreeHandbook', visibilityMode: 'public' },
        bulkRows: [{ title: 'Orientation notes', label: 'Open notes', url: 'https://x.lk/notes' }],
        app: { locals: { portalStore: store } }
    }, res);
    assert.equal(bulkSaved[0][0].semester, '9');
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' }, resourceTab: 'import',
        body: { action: 'bulk-import', defaultPeriodKind: 'common', defaultSemester: '1', defaultCategory: 'degreeHandbook', visibilityMode: 'public' },
        bulkRows: [{ title: 'General notes', label: 'Open notes', url: 'https://x.lk/general' }],
        app: { locals: { portalStore: store } }
    }, res);
    assert.equal(bulkSaved[1][0].semester, '0');

    // CSV academic numbers are not stored codes: plain 9 remains Pre-academic, while "Semester 9" is term 9.
    // Defaults apply only to blank cells; invalid nonblank values do not silently become the default.
    await handler({
        method: 'POST', query: {}, headers: { cookie: 'adminSessionToken=abc' }, resourceTab: 'import',
        body: { action: 'bulk-import', defaultSemester: '2', defaultCategory: 'degreeHandbook', visibilityMode: 'public' },
        bulkRows: [
            { category: 'degreeHandbook', semester: '10', title: 'Semester ten', label: 'Open', url: 'https://x.lk/ten' },
            { category: 'degreeHandbook', semester: 'Semester 9', title: 'Semester nine', label: 'Open', url: 'https://x.lk/nine' },
            { category: 'degreeHandbook', semester: '', title: 'Defaulted', label: 'Open', url: 'https://x.lk/defaulted' },
            { category: 'degreeHandbook', semester: 'bad', title: 'Invalid semester', label: 'Open', url: 'https://x.lk/invalid' },
            { category: 'not-a-category', semester: '', title: 'Invalid category', label: 'Open', url: 'https://x.lk/category' }
        ],
        app: { locals: { portalStore: store } }
    }, res);
    assert.deepEqual(bulkSaved[2].map(entry => entry.semester), ['11', '10', '2']);

    // Both forms render the three scope choices and the highest configured degree semester.
    await handler({ method: 'GET', query: {}, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store } } }, res);
    assert.match(out.html, /name="periodKind" value="semester"/);
    assert.match(out.html, /name="periodKind" value="pre-academic"/);
    assert.match(out.html, /name="periodKind" value="common"/);
    const submitSemesterOptions = out.html.match(/<select id="semNumber" name="semNumber" aria-describedby="semesterCaption"[^>]*>([\s\S]*?)<\/select>/)?.[1] || '';
    assert.match(submitSemesterOptions, /Semester 1/);
    assert.match(submitSemesterOptions, /Semester 10/);
    assert.doesNotMatch(submitSemesterOptions, /Semester 11/);
    assert.doesNotMatch(submitSemesterOptions, /Common|Pre-academic/);
    assert.match(out.html, /name="visibilityMode" value="university"/);
    assert.match(out.html, /name="visibilityMode" value="faculty"/);
    assert.match(out.html, /name="visibilityMode" value="admin"/);

    await handler({ method: 'GET', query: {}, headers: { cookie: 'adminSessionToken=abc' }, resourceTab: 'import', app: { locals: { portalStore: store } } }, res);
    assert.match(out.html, /name="defaultPeriodKind" value="semester"/);
    assert.match(out.html, /name="defaultPeriodKind" value="pre-academic"/);
    assert.match(out.html, /name="defaultPeriodKind" value="common"/);
    const importSemesterOptions = out.html.match(/<select id="defaultSemester" name="defaultSemester" aria-describedby="defaultSemesterHelp">([\s\S]*?)<\/select>/)?.[1] || '';
    assert.match(importSemesterOptions, /Semester 1/);
    assert.match(importSemesterOptions, /Semester 8/);
    assert.doesNotMatch(importSemesterOptions, /Common|Pre-academic/);
    } finally {
        if (keepAdmin === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = keepAdmin;
    }
});

test('DEG-08: library.js renders This semester, This year, Whole degree programme & Start here strip', () => {
    const elements = new Map();
    const created = [];
    const makeEl = (tag = 'div', id = '') => {
        const el = {
            tagName: tag.toUpperCase(), id, className: '', textContent: '', value: '', hidden: false,
            children: [], dataset: {}, style: {}, attributes: {}, listeners: {},
            setAttribute(k, v) { this.attributes[k] = String(v); },
            removeAttribute(k) { delete this.attributes[k]; },
            getAttribute(k) { return this.attributes[k]; },
            addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
            append(...nodes) { this.children.push(...nodes); },
            before() {}, after() {}, insertBefore() {},
            replaceChildren(...nodes) { this.children = nodes; },
            classList: { add() {}, remove() {}, toggle() {} },
            querySelector: () => null,
            querySelectorAll: () => [],
            closest: () => null
        };
        created.push(el);
        if (id) elements.set(id, el);
        return el;
    };
    const rootEl = makeEl('div', 'library');
    rootEl.dataset = { category: 'lectureVideo', semester: '3', sort: 'az', view: 'list' };
    const searchEl = makeEl('input', 'resourceSearch');
    const countEl = makeEl('span', 'resourceCount');
    const resultsEl = makeEl('div', 'resourceResults');
    const doc = {
        getElementById: id => elements.get(id) || null,
        querySelector: () => makeEl('div'),
        querySelectorAll: sel => sel.includes('data-category') ? [{ dataset: { category: 'lectureVideo', label: 'Lecture videos' }, className: '', attributes: {}, setAttribute() {}, removeAttribute() {}, classList: { toggle() {} } }] : [],
        createElement: tag => makeEl(tag),
        createElementNS: (_, tag) => makeEl(tag),
        body: makeEl('body'),
        addEventListener() {}
    };
    const fetchCalls = [];
    const ctx = {
        window: { location: { href: 'https://x.lk/account/learn?class=lectureVideo&semNumber=3' }, history: { replaceState() {}, pushState() {} }, addEventListener() {}, dispatchEvent() {}, innerWidth: 1280, scrollTo() {} },
        document: doc,
        sessionStorage: { getItem: () => null, setItem() {} },
        localStorage: { getItem: () => null, setItem() {} },
        fetch: async (url) => {
            fetchCalls.push(url);
            if (url.includes('/api/student/library')) {
                return {
                    ok: true,
                    json: async () => ({
                        database: {
                            lectureVideo: {
                                '3': [{ title: 'Fluid Mechanics', links: [{ id: 11, type: 'yt', label: 'Sem 3 Vid', url: 'https://youtu.be/1' }] }],
                                'year:2': [{ title: 'Year 2 Seminar', links: [{ id: 12, type: 'yt', label: 'Year 2 Vid', url: 'https://youtu.be/2' }] }],
                                programme: [{ title: 'BTech Research Guide', links: [{ id: 13, type: 'drive', label: 'Full Guide', url: 'https://drive.google.com/3' }] }]
                            },
                            degreeHandbook: { programme: [{ title: 'Handbook', links: [{ id: 14, type: 'default', label: 'Open Handbook', url: 'https://x.lk/hb' }] }] },
                            timetable: {}
                        },
                        pinnedIds: [],
                        lastVisitAt: null
                    })
                };
            }
            return { ok: true, json: async () => ({}) };
        },
        URL, URLSearchParams, CustomEvent: class { constructor(t) { this.type = t; } }, setTimeout, clearTimeout
    };
    ctx.window.document = doc;
    vm.runInNewContext(read('pages/js/library-card.js'), ctx);
    vm.runInNewContext(read('pages/js/library.js'), ctx);

    return new Promise(resolve => setTimeout(() => {
        const textOut = JSON.stringify(resultsEl.children);
        assert.match(textOut, /Fluid Mechanics/);
        assert.match(textOut, /This year \(Year 2\)/);
        assert.match(textOut, /Whole degree programme/);
        assert.equal(countEl.textContent, '3 subjects');
        const startHere = elements.get('libraryStartHere') || created.find(el => el.id === 'libraryStartHere');
        assert.ok(startHere, 'Expected #libraryStartHere section to be created');
        assert.equal(startHere.hidden, false);
        assert.match(JSON.stringify(startHere.children), /Your degree handbook/);
        assert.match(JSON.stringify(startHere.children), /Your timetable has not been added yet\./);
        resolve();
    }, 30));
});

test('DEG-10 / UX-01 / DEG-13 / DEG-14: admin resource list period/scope filters, Today missing line, student CSS < 40 KB', () => {
    const linksPage = read('lib/admin-links-page.js');
    assert.match(linksPage, /resourcePeriodLabel/);
    assert.match(linksPage, /Only admin/);
    assert.match(linksPage, /value="programme"/);
    assert.match(linksPage, /value="year:\$\{y\}"/);

    const adminDashStore = read('lib/admin-dashboard-store.js');
    assert.match(adminDashStore, /missing_handbooks/);
    assert.match(adminDashStore, /missing_timetables/);
    const dashPage = read('pages/team/admin/dashboard.jsx');
    assert.match(dashPage, /missingEssentialsLine/);

    const gz = f => servedCssGzipSize(read(`pages/css/${f}`));
    const studentCss = ['tokens.css', 'theme.css', 'styles.css', 'loading.css', 'account.css', 'portal-menu.css', 'library-cards.css', 'dashboard-calm.css', 'settings-tabs.css', 'account-bell.css', 'student-responsive.css']
        .reduce((n, f) => n + gz(f), 0);
    assert.ok(studentCss < 40 * 1024, `Student CSS gzip: ${(studentCss / 1024).toFixed(1)} KB`);
});
