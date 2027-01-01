import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createResourceAdminStore } from '../lib/resource-admin-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getAdminResources', 'getResourceBatches', 'getResourcePlacementPage', 'updateResourceDetails', 'setResourceActive', 'deleteResource', 'updateResourceVisibility'];

function setup({ rowCount = 1, rows = [], activeDepartments = 2, updated = 1 } = {}) {
    const queries = [], clientQueries = [];
    let released = 0;
    const client = {
        async query(sql, params) {
            clientQueries.push(sql.trim().split(/\s+/).slice(0, 2).join(' '));
            if (/SELECT department.id/.test(sql)) return { rows: [], rowCount: activeDepartments };
            if (/UPDATE portal_resources/.test(sql)) return { rows: [], rowCount: updated };
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount }; },
        async connect() { return client; }
    };
    const store = createResourceAdminStore({
        getPool: () => pool,
        ensurePlatformSchema: async () => {},
        validateVisibility: v => { if (!v) throw new TypeError('bad'); return v.all ? [] : v.departmentIds; }
    });
    return { store, queries, clientQueries, released: () => released };
}

test('the factory returns its resource management functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('the plain list returns the rows directly', async () => {
    const made = setup({ rows: [{ id: 1 }] });
    assert.ok(Array.isArray(await made.store.getAdminResources()));
});

test('edit, switch and delete report whether one row was changed', async () => {
    assert.equal(await setup().store.setResourceActive(1, false), true);
    assert.equal(await setup({ rowCount: 0 }).store.setResourceActive(1, false), false);
    assert.equal(await setup().store.deleteResource(1), true);
    assert.equal(await setup({ rowCount: 0 }).store.deleteResource(1), false);
    assert.equal(await setup().store.updateResourceDetails(1, { subjectTitle: 'T', linkType: 'pdf', linkLabel: 'L', linkUrl: 'https://x.y' }), true);
});

test('a link can be moved to another category and semester, and a new address forgets the old link check', async () => {
    const made = setup();
    await made.store.updateResourceDetails(1, { subjectTitle: 'T', linkType: 'yt', linkLabel: 'L', linkUrl: 'https://x.y', category: 'shortNotes', semester: '3' });
    const query = made.queries?.[0] || made.clientQueries?.[0];
    void query;
    const source = fs.readFileSync(new URL('../lib/resource-admin-store.js', import.meta.url), 'utf8');
    assert.match(source, /category = COALESCE\(\$6, category\), semester = COALESCE\(\$7::INT, semester\)/);
    assert.match(source, /link_status = CASE WHEN link_url IS DISTINCT FROM \$5 THEN NULL ELSE link_status END/);
    const page = fs.readFileSync(new URL('../lib/admin-links-page.js', import.meta.url), 'utf8');
    assert.match(page, /<select name="category" required>/);
    assert.match(page, /<select name="semester" required>/);
});

test('changing visibility to chosen departments checks them, replaces the list and commits', async () => {
    const made = setup({ activeDepartments: 2 });
    assert.equal(await made.store.updateResourceVisibility(5, { all: false, departmentIds: [1, 2] }), true);
    assert.equal(made.clientQueries[0], 'BEGIN');
    assert.equal(made.clientQueries.filter(q => q === 'INSERT INTO').length, 2);
    assert.equal(made.clientQueries.at(-1), 'COMMIT');
    assert.equal(made.released(), 1);
});

test('an inactive department stops the change and rolls back; an unknown resource returns false', async () => {
    const bad = setup({ activeDepartments: 1 });
    await assert.rejects(() => bad.store.updateResourceVisibility(5, { all: false, departmentIds: [1, 2] }), /not active/);
    assert.ok(bad.clientQueries.includes('ROLLBACK'));
    assert.equal(bad.released(), 1);
    const none = setup({ updated: 0 });
    assert.equal(await none.store.updateResourceVisibility(5, { all: true, departmentIds: [] }), false);
    assert.ok(none.clientQueries.includes('ROLLBACK'));
});

test('invalid visibility is refused before any connection is taken', async () => {
    const made = setup();
    await assert.rejects(() => made.store.updateResourceVisibility(5, null), /bad/);
    assert.equal(made.clientQueries.length, 0);
});

test('the real store still offers all five', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/resource-admin-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1398);
});
