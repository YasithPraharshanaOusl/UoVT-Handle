import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDeveloperOverviewStore } from '../lib/developer-overview-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getDatabaseMetrics', 'getSecurityOverview', 'getTrapHall', 'getSystemOverview', 'getDeveloperUsers'];

function setup() {
    const queries = [];
    let schema = 0;
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (/current_database\(\) AS database_name/.test(sql)) return { rows: [{ database_name: 'ullms', account_count: 7 }] };
            if (/FROM pg_class c\s+JOIN pg_namespace/.test(sql) && /ORDER BY total_bytes/.test(sql)) return { rows: [{ table_name: 'portal_users', total_bytes: 9 }] };
            if (/FROM portal_auth_throttles\s+WHERE failure_count/.test(sql)) return { rows: [{ identity_hash: 'a' }] };
            if (/FROM portal_blocked_devices ORDER BY/.test(sql)) return { rows: [{ device_hash: 'b' }] };
            if (/WHERE account_locked = TRUE/.test(sql)) return { rows: [{ username: 'c' }] };
            if (/GROUP BY subject/.test(sql)) return { rows: [{ source: '1.2.3.4', hits: 3 }] };
            if (/split_part/.test(sql)) return { rows: [{ path: '/wp-admin', hits: 2 }] };
            if (/AS hits_24h/.test(sql)) return { rows: [{ hits_24h: 1, hits_period: 3, sources: 1, blocked: 0 }] };
            if (/AS total_users,/.test(sql)) return { rows: [{ total_users: 12 }] };
            if (/FROM portal_users AS student/.test(sql)) return { rows: [{ username: 'x' }, { username: 'y' }] };
            return { rows: [], rowCount: 0 };
        }
    };
    const store = createDeveloperOverviewStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; } });
    return { store, queries, schema: () => schema };
}

test('the factory returns exactly the five overview functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('database metrics join the summary row with the biggest tables (two reads, schema checked once)', async () => {
    const made = setup();
    const metrics = await made.store.getDatabaseMetrics();
    assert.equal(metrics.database_name, 'ullms');
    assert.equal(metrics.account_count, 7);
    assert.deepEqual(metrics.tables, [{ table_name: 'portal_users', total_bytes: 9 }]);
    assert.equal(made.queries.length, 2);
    assert.equal(made.schema(), 1);
    assert.match(made.queries[1].sql, /LIMIT 15/);
});

test('the security overview gives throttles, blocked devices and locked accounts under their own names', async () => {
    const made = setup();
    const overview = await made.store.getSecurityOverview();
    assert.deepEqual(overview, {
        throttles: [{ identity_hash: 'a' }],
        blockedDevices: [{ device_hash: 'b' }],
        lockedAccounts: [{ username: 'c' }]
    });
    assert.equal(made.queries.length, 3);
});

test('the hacker hall keeps the period between 1 and 90 days and defaults to 30', async () => {
    for (const [given, used] of [[undefined, 30], [0, 30], ['abc', 30], [-5, 1], [7, 7], [7.9, 7], [500, 90]]) {
        const made = setup();
        const hall = await made.store.getTrapHall(given);
        assert.equal(hall.days, used, String(given));
        assert.deepEqual(made.queries.map(q => q.params), [[used], [used], [used]]);
    }
    const hall = await setup().store.getTrapHall();
    assert.equal(hall.sources[0].hits, 3);
    assert.equal(hall.paths[0].path, '/wp-admin');
    assert.deepEqual(hall.totals, { hits_24h: 1, hits_period: 3, sources: 1, blocked: 0 });
});

test('the system overview is one query returning its single row', async () => {
    const made = setup();
    assert.deepEqual(await made.store.getSystemOverview(), { total_users: 12 });
    assert.equal(made.queries.length, 1);
});

test('the developer account list trims and cuts the search to 100 characters and passes the status', async () => {
    const made = setup();
    const rows = await made.store.getDeveloperUsers({ query: '  ' + 'a'.repeat(150) + '  ', status: 'locked' });
    assert.equal(rows.length, 2);
    assert.equal(made.queries[0].params[0], 'a'.repeat(100));
    assert.equal(made.queries[0].params[1], 'locked');
    assert.match(made.queries[0].sql, /LIMIT 500/);
    const defaults = setup();
    await defaults.store.getDeveloperUsers();
    assert.deepEqual(defaults.queries[0].params, ['', 'all']);
});

test('every function checks the schema before reading', async () => {
    for (const name of NAMES) {
        const made = setup();
        await made.store[name]();
        assert.ok(made.schema() >= 1, name);
    }
});

test('the real store still offers all five', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/developer-overview-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2181);
});
