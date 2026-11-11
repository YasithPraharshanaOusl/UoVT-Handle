import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLoginLockStore } from '../lib/login-lock-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['setDeviceBlocked', 'isDeviceBlocked', 'clearAllDeviceBlocks', 'releaseExpiredAutoLock', 'recordLoginFailure', 'clearLoginFailures', 'approveUserAccount'];
const PUBLIC = NAMES.filter(name => name !== 'releaseExpiredAutoLock');

function setup({ poolRow = null, rowCount = 0, before = [{ locked_device_hash: 'dev1' }], removed = 1 } = {}) {
    const queries = [], clientQueries = [], events = [];
    let released = 0, schema = 0;
    const client = {
        async query(sql, params) {
            clientQueries.push({ sql, params });
            if (/SELECT locked_device_hash/.test(sql)) return { rows: before, rowCount: before.length };
            if (/DELETE FROM portal_blocked_devices/.test(sql)) return { rows: [], rowCount: removed };
            return { rows: [], rowCount: 1 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (/WITH before AS/.test(sql)) return { rows: poolRow ? [poolRow] : [] };
            return { rows: [], rowCount };
        },
        async connect() { return client; }
    };
    const store = createLoginLockStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; }, recordSecurityEvent: async e => { events.push(e); } });
    return { store, queries, clientQueries, events, released: () => released, schema: () => schema };
}

test('the factory returns the seven functions; the timing constants stay private', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('blocking a device stores a reason cut to 300 characters, unblocking deletes it, clearing returns the count', async () => {
    const made = setup({ rowCount: 4 });
    await made.store.setDeviceBlocked('d', true, 'x'.repeat(400), 'admin', { auto: true, username: 'u' });
    assert.equal(made.queries[0].params[1].length, 300);
    assert.deepEqual(made.queries[0].params.slice(2), ['admin', true, 'u']);
    await made.store.setDeviceBlocked('d', true, '', 'admin');
    assert.equal(made.queries[1].params[1], 'Manual security block');
    await made.store.setDeviceBlocked('d', false);
    assert.match(made.queries[2].sql, /^DELETE FROM portal_blocked_devices/);
    assert.equal(await made.store.clearAllDeviceBlocks(), 4);
});

test('a device is blocked when a row is found, with the automatic block hours passed in (default 2)', async () => {
    const hit = setup({ rowCount: 1 });
    assert.equal(await hit.store.isDeviceBlocked('d'), true);
    assert.deepEqual(hit.queries[0].params, ['d', 2]);
    assert.equal(await setup().store.isDeviceBlocked('d'), false);
});

test('releasing an expired lock passes the user and the automatic lock minutes (default 15)', async () => {
    const made = setup();
    await made.store.releaseExpiredAutoLock('u');
    assert.deepEqual(made.queries[0].params, ['u', 15]);
});

test('a failed login releases an old lock first and reports the counts', async () => {
    const made = setup({ poolRow: { failed_count: 2, locked: false, newly_locked: false } });
    assert.deepEqual(await made.store.recordLoginFailure('u', 'd', 5), { found: true, failedCount: 2, locked: false, newlyLocked: false });
    assert.match(made.queries[0].sql, /UPDATE portal_users/, 'release first');
    assert.deepEqual(made.queries[1].params, ['u', 'd', 5]);
    assert.equal(made.queries.length, 2, 'no session removal when not newly locked');
    assert.deepEqual(await setup().store.recordLoginFailure('nobody', 'd', 5), { found: false, failedCount: 0, locked: false, newlyLocked: false });
});

test('a new lock ends the student sessions', async () => {
    const made = setup({ poolRow: { failed_count: 5, locked: true, newly_locked: true } });
    const result = await made.store.recordLoginFailure('u', 'd', 5);
    assert.equal(result.newlyLocked, true);
    assert.match(made.queries[2].sql, /DELETE FROM portal_sessions/);
    assert.deepEqual(made.queries[2].params, ['u']);
});

test('clearing failures only touches unlocked accounts with failures', async () => {
    const made = setup();
    await made.store.clearLoginFailures('u');
    assert.match(made.queries[0].sql, /failed_login_count > 0 AND NOT account_locked/);
});

test('approval re-activates the account, can unblock the locking device, and records an audit event', async () => {
    const made = setup();
    const result = await made.store.approveUserAccount('u', 'admin1', { unblockDevice: true });
    assert.deepEqual(result, { approved: true, deviceUnblocked: true });
    assert.equal(made.clientQueries[0].sql, 'BEGIN');
    assert.equal(made.clientQueries.at(-1).sql, 'COMMIT');
    assert.ok(made.clientQueries.some(q => q.params?.[0] === 'device:student:dev1'));
    assert.equal(made.events[0].eventType, 'account_approved');
    assert.equal(made.events[0].deviceHash, 'dev1');
    assert.equal(made.released(), 1);
    const plain = setup();
    assert.deepEqual(await plain.store.approveUserAccount('u'), { approved: true, deviceUnblocked: false });
    assert.equal(plain.events[0].deviceHash, null);
});

test('approving an unknown account rolls back and gives the connection back', async () => {
    const made = setup({ before: [] });
    assert.deepEqual(await made.store.approveUserAccount('nobody'), { approved: false, deviceUnblocked: false });
    assert.equal(made.clientQueries.at(-1).sql, 'ROLLBACK');
    assert.equal(made.released(), 1);
    assert.equal(made.events.length, 0);
});

test('the real store still offers the six public ones', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of PUBLIC) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/login-lock-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    assert.doesNotMatch(store, /AUTO_LOCK_MINUTES|AUTO_BLOCK_HOURS/);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1753);
});
