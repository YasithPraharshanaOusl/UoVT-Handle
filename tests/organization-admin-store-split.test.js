import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOrganizationAdminStore } from '../lib/organization-admin-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = ['getUniversities', 'addUniversity', 'setUniversityActive', 'deleteUniversity', 'getDepartments', 'getFaculties',
    'addFaculty', 'setFacultyActive', 'deleteFaculty', 'addDepartment', 'setDepartmentActive', 'deleteDepartment', 'renameOrganization'];

function setup(...results) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    return { store: createOrganizationAdminStore({ getPool: () => pool }), queries };
}

test('the factory returns the thirteen functions and needs only the pool', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('the three lists return the rows and put ULLMS first', async () => {
    for (const name of ['getUniversities', 'getFaculties', 'getDepartments']) {
        const made = setup({ rows: [{ id: 1 }, { id: 2 }] });
        assert.deepEqual(await made.store[name](), [{ id: 1 }, { id: 2 }], name);
        assert.match(made.queries[0].sql, /ORDER BY university\.is_home DESC/, name);
    }
});

test('adding is true only when one row was added (a duplicate is false), and parents must be active', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 0 }, { rowCount: 1 }, { rowCount: 0 });
    assert.equal(await made.store.addUniversity('Other University'), true);
    assert.equal(await made.store.addUniversity('Other University'), false);
    assert.equal(await made.store.addFaculty('Science', 4), true);
    assert.deepEqual(made.queries[2].params, ['Science', 4]);
    assert.match(made.queries[2].sql, /university\.active = TRUE/);
    assert.equal(await made.store.addDepartment('Physics', 9), false);
    assert.deepEqual(made.queries[3].params, ['Physics', 9]);
    assert.match(made.queries[3].sql, /faculty\.active = TRUE AND university\.active = TRUE/);
});

test('ULLMS itself can never be switched off or deleted', async () => {
    const made = setup({ rowCount: 0 }, { rowCount: 0 });
    assert.equal(await made.store.setUniversityActive(1, false), false);
    assert.match(made.queries[0].sql, /is_home = FALSE OR \$2 = TRUE/);
    assert.equal(await made.store.deleteUniversity(1), false);
    assert.match(made.queries[1].sql, /university\.is_home = FALSE/);
});

test('a university, faculty or department that is still in use is not deleted', async () => {
    const made = setup({ rowCount: 0 }, { rowCount: 0 }, { rowCount: 0 });
    await made.store.deleteUniversity(5);
    await made.store.deleteFaculty(5);
    await made.store.deleteDepartment(5);
    assert.match(made.queries[0].sql, /NOT EXISTS \(SELECT 1 FROM portal_faculties/);
    assert.match(made.queries[0].sql, /NOT EXISTS \(SELECT 1 FROM portal_users/);
    assert.match(made.queries[1].sql, /NOT EXISTS \(SELECT 1 FROM portal_departments/);
    assert.match(made.queries[2].sql, /NOT EXISTS \(SELECT 1 FROM portal_users/);
    assert.match(made.queries[2].sql, /NOT EXISTS \(SELECT 1 FROM portal_resource_departments/);
    for (const q of made.queries) assert.deepEqual(q.params, [5]);
});

test('the last active faculty or department cannot be switched off, but anything can be switched on', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 0 });
    assert.equal(await made.store.setFacultyActive(3, true), true);
    assert.deepEqual(made.queries[0].params, [3, true]);
    assert.match(made.queries[0].sql, /\$2 = TRUE OR EXISTS/);
    assert.match(made.queries[0].sql, /other_faculty\.id <> \$1/);
    assert.equal(await made.store.setDepartmentActive(3, false), false);
    assert.match(made.queries[1].sql, /\$2 = TRUE OR EXISTS/);
    assert.match(made.queries[1].sql, /other_department\.id <> \$1/);
});

test('the real store still offers all twelve, the store no longer defines them, and it stays under its lowered limit', () => {
    const real = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof real[name], 'function', name);
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/organization-admin-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2710);
});
