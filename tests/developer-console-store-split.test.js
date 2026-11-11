import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDeveloperConsoleStore } from '../lib/developer-console-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['exportTable', 'runReadOnlyQuery', 'getConsoleSchema'];

function setup({ rows = [], fields = [] } = {}) {
    const queries = [], clientQueries = [];
    let released = 0, schema = 0;
    const client = {
        async query(arg) {
            clientQueries.push(typeof arg === 'string' ? arg : arg.text);
            if (typeof arg === 'object') return { fields: fields.map(name => ({ name })), rows };
            return { rows: [] };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) { queries.push({ sql, params }); return { fields: fields.map(name => ({ name })), rows }; },
        async connect() { return client; }
    };
    const store = createDeveloperConsoleStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; } });
    return { store, queries, clientQueries, released: () => released, schema: () => schema };
}

test('the factory returns exactly the three functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('the export refuses a table that is not on the list and caps the limit at 10,000', async () => {
    const made = setup({ fields: ['id'], rows: [{ id: 1 }] });
    await assert.rejects(() => made.store.exportTable('portal_password_resets'), error => error.code === 'PORTAL_EXPORT_TABLE_REJECTED');
    const result = await made.store.exportTable('portal_resources', { limit: 999999 });
    assert.deepEqual(result.columns, ['id']);
    assert.deepEqual(made.queries[0].params, [10000]);
    assert.equal(made.schema(), 2);
});

test('the console refuses a statement that is not a read, before taking a connection', async () => {
    const made = setup();
    await assert.rejects(() => made.store.runReadOnlyQuery('DELETE FROM portal_users'), error => error.code === 'PORTAL_QUERY_REJECTED');
    assert.equal(made.clientQueries.length, 0);
});

test('a read runs in a READ ONLY transaction with a timeout, is capped, rolled back and the connection returned', async () => {
    const made = setup({ fields: ['n'], rows: [[1], [2], [3]] });
    const result = await made.store.runReadOnlyQuery('SELECT 1', { limit: 2, timeoutMs: 100 });
    assert.equal(made.clientQueries[0], 'BEGIN READ ONLY');
    assert.equal(made.clientQueries[1], 'SET LOCAL statement_timeout = 500', 'timeout cut to the 500 ms minimum');
    assert.match(made.clientQueries[2], /LIMIT 3\b/);
    assert.equal(made.clientQueries.at(-1), 'ROLLBACK');
    assert.equal(result.truncated, true);
    assert.equal(result.rows.length, 2);
    assert.equal(result.rowLimit, 2);
    assert.equal(made.released(), 1);
});

test('the schema groups column names by table', async () => {
    const made = setup({ rows: [{ table_name: 'a', column_name: 'x' }, { table_name: 'a', column_name: 'y' }, { table_name: 'b', column_name: 'z' }] });
    assert.deepEqual(await made.store.getConsoleSchema(), { a: ['x', 'y'], b: ['z'] });
    assert.ok(Array.isArray(made.queries[0].params[0]), 'hidden tables are passed in');
});

test('the real store still offers all three', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/developer-console-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    assert.doesNotMatch(store, /dev-console\.js/);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1196);
});
