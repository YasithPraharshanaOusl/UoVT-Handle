import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createUserAdminStore } from '../lib/user-admin-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getAdminUsers', 'setUserAccountActive', 'selfDeactivateAccount', 'reactivateSelfDeactivated', 'recordStudentLogin', 'getStudentActivity', 'deleteUser', 'updateStudentIdentity', 'updateStudentDetails', 'moveStudentsToDepartment', 'setStudentsSemester', 'removeUserSoft', 'resetUserState'];

function setup({ rowCount = 1, rows = [] } = {}) {
    const queries = [], clientQueries = [];
    let released = 0, schema = 0;
    const client = {
        async query(sql, params) { clientQueries.push({ sql: sql.trim().split(/\s+/).slice(0, 3).join(' '), params }); return { rows, rowCount }; },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount }; },
        async connect() { return client; }
    };
    const store = createUserAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; } });
    return { store, queries, clientQueries, released: () => released, schema: () => schema };
}

test('the factory returns exactly the thirteen functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('the plain list falls back to scope "all" for an unknown scope and cuts the search to 100 characters', async () => {
    const made = setup({ rows: [{ username: 'a' }] });
    const users = await made.store.getAdminUsers({ scope: 'bogus', query: ' ' + 'q'.repeat(150) });
    assert.deepEqual(users, [{ username: 'a' }]);
    assert.ok(made.queries.at(-1).params.includes('q'.repeat(100)));
    assert.match(made.queries.at(-1).sql, /LIMIT 1000/);
});

test('disabling an account ends its student sessions; enabling does not', async () => {
    const off = setup();
    assert.equal(await off.store.setUserAccountActive('u', false), true);
    assert.deepEqual(off.clientQueries.map(q => q.sql), ['BEGIN', 'UPDATE portal_users SET', 'DELETE FROM portal_sessions', 'COMMIT']);
    assert.equal(off.released(), 1);
    const on = setup();
    await on.store.setUserAccountActive('u', true);
    assert.deepEqual(on.clientQueries.map(q => q.sql), ['BEGIN', 'UPDATE portal_users SET', 'COMMIT']);
    assert.equal(await setup({ rowCount: 0 }).store.setUserAccountActive('nobody', false), false);
});

test('a student pausing their account ends the sessions, and returning only works for a self-paused account', async () => {
    const made = setup();
    assert.equal(await made.store.selfDeactivateAccount('u'), true);
    assert.deepEqual(made.clientQueries.map(q => q.sql), ['BEGIN', 'UPDATE portal_users SET', 'DELETE FROM portal_sessions', 'COMMIT']);
    const back = setup();
    assert.equal(await back.store.reactivateSelfDeactivated('u'), true);
    assert.match(back.queries[0].sql, /self_deactivated_at IS NOT NULL/);
    assert.equal(await setup({ rowCount: 0 }).store.reactivateSelfDeactivated('u'), false);
});

test('sign-in history is recorded and read', async () => {
    const made = setup({ rows: [{ login_count: 3 }] });
    await made.store.recordStudentLogin('u');
    assert.match(made.queries[0].sql, /login_count = login_count \+ 1/);
    assert.deepEqual(await made.store.getStudentActivity('u'), { login_count: 3 });
    assert.equal(await setup().store.getStudentActivity('u'), null);
});

test('deleting a student removes sessions and reset tokens first, in one transaction', async () => {
    const made = setup();
    assert.equal(await made.store.deleteUser('u'), true);
    assert.deepEqual(made.clientQueries.map(q => q.sql), ['BEGIN', 'DELETE FROM portal_sessions', 'DELETE FROM portal_password_resets', 'DELETE FROM portal_users', 'COMMIT']);
    assert.equal(made.released(), 1);
});

test('the real store still offers all seven', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/user-admin-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1611);
});
