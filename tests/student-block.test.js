import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStudentBlockStore } from '../lib/student-block-store.js';
import { readBlockLength, runBlockAction, runBulkStudentAction, BLOCK_CHOICES } from '../lib/student-admin-actions.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function setup(...results) {
    const queries = [];
    const client = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; }, release() {} };
    const pool = { query: client.query, async connect() { return client; } };
    return { store: createStudentBlockStore({ getPool: () => pool, ensurePlatformSchema: async () => {} }), queries };
}

test('the block length is a whole number of days from 1 to 3650, or permanent', () => {
    assert.deepEqual(readBlockLength({ blockFor: '7' }), { days: 7 });
    assert.deepEqual(readBlockLength({ blockFor: 'permanent' }), { days: null });
    assert.deepEqual(readBlockLength({ blockFor: 'custom', blockDays: '45' }), { days: 45 });
    for (const bad of [{}, { blockFor: '' }, { blockFor: '0' }, { blockFor: '3651' }, { blockFor: 'custom', blockDays: '' }, { blockFor: 'custom', blockDays: '-3' }, { blockFor: 'custom', blockDays: '1.5' }, { blockFor: '7 days' }]) {
        assert.equal(readBlockLength(bad), null, JSON.stringify(bad));
    }
    assert.ok(BLOCK_CHOICES.some(([value]) => value === 'permanent'));
});

test('blocking switches the account off, signs the student out and remembers the e-mail address', async () => {
    const { store, queries } = setup({}, { rowCount: 1, rows: [{ username: 'sam', university_email: ' Sam@Example.com ', blocked_until: '2027-01-01T00:00:00Z' }] });
    const result = await store.blockStudent('sam', { days: 30, reason: ' cheating ' });
    assert.deepEqual(result, { ok: true, until: '2027-01-01T00:00:00Z', permanent: false });
    const sqls = queries.map(q => q.sql);
    assert.match(sqls[0], /BEGIN/);
    assert.match(sqls[1], /account_active = FALSE/);
    assert.deepEqual(queries[1].params, ['sam', 30, 'cheating']);
    assert.ok(sqls.some(sql => /DELETE FROM portal_sessions/.test(sql)));
    const insert = queries.find(q => /INSERT INTO portal_blocked_emails/.test(q.sql));
    assert.equal(insert.params[0], 'sam@example.com');
    assert.ok(sqls.at(-1).includes('COMMIT'));
});

test('a permanent block has no end date; a missing student or a bad length changes nothing', async () => {
    const permanent = setup({}, { rowCount: 1, rows: [{ username: 'sam', university_email: null, blocked_until: null }] });
    assert.equal((await permanent.store.blockStudent('sam', { days: null })).permanent, true);
    assert.ok(!permanent.queries.some(q => /portal_blocked_emails/.test(q.sql)), 'no e-mail, nothing to remember');
    const missing = setup({}, { rowCount: 0, rows: [] });
    assert.deepEqual(await missing.store.blockStudent('nobody', { days: 3 }), { ok: false });
    assert.ok(missing.queries.some(q => /ROLLBACK/.test(q.sql)));
    for (const days of [0, 3651, 1.5, 'x']) {
        const bad = setup();
        assert.deepEqual(await bad.store.blockStudent('sam', { days }), { ok: false }, String(days));
        assert.equal(bad.queries.length, 0);
    }
});

test('an e-mail address is refused while its block lasts, compared in lower case', async () => {
    const yes = setup({ rowCount: 1, rows: [{}] });
    assert.equal(await yes.store.isEmailBlocked('  SAM@Example.com '), true);
    assert.deepEqual(yes.queries[0].params, ['sam@example.com']);
    assert.match(yes.queries[0].sql, /blocked_until IS NULL OR blocked_until > NOW\(\)/);
    assert.equal(await setup().store.isEmailBlocked('free@example.com'), false);
    assert.equal(await setup().store.isEmailBlocked(''), false);
    assert.equal(await setup().store.isEmailBlocked(null), false);
});

test('a block that has run out is lifted, and only a temporary one', async () => {
    const { store, queries } = setup({ rowCount: 1, rows: [{ university_email: 'a@b.c' }] });
    assert.equal(await store.releaseExpiredBlock('sam'), true);
    assert.match(queries[0].sql, /blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW\(\)/);
    assert.equal(await setup().store.releaseExpiredBlock('sam'), false);
});

test('lifting a block switches the account on and frees the e-mail address', async () => {
    const { store, queries } = setup({}, { rowCount: 1, rows: [{ university_email: 'Sam@Example.com' }] });
    assert.equal(await store.unblockStudent('sam'), true);
    assert.match(queries[1].sql, /account_active = TRUE/);
    assert.deepEqual(queries[2].params, ['sam', 'sam@example.com']);
    assert.equal(await setup({}, { rowCount: 0, rows: [] }).store.unblockStudent('x'), false);
});

function fakeActions(overrides = {}) {
    const calls = [];
    return { calls, recordSecurityEvent: async event => calls.push(['event', event.eventType]),
        blockStudent: async (name, options) => { calls.push(['block', name, options.days]); return { ok: true, permanent: options.days === null, until: '2027-03-05T00:00:00Z' }; },
        unblockStudent: async name => { calls.push(['unblock', name]); return true; }, ...overrides };
}

test('the side panel blocks for a time or for good and says which', async () => {
    const store = fakeActions();
    const timed = await runBlockAction(store, { action: 'block-account', username: 'sam', blockFor: '14' }, 'admin');
    assert.equal(timed.messageType, 'success');
    assert.match(timed.message, /blocked until 5 March 2027/);
    const forever = await runBlockAction(store, { action: 'block-account', username: 'sam', blockFor: 'permanent' }, 'admin');
    assert.match(forever.message, /blocked permanently/);
    assert.deepEqual(store.calls.filter(c => c[0] === 'block'), [['block', 'sam', 14], ['block', 'sam', null]]);
    assert.match((await runBlockAction(store, { action: 'unblock-account', username: 'sam' }, 'admin')).message, /unblocked/);
});

test('a bad length or a missing username blocks nobody', async () => {
    const store = fakeActions();
    assert.equal((await runBlockAction(store, { action: 'block-account', username: 'sam', blockFor: 'custom', blockDays: '99999' }, 'admin')).messageType, 'error');
    assert.equal((await runBlockAction(store, { action: 'block-account', blockFor: '7' }, 'admin')).messageType, 'error');
    assert.equal(store.calls.filter(c => c[0] === 'block').length, 0);
});

test('the page, the login and the sign-up use the block', () => {
    const account = read('pages/account.jsx');
    assert.match(account, /user\.blockedPermanent === true \|\| user\.blockedUntil/);
    assert.match(account, /PORTAL_EMAIL_BLOCKED/);
    assert.match(read('lib/student-account-store.js'), /await isEmailBlocked\?\.\(user\.universityEmail\)/);
    assert.match(read('lib/student-account-store.js'), /await releaseExpiredBlock\?\.\(username\)/);
    const users = read('pages/team/admin/users.jsx');
    for (const text of ['block-account', 'unblock-account', 'unblock-email', "['blocked', 'Blocked']"]) assert.ok(users.includes(text), text);
    assert.match(read('lib/platform-schema.js'), /portal_blocked_emails/);
    assert.match(read('supabase/schema.sql'), /CREATE TABLE IF NOT EXISTS public\.portal_blocked_emails/);
});

test('a named submit button is never disabled, so its value reaches the server', () => {
    assert.match(read('pages/js/loading.js'), /if \(!button\.name\) button\.disabled = true;/);
});
