import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createResourceStore } from '../lib/resource-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getPortalDatabase', 'saveResourceInTransaction', 'saveResource', 'bulkSaveResources'];

function setup({ rows = [], activeDepartments = 1, failSave = false, placementRows = [], failPlacement = false } = {}) {
    const queries = [], clientQueries = [], memoCalls = [];
    let released = 0, legacy = 0, nextId = 10;
    const client = {
        async query(sql, params) {
            clientQueries.push({ sql: sql.trim().split(/\s+/).slice(0, 2).join(' '), params });
            if (failSave && /INSERT INTO portal_resources/.test(sql)) throw new Error('boom');
            if (failPlacement && /INSERT INTO portal_resource_placements/.test(sql)) throw new Error('placement failed');
            if (/SELECT department.id/.test(sql)) return { rows: [], rowCount: activeDepartments };
            if (/FROM portal_departments d JOIN portal_faculties f/.test(sql)) return { rows: placementRows, rowCount: placementRows.length };
            if (/INSERT INTO portal_resources/.test(sql)) return { rows: [{ id: ++nextId }], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount: rows.length }; },
        async connect() { return client; }
    };
    const store = createResourceStore({
        getPool: () => pool,
        memo: async (key, seconds, load) => { memoCalls.push({ key, seconds }); return load(); },
        memoSeconds: 30,
        ensureLegacyImport: async () => { legacy++; },
        getResourceCategories: async () => [{ slug: 'notes' }, { slug: 'papers' }],
        validateVisibility: v => { if (!v) throw new TypeError('bad'); return v.all ? [] : v.departmentIds; }
    });
    return { store, queries, clientQueries, memoCalls, released: () => released, legacy: () => legacy };
}

const resource = { title: 'Maths', link: { type: 'pdf', label: 'Notes', url: 'https://x.y/a' } };

test('the factory returns exactly the four functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('the department list is kept in memory per department and grouped by category, semester and subject', async () => {
    const made = setup({ rows: [
        { id: 1, category: 'notes', semester: 1, subject_title: 'Maths', link_type: 'pdf', link_label: 'A', link_url: 'u1' },
        { id: 2, category: 'notes', semester: 1, subject_title: 'maths', link_type: 'pdf', link_label: 'B', link_url: 'u2' },
        { id: 3, category: 'notes', semester: 2, subject_title: 'Physics', link_type: 'pdf', link_label: 'C', link_url: 'u3' }
    ] });
    const database = await made.store.getPortalDatabase(7);
    assert.deepEqual(made.memoCalls, [{ key: 'resources:7:0', seconds: 30 }]);
    assert.deepEqual(Object.keys(database), ['notes', 'papers']);
    assert.deepEqual(database.papers, {});
    assert.equal(database.notes['1'].length, 1, 'same subject, any letter case');
    assert.equal(database.notes['1'][0].links.length, 2);
    assert.equal(database.notes['2'][0].title, 'Physics');
    assert.deepEqual(made.queries[0].params, [7, null], 'department, then the degree course (empty here)');
    assert.equal(made.legacy(), 1);
});

test('one save runs in one transaction and gives the connection back', async () => {
    const made = setup();
    assert.equal(await made.store.saveResource('notes', '1', resource, { all: true, departmentIds: [] }), true);
    assert.equal(made.clientQueries[0].sql, 'BEGIN');
    assert.equal(made.clientQueries.at(-1).sql, 'COMMIT');
    assert.equal(made.released(), 1);
});

test('the Common tab is stored as semester zero, not as an unsplit programme resource', async () => {
    const made = setup();
    await made.store.saveResource('notes', '0', resource, { all: true, departmentIds: [] });
    const insert = made.clientQueries.find(query => query.sql === 'INSERT INTO');
    assert.equal(insert.params[1], 0);
    assert.equal(insert.params[2], null);
});

test('a save to chosen departments checks they are active and links them', async () => {
    const made = setup();
    await made.store.saveResource('notes', '1', resource, { all: false, departmentIds: [4] });
    assert.equal(made.clientQueries.filter(q => q.sql === 'INSERT INTO').length, 2, 'the resource and one department link');
    const bad = setup({ activeDepartments: 0 });
    await assert.rejects(() => bad.store.saveResource('notes', '1', resource, { all: false, departmentIds: [4] }), /not active/);
    assert.ok(bad.clientQueries.some(q => q.sql === 'ROLLBACK'));
    assert.equal(bad.released(), 1);
});

test('a failed save rolls back and gives the connection back', async () => {
    const made = setup({ failSave: true });
    await assert.rejects(() => made.store.saveResource('notes', '1', resource, { all: true, departmentIds: [] }), /boom/);
    assert.equal(made.clientQueries.at(-1).sql, 'ROLLBACK');
    assert.equal(made.released(), 1);
});

test('resource and all validated academic placements commit together', async t => {
    const previous = process.env.RESOURCE_PLACEMENTS;
    process.env.RESOURCE_PLACEMENTS = 'on';
    t.after(() => previous === undefined ? delete process.env.RESOURCE_PLACEMENTS : process.env.RESOURCE_PLACEMENTS = previous);
    const academic = [
        { department_id: 4, degree_course_id: 9, duration_years: 3, semesters_per_year: 2, active: true, degree_active: true },
        { department_id: 8, degree_course_id: 12, duration_years: 4, semesters_per_year: 3, active: true, degree_active: true }
    ];
    const placements = [
        { departmentId: 4, degreeCourseId: 9, studyYear: 1, semester: 1, subjectTitle: 'Fluid Mechanics', assignmentId: '', curriculum: '2026' },
        { departmentId: 8, degreeCourseId: 12, studyYear: 1, semester: 3, subjectTitle: 'Fluid Mechanics', assignmentId: '', curriculum: '2027' }
    ];
    const made = setup({ placementRows: academic, activeDepartments: 2 });
    assert.equal(await made.store.saveResource('notes', '1', resource, { all: false, departmentIds: [4, 8] }, { createOnly: true, placements }), true);
    const writes = made.clientQueries.map(row => row.sql);
    assert.ok(writes.indexOf('BEGIN') < writes.findIndex(sql => sql === 'INSERT INTO'));
    assert.equal(writes.filter(sql => sql === 'INSERT INTO').length, 5, 'resource, two direct grants and two placements');
    assert.equal(writes.at(-1), 'COMMIT');

    const invalid = setup({ placementRows: academic.slice(0, 1), activeDepartments: 2 });
    await assert.rejects(() => invalid.store.saveResource('notes', '1', resource, { all: true, departmentIds: [] }, { createOnly: true, placements }), /not active/);
    assert.equal(invalid.clientQueries.at(-1).sql, 'ROLLBACK');
    assert.equal(invalid.clientQueries.some(row => row.sql === 'INSERT INTO'), false);

    const failed = setup({ placementRows: academic, activeDepartments: 2, failPlacement: true });
    await assert.rejects(() => failed.store.saveResource('notes', '1', resource, { all: true, departmentIds: [] }, { createOnly: true, placements }), /placement failed/);
    assert.equal(failed.clientQueries.at(-1).sql, 'ROLLBACK');
});

test('the bulk import accepts 1 to 2,000 rows, reports bad rows by sheet row number and keeps the first 25 errors', async () => {
    const made = setup();
    const visibility = { all: true, departmentIds: [] };
    assert.equal((await made.store.bulkSaveResources([], visibility)).imported, 0);
    assert.match((await made.store.bulkSaveResources(new Array(2001).fill({}), visibility)).errors[0], /between 1 and 2,000/);
    assert.equal((await made.store.bulkSaveResources(new Array(2000).fill({}), visibility)).failed, 2000);
    const mixed = await made.store.bulkSaveResources([
        { category: 'notes', semester: 1, title: 'Maths', link: { type: 'pdf', label: 'N', url: 'https://x.y/a' } },
        { category: 'notes', semester: 10, title: 'Semester 9', link: { type: 'yt', label: 'N', url: 'https://x.y/b' } }
    ], visibility);
    assert.equal(mixed.imported, 2);
    assert.deepEqual(mixed.importedLinks, ["https://x.y/a", "https://x.y/b"]);
    assert.equal(mixed.failed, 0);
    assert.ok(made.clientQueries.some(query => query.sql === 'INSERT INTO' && query.params[1] === 10),
        'Semester 9 is stored under period code 10');
    const many = await made.store.bulkSaveResources(new Array(40).fill({}), visibility);
    assert.equal(many.failed, 40);
    assert.equal(many.errors.length, 25);
});

test('the real store still offers the three public ones', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of ['getPortalDatabase', 'saveResource', 'bulkSaveResources']) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/resource-store\.js'/);
    for (const name of [...NAMES, 'loadPortalDatabase']) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1001);
});

test('failed imports are excluded from the links sent to bulk mapping', async () => {
    const entry = { category: 'notes', semester: 1, ...resource };
    const result = await setup({ failSave: true }).store.bulkSaveResources([entry], { all: true });
    assert.equal(result.failed, 1);
    assert.deepEqual(result.importedLinks, []);
});
