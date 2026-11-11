import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInboxStore } from '../lib/inbox-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = ['createNotification', 'getNotifications', 'countUnreadNotifications', 'markNotificationsRead', 'listWorkspaceMessages',
    'countUnreadWorkspaceMessages', 'markWorkspaceMessagesRead', 'addWorkspaceMessage', 'clearWorkspaceMessages'];

function setup(...results) {
    const queries = [];
    let schema = 0;
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    return { store: createInboxStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; } }), queries, schema: () => schema };
}

test('the factory returns the nine functions', () => {
    const { store } = setup();
    assert.deepEqual(Object.keys(store).sort(), [...NAMES].sort());
});

test('a notification is cut to the column limits and reports whether it was new', async () => {
    const made = setup({ rowCount: 1, rows: [{ id: 1 }] });
    assert.equal(await made.store.createNotification({ audience: 'admin', kind: 'k', title: 'T'.repeat(300), message: 'M'.repeat(1500), dedupeKey: 'd' }), true);
    assert.equal(made.queries[0].params[3].length, 200);
    assert.equal(made.queries[0].params[4].length, 1000);
    assert.equal(made.schema(), 1);
    const duplicate = setup({ rowCount: 0, rows: [] });
    assert.equal(await duplicate.store.createNotification({ audience: 'admin', kind: 'k', title: 't', message: 'm', dedupeKey: 'd' }), false);
});

test('the list limit stays between 1 and 200', async () => {
    const low = setup(); await low.store.getNotifications('admin', { limit: -5 });
    const high = setup(); await high.store.getNotifications('admin', { limit: 9999 });
    const none = setup(); await none.store.getNotifications('admin');
    assert.equal(low.queries[0].params[2], 1);
    assert.equal(high.queries[0].params[2], 200);
    assert.equal(none.queries[0].params[2], 50);
});

test('the unread count is read from the first row', async () => {
    const { store } = setup({ rows: [{ total: 4 }] });
    assert.equal(await store.countUnreadNotifications('developer'), 4);
});

test('a workspace message needs a valid role, a name and 1 to 2,000 characters, and is checked before the database', async () => {
    const { store, queries } = setup({ rows: [{ id: 9, body: 'hi' }] });
    await assert.rejects(() => store.addWorkspaceMessage({ senderRole: 'student', senderName: 'Sam', body: 'hi' }), TypeError);
    await assert.rejects(() => store.addWorkspaceMessage({ senderRole: 'admin', senderName: ' ', body: 'hi' }), TypeError);
    await assert.rejects(() => store.addWorkspaceMessage({ senderRole: 'admin', senderName: 'Sam', body: '   ' }), TypeError);
    await assert.rejects(() => store.addWorkspaceMessage({ senderRole: 'admin', senderName: 'Sam', body: 'x'.repeat(2001) }), TypeError);
    assert.equal(queries.length, 0);
    const saved = await store.addWorkspaceMessage({ senderRole: 'developer', senderName: '  Sam  ', body: '  hi  ' });
    assert.equal(saved.id, 9);
    assert.deepEqual(queries[0].params, ['developer', 'Sam', 'hi']);
});

test('clearing the workspace chat returns how many rows went', async () => {
    const { store } = setup({ rowCount: 3 });
    assert.equal(await store.clearWorkspaceMessages(), 3);
});

test('the real store still offers all nine, and its other code that raises notifications still reaches them', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
    for (const name of ['recordSecurityEvent', 'updateAdminUserLimit', 'updateDeveloperUserLimit']) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/inbox-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 3575);
});
