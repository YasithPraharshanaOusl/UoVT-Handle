import test from 'node:test';
import assert from 'node:assert/strict';
import { registerResourceStudio, studioAddress } from '../lib/resource-studio.js';
import { analyticsPage } from '../lib/resource-studio-analytics.js';
import { grantOptions, appendGrants, grantEditor } from '../lib/resource-grants.js';
import { createResourceStore } from '../lib/resource-store.js';
import { validatePlacements, checkTeaching, applyPlacements } from '../lib/resource-placements.js';
import { readPlacementCsv } from '../pages/js/placement-csv.js';
import { rowsFromBody } from '../lib/resource-access-page.js';

const campuses = [1, 2].map(i => ({
    uid: i, uname: i === 1 ? 'OUSL' : 'USJ', uactive: true,
    fid: i + 2, fname: 'Science', factive: true, did: i + 4, dname: 'Computing', dactive: true,
    cid: i + 6, cname: 'BSc IT', cactive: true
}));
function fakePool(resource = {}, rows = campuses) {
    const calls = [];
    const client = {
        release() { calls.push(['release']); },
        async query(sql, args) {
            calls.push([sql, args]);
            if (sql.includes('FOR UPDATE')) return { rows: [resource] };
            if (sql.includes('FROM portal_universities u')) return { rows };
            if (sql.startsWith('INSERT')) return { rowCount: args[1].length };
            return { rows: [] };
        }
    };
    return { ...client, calls, connect: async () => client };
}

test('identical degree names stay distinct across universities and levels can be combined', async () => {
    const pool = fakePool();
    const options = await grantOptions(pool, 9);
    const html = grantEditor({ id: 9 }, options);
    assert.match(html, /OUSL → Science → Computing → BSc IT \(#7\)/);
    assert.match(html, /USJ → Science → Computing → BSc IT \(#8\)/);
    assert.deepEqual(await appendGrants(pool, 9, ['c:7','c:8','c:7','f:3','d:6','u:1']), { added: 5 });
    assert.deepEqual(pool.calls.find(([sql]) => sql.startsWith('INSERT') && sql.includes('degree_course_id'))[1], [9, [7, 8]]);
    assert.ok(!pool.calls.some(([sql]) => /DELETE|UPDATE portal_resources/.test(sql)));
    assert.equal(pool.calls.at(-2)[0], 'COMMIT');
});

test('inactive ancestors, invalid IDs and admin-only resources prevent the entire share', async () => {
    for (const pool of [fakePool({ admin_only: true }), fakePool({}, [campuses[0], { ...campuses[1], factive: false }])]) {
        assert.ok((await appendGrants(pool, 9, ['c:7', 'c:8'])).error);
        assert.equal(pool.calls.at(-2)[0], 'ROLLBACK');
        assert.ok(!pool.calls.some(([sql]) => sql.startsWith('INSERT')));
    }
    for (const value of ['', 'f:-1', 'c:1e1', 'f:3x', 'c:2,4', ['c:7', null]]) assert.ok((await appendGrants({}, 9, value)).error);
});

test('one resource maps to independent semesters and the lecturer must match the destination', async () => {
    const input = rowsFromBody({ target: ['5:7', '6:8'], year: ['1','2'], semester: ['1','3'],
        subject: ['Fluid Mechanics','Fluid Mechanics'], assignment: ['10','11'], curriculum: ['2024','2026'] });
    const { rows } = validatePlacements(input, null);
    const db = { query: async () => ({ rows: [{ id: 10, department_id: 5, degree_course_id: 7 }, { id: 11, department_id: 6, degree_course_id: null }] }) };
    assert.equal(await checkTeaching(db, rows), null);
    assert.ok(await checkTeaching(db, [{ ...rows[1], lecturer_assignment_id: 10 }]));
    assert.equal(rows[1].curriculum_label, '2026');
    for (const row of rows) {
        const [card] = applyPlacements([{ id: 1 }], [], [{ ...row, resource_id: 1 }]);
        assert.equal(card.semester, row.department_id === 5 ? 1 : 3);
    }
});

test('one resource has different student cards per university and stays absent for an unrelated degree', () => {
    const resource = { id: 44, active: true, admin_only: false, batch: null, semester: null, subject_title: 'Platform title' };
    const placements = [
        { resource_id: 44, department_id: 5, degree_course_id: 7, study_year: 1, semester: 1, subject_title: 'Fluid Mechanics', module_code: 'FM-A' },
        { resource_id: 44, department_id: 6, degree_course_id: 8, study_year: 2, semester: 3, subject_title: 'Fluid Mechanics', module_code: 'FM-B' }
    ];
    const first = applyPlacements([], [resource], [placements[0]]);
    const second = applyPlacements([], [resource], [placements[1]]);
    const unrelated = applyPlacements([], [], []);
    assert.deepEqual(first.map(row => [row.subject_title, row.semester, row.module_code]), [['Fluid Mechanics', 1, 'FM-A']]);
    assert.deepEqual(second.map(row => [row.subject_title, row.semester, row.module_code]), [['Fluid Mechanics', 3, 'FM-B']]);
    assert.deepEqual(unrelated, []);
});

test('placement CSV preserves quoted fields, rejects malformed rows, refuses extra scope columns', () => {
    const header = 'departmentId,degreeCourseId,year,semester,subject,code\n';
    const [row, department] = readPlacementCsv(header + '5,7,1,1,"IT, ""A""",A\n6,,2,3,Fluids,');
    assert.equal(row.subject, 'IT, "A"');
    assert.equal(department.target, '6:');
    for (const line of ['5,7,1,0,IT,X', '6,7,1,25,IT,X', '5,7,1,1,IT,X,2025', '1,2,1,2,"IT,X', '2,xx,1,2,Title,', '5,7,1,1,IT,X\n'.repeat(101)])
        assert.throws(() => readPlacementCsv(header + line));
});

test('Studio saves skip an existing address before touching access or presentation', async () => {
    const calls = [];
    const client = { query: async sql => { calls.push(sql); return { rows: sql.includes('WHERE link_url') ? [{ id: 6 }] : [] }; }, release() {} };
    const store = createResourceStore({ ensureLegacyImport: async () => {}, getPool: () => ({ connect: async () => client }), validateVisibility: () => [] });
    const entry = { title: 'IT', semester: '1', category: 'notes', link: { label: 'notes', url: 'https://example.org' } };
    const result = await store.bulkSaveResources([entry], { all: true }, { createOnly: true });
    assert.equal(result.failed, 1);
    assert.equal(result.imported, 0);
    assert.equal(calls.at(-1), 'ROLLBACK');
    assert.ok(!calls.some(sql => /INSERT|UPDATE|DELETE/.test(sql)));
});

test('analytics exports filtered aggregates, rejects malformed ranges and escapes resource titles', async () => {
    const data = {
        metrics: { clicks: 3, students: 2, likes: 1, resources: 1, previous_clicks: 2, previous_students: 1,
            added_resources: 1, previous_added_resources: 0, new_reports: 0, reviewing_reports: 0,
            broken_links: 0, missing_covers: 0, duplicates: 0 },
        series: [], resourceSeries: [], categories: [], platforms: [],
        leaders: [{ id: '1', title: '=HYPERLINK("https://example.org") <img>', label: 'Notes', category: 'IT', platform: 'default', clicks: 3, previous_clicks: 2, likes: 1 }]
    };
    const calls = [];
    const store = {
        initialize: async () => {},
        getUniversities: async () => [], getFaculties: async () => [], getDepartments: async () => [],
        getAllDegreeCourseRows: async () => [], getResourceCategories: async () => [],
        getResourceStudioFilterOptions: async () => ({ platforms: ['default'], semesters: [] }),
        getResourceStudioAnalytics: async args => { calls.push(args); return data; }
    };
    const result = await analyticsPage(store, { format: 'csv', days: '7' });
    assert.match(result.csv, /"KPI","Total clicks","3","2"/);
    assert.ok(result.csv.includes('"\'=HYPERLINK(""https://example.org"") <img>"'));
    assert.equal(calls.at(-1).end.getTime() - calls.at(-1).start.getTime(), 7 * 24 * 60 * 60 * 1000);
    const { html } = await analyticsPage(store, { days: '7 OR TRUE' });
    assert.equal(calls.at(-1).end.getTime() - calls.at(-1).start.getTime(), 28 * 24 * 60 * 60 * 1000);
    assert.match(html, /&lt;img&gt;/);
    assert.match(html, /Current helpful votes on matching resources/);
});

test('Studio reports preserve the admin handler and redirect inside Studio, analytics is read-only', async () => {
    assert.equal(studioAddress('/team/admin/link-reports?tab=reviewing'), '/team/resource-studio/reports?tab=reviewing');
    let route;
    registerResourceStudio({ all: (_, fn) => { route = fn; } }, (page, req, res) => {
        assert.equal(page, 'team/admin/link-reports');
        return res.redirect(303, '/team/admin/link-reports?done=fixed');
    });
    const store = { getSession: async () => 'tester', staffCredentials: { currentUsername: async () => 'tester', mustChange: async () => false } };
    const res = { redirect: (...args) => args, send: x => x, sendStatus: x => x };
    const req = { method: 'POST', params: { section: 'reports' }, app: { locals: { portalStore: store } } };
    assert.deepEqual(await route(req, res), [302, '/team/admin/login']);
    req.headers = { cookie: 'adminSessionToken=test' };
    assert.deepEqual(await route(req, res), [303, '/team/resource-studio/reports?done=fixed']);
    req.params.section = 'analytics';
    assert.equal(await route(req, res), 405);
});

test('the Library pairs campus and period on one placement and preserves legacy filters when disabled', async t => {
    const { buildResourceFilter } = await import('../lib/resource-admin-store.js');
    const before = process.env.RESOURCE_PLACEMENTS;
    t.after(() => {
        if (before == null) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = before;
    });
    const filters = { audience: { level: 'university', id: '2' }, semester: '3' };
    delete process.env.RESOURCE_PLACEMENTS;
    assert.doesNotMatch(buildResourceFilter(filters).whereSql, /portal_resource_placements/);
    process.env.RESOURCE_PLACEMENTS = 'on';
    const { whereSql, values } = buildResourceFilter(filters);
    assert.deepEqual(values, ['2', 3]);
    assert.match(whereSql, /pf\.university_id = \$1 AND \(CASE WHEN p\.semester >= 9 THEN p\.semester \+ 1 ELSE p\.semester END\) = \$2/);
    assert.doesNotMatch(buildResourceFilter({ ...filters, semester: '9' }).whereSql, /portal_resource_placements/);
});
