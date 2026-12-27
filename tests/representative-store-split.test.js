import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRepresentativeStore } from '../lib/representative-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = [
    'requestRepresentativeAccess', 'getRepresentativeRequest', 'getRepresentativeDashboard', 'getRepresentativeCourses',
    'createRepresentativeSubmissions', 'listRepresentativeMessages', 'addRepresentativeMessage', 'getAdminRepresentativeRequests',
    'listAdminRepresentativeSubmissions', 'listAdminRepresentativeHistory', 'reviewRepresentativeRequest', 'getAdminRepresentativeMessages', 'getRepresentativeSubmission',
    'reviewRepresentativeSubmission', 'listAdminRepresentativeMessages',
    'listRepresentativeSubmissions', 'markRepresentativeUpdatesRead', 'eraseRepresentative', 'setRepresentativeState'
];

function fakeDeps(queries) {
    const pool = { async query(sql, params) { queries.push({ sql, params }); return { rows: [{ status: 'approved', department_id: 7 }], rowCount: 1 }; } };
    let schemaChecks = 0;
    return { deps: { getPool: () => pool, ensurePlatformSchema: async () => { schemaChecks++; }, saveResourceInTransaction: async () => ({}), clearMemo: () => {} }, schemaChecks: () => schemaChecks };
}

test('the factory returns exactly the nineteen representative functions', () => {
    const { deps } = fakeDeps([]);
    const store = createRepresentativeStore(deps);
    assert.deepEqual(Object.keys(store).sort(), [...NAMES].sort());
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('a read checks the schema first, then asks the database for that user only', async () => {
    const queries = [];
    const { deps, schemaChecks } = fakeDeps(queries);
    const store = createRepresentativeStore(deps);
    const request = await store.getRepresentativeRequest('sam');
    assert.equal(request.status, 'approved');
    assert.equal(schemaChecks(), 1);
    // the first statement lifts a block that has run out (no parameters); the read after it asks for that user only
    const read = queries.find(query => /SELECT request\.status/.test(query.sql));
    assert.deepEqual(read.params, ['sam']);
    assert.match(read.sql, /portal_representative_requests/);
});

test('bad input is refused before any database work (submission count 1 to 50)', async () => {
    const queries = [];
    const { deps } = fakeDeps(queries);
    const store = createRepresentativeStore(deps);
    await assert.rejects(() => store.createRepresentativeSubmissions('sam', []), TypeError);
    await assert.rejects(() => store.createRepresentativeSubmissions('sam', new Array(51).fill({})), TypeError);
    assert.equal(queries.length, 0);
});

test('the real store still offers every representative function', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
    for (const name of ['clearRepresentativeMessages', 'createUser', 'getSession']) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/representative-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 3983);
    const own = read('lib/representative-store.js');
    assert.ok(own.split('\n').length <= 800, 'the new file stays under 800 lines');
});

test('admin submission history is read-only, limited to 50 reviewed entries', async () => {
    const queries = [];
    const { deps } = fakeDeps(queries);
    const store = createRepresentativeStore(deps);
    await store.listAdminRepresentativeHistory();
    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /^SELECT/);
    assert.match(queries[0].sql, /status IN \('approved', 'rejected'\)/);
    assert.match(queries[0].sql, /LIMIT 50/);
    assert.doesNotMatch(queries[0].sql, /UPDATE|INSERT|DELETE/);
});
