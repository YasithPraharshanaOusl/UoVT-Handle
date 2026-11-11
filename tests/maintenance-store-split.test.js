import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMaintenanceStore } from '../lib/maintenance-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['purgeExpiredData', 'getStorageReport', 'clearRepresentativeMessages', 'pingDatabase'];

function setup(handler) {
    const queries = [];
    let schema = 0, cleared = 0;
    const pool = { async query(sql, params) { queries.push({ sql, params }); return handler ? handler(sql, params, queries.length) : { rows: [], rowCount: 0 }; } };
    const store = createMaintenanceStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; }, clearMemo: () => { cleared++; } });
    return { store, queries, schema: () => schema, cleared: () => cleared };
}

test('the factory returns four functions; the batch helper stays private', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('a clean-up with every limit off still removes useless tokens and counters, in batches, and clears the cache', async () => {
    const made = setup();
    const deleted = await made.store.purgeExpiredData({});
    assert.deepEqual(Object.keys(deleted).sort(), ['expiredDeveloperChallenges', 'expiredEmailVerifications', 'expiredPasswordResets', 'expiredSessions', 'requestCounters', 'sign-inThrottles']);
    assert.ok(made.queries.every(q => /WITH doomed AS \(SELECT ctid FROM \w+ WHERE .+ LIMIT 5000\)/s.test(q.sql)));
    assert.equal(made.cleared(), 1);
    assert.equal(made.schema(), 1);
});

test('a limit in days adds that job with the days as a parameter', async () => {
    const made = setup();
    const deleted = await made.store.purgeExpiredData({ workspaceChatDays: 30, securityEventDays: 90 });
    assert.equal(deleted.teamChat, 0);
    assert.equal(deleted.securityEvents, 0);
    const chat = made.queries.find(q => /portal_workspace_messages/.test(q.sql));
    assert.deepEqual(chat.params, [30]);
    assert.match(chat.sql, /created_at < NOW\(\) - \(\$1 \* INTERVAL '1 day'\)/);
});

test('a full batch asks again up to 20 times, a short batch stops', async () => {
    const full = setup(() => ({ rows: [], rowCount: 5000 }));
    const deleted = await full.store.purgeExpiredData({});
    assert.equal(deleted.expiredSessions, 5000 * 20);
    const short = setup((sql, params, n) => ({ rows: [], rowCount: n === 1 ? 5000 : 3 }));
    assert.equal((await short.store.purgeExpiredData({})).expiredSessions, 5003);
});

test('a table that does not exist yet is skipped, any other error stops the clean-up', async () => {
    const missing = setup(sql => { if (/portal_password_resets/.test(sql)) { const e = new Error('x'); e.code = '42P01'; throw e; } return { rows: [], rowCount: 0 }; });
    const deleted = await missing.store.purgeExpiredData({});
    assert.ok(!('expiredPasswordResets' in deleted));
    assert.ok('expiredSessions' in deleted);
    const broken = setup(() => { const e = new Error('boom'); e.code = '57014'; throw e; });
    await assert.rejects(() => broken.store.purgeExpiredData({}), /boom/);
});

test('the storage report reads sizes, rounds to numbers and uses 500 MB unless DB_STORAGE_LIMIT_MB says otherwise', async () => {
    const answer = sql => /pg_database_size/.test(sql) ? { rows: [{ bytes: '1048576' }] } : { rows: [{ name: 'portal_users', rows: '12', bytes: '8192' }] };
    const old = process.env.DB_STORAGE_LIMIT_MB;
    try {
        delete process.env.DB_STORAGE_LIMIT_MB;
        const a = await setup(answer).store.getStorageReport();
        assert.deepEqual(a, { usedBytes: 1048576, limitBytes: 500 * 1024 * 1024, tables: [{ name: 'portal_users', rows: 12, bytes: 8192 }] });
        process.env.DB_STORAGE_LIMIT_MB = '100';
        assert.equal((await setup(answer).store.getStorageReport()).limitBytes, 100 * 1024 * 1024);
        process.env.DB_STORAGE_LIMIT_MB = 'rubbish';
        assert.equal((await setup(answer).store.getStorageReport()).limitBytes, 500 * 1024 * 1024);
    } finally { if (old === undefined) delete process.env.DB_STORAGE_LIMIT_MB; else process.env.DB_STORAGE_LIMIT_MB = old; }
});

test('representative chat: one person or everybody, and the count comes back; the ping is one tiny query', async () => {
    const one = setup(() => ({ rows: [], rowCount: 4 }));
    assert.equal(await one.store.clearRepresentativeMessages('rep1'), 4);
    assert.match(one.queries[0].sql, /WHERE username = \$1/);
    assert.deepEqual(one.queries[0].params, ['rep1']);
    const all = setup(() => ({ rows: [], rowCount: 9 }));
    assert.equal(await all.store.clearRepresentativeMessages(), 9);
    assert.doesNotMatch(all.queries[0].sql, /WHERE/);
    const ping = setup();
    await ping.store.pingDatabase();
    assert.equal(ping.queries[0].sql, 'SELECT 1');
    assert.equal(ping.schema(), 0, 'the ping does not run the schema check');
});

test('the real store still offers all four', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/maintenance-store\.js'/);
    for (const name of [...NAMES, 'deleteInBatches']) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2426);
});
