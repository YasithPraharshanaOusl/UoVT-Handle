import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStudentAccountStore } from '../lib/student-account-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['findUser', 'findUserByUniversityEmail', 'getStudentProfile', 'createUser', 'updateStudentProfile', 'updateRecoveryEmail', 'changeStudentPassword'];

function setup({ userRows = [], settings = [], total = 3, inserted = 1, redis = null } = {}) {
    const queries = [], clientQueries = [], notes = [], redisCalls = [];
    let released = 0, unlocked = [], schema = 0;
    const client = {
        async query(sql, params) {
            clientQueries.push(sql.trim().split(/\s+/).slice(0, 2).join(' '));
            if (/FROM portal_system_settings/.test(sql)) return { rows: settings };
            if (/COUNT\(\*\)/.test(sql)) return { rows: [{ total }] };
            if (/INSERT INTO portal_users/.test(sql)) return { rows: [], rowCount: inserted };
            if (/UPDATE portal_users/.test(sql)) return { rows: [], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (/FROM portal_users WHERE username/.test(sql)) return { rows: userRows };
            return { rows: userRows, rowCount: userRows.length };
        },
        async connect() { return client; }
    };
    const store = createStudentAccountStore({
        getPool: () => pool,
        ensurePlatformSchema: async () => { schema++; },
        releaseExpiredAutoLock: async name => { unlocked.push(name); },
        resolveOrganization: async () => ({ universityId: 1, universityName: 'U', departmentName: 'D', facultyName: 'F', departmentId: 2, requestId: null }),
        isRedisConfigured: () => redis !== null,
        redisCommand: async (...args) => { redisCalls.push(args); return redis; },
        legacyUserKey: name => 'user:' + name,
        createNotification: async n => { notes.push(n); },
        hashSessionToken: token => 'hash:' + token
    });
    return { store, queries, clientQueries, notes, redisCalls, released: () => released, unlocked, schema: () => schema };
}

test('the factory returns exactly the seven account functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('findUser releases an expired auto lock first, returns the row, and falls back to the old Redis record only when asked to', async () => {
    const found = setup({ userRows: [{ username: 'a' }] });
    assert.deepEqual(await found.store.findUser('a'), { username: 'a' });
    assert.deepEqual(found.unlocked, ['a']);
    assert.equal(found.redisCalls.length, 0);
    assert.equal(await setup().store.findUser('a'), null, 'no row and no Redis');
    const legacy = setup({ redis: JSON.stringify({ username: 'a', salt: 's', passwordHash: 'h' }) });
    assert.deepEqual(await legacy.store.findUser('a'), { username: 'a', salt: 's', passwordHash: 'h', legacy: true });
    assert.deepEqual(legacy.redisCalls[0], ['GET', 'user:a']);
    const bad = setup({ redis: JSON.stringify({ username: 'b', salt: 's', passwordHash: 'h' }) });
    await assert.rejects(() => bad.store.findUser('a'), /invalid format/);
});

test('lookups by university email and profile return the row or null', async () => {
    assert.deepEqual(await setup({ userRows: [{ username: 'a' }] }).store.findUserByUniversityEmail('x@y'), { username: 'a' });
    assert.equal(await setup().store.findUserByUniversityEmail('x@y'), null);
    assert.equal(await setup().store.getStudentProfile('a'), null);
});

test('createUser inserts inside one transaction and gives the connection back', async () => {
    const made = setup();
    assert.equal(await made.store.createUser({ username: 'a', salt: 's', passwordHash: 'h' }), true);
    assert.equal(made.clientQueries[0], 'BEGIN');
    assert.equal(made.clientQueries.at(-1), 'COMMIT');
    assert.equal(made.released(), 1);
    assert.equal(made.notes.length, 0, 'no limit, no notice');
});

test('createUser refuses at the account limit, rolls back and warns both roles', async () => {
    const made = setup({ settings: [{ setting_key: 'developer_user_limit', setting_value: '3' }], total: 3 });
    await assert.rejects(() => made.store.createUser({ username: 'a' }), error => error.code === 'PORTAL_USER_LIMIT_REACHED');
    assert.ok(made.clientQueries.includes('ROLLBACK'));
    assert.deepEqual(made.notes.map(n => n.audience), ['admin', 'developer']);
    assert.match(made.notes[0].message, /only the developer can raise it/);
    assert.equal(made.released(), 1);
});

test('an account moved from the old store is never refused, and near the limit both roles get a warning', async () => {
    const legacy = setup({ settings: [{ setting_key: 'admin_user_limit', setting_value: '3' }], total: 3 });
    assert.equal(await legacy.store.createUser({ username: 'a', legacy: true }), true);
    const near = setup({ settings: [{ setting_key: 'admin_user_limit', setting_value: '10' }], total: 8 });
    await near.store.createUser({ username: 'a' });
    assert.deepEqual(near.notes.map(n => n.kind), ['user-limit-near', 'user-limit-near']);
    const duplicate = setup({ inserted: 0 });
    assert.equal(await duplicate.store.createUser({ username: 'a' }), false);
    assert.ok(duplicate.clientQueries.includes('ROLLBACK'));
});

test('profile save and password change use their transaction and the hashed session token', async () => {
    const made = setup();
    assert.equal(await made.store.updateStudentProfile('a', { universityEmail: 'x@y' }), true);
    assert.ok(made.clientQueries.includes('COMMIT'));
    assert.ok(made.clientQueries.some(q => q === 'DELETE FROM'));
    assert.equal(made.released(), 1);
    const pw = setup({ userRows: [{ username: 'a' }] });
    assert.equal(await pw.store.changeStudentPassword('a', 's', 'h', 'tok'), true);
    assert.deepEqual(pw.queries[0].params, ['a', 's', 'h', 'hash:tok']);
});

test('the real store still offers all six', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/student-account-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1952);
});
