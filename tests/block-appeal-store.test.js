// Tests for: a blocked student asking for a review (lib/block-appeal-store.js). No database: a recording pool answers the queries.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlockAppealStore, APPEAL_MIN_LENGTH, APPEAL_MAX_LENGTH } from '../lib/block-appeal-store.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function setup(...answers) {
    const queries = [];
    const notices = [];
    const unblocked = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return answers.shift() || { rowCount: 0, rows: [] }; } };
    const store = createBlockAppealStore({
        getPool: () => pool, ensurePlatformSchema: async () => {},
        unblockStudent: async name => { unblocked.push(name); return true; },
        createNotification: async notice => { notices.push(notice); return true; }
    });
    return { store, queries, notices, unblocked };
}

test('a request is only stored for a blocked student, once at a time, and the bell is told', async () => {
    const made = setup({ rowCount: 1, rows: [{ id: 7 }] });
    assert.deepEqual(await made.store.createAppeal('sam', '  Please   look at this again.  '), { ok: true });
    assert.match(made.queries[0].sql, /blocked_permanent = TRUE OR student\.blocked_until > NOW\(\)/);
    assert.match(made.queries[0].sql, /ON CONFLICT \(username\) WHERE status = 'pending' DO NOTHING/);
    assert.deepEqual(made.queries[0].params, ['sam', 'Please look at this again.']);
    assert.equal(made.notices[0].audience, 'admin');
    assert.equal(made.notices[0].dedupeKey, 'block-appeal:sam');
});

test('too short, too long, not blocked and already sent are told apart', async () => {
    assert.deepEqual(await setup().store.createAppeal('sam', 'x'.repeat(APPEAL_MIN_LENGTH - 1)), { ok: false, reason: 'short' });
    assert.deepEqual(await setup().store.createAppeal('sam', 'x'.repeat(APPEAL_MAX_LENGTH + 1)), { ok: false, reason: 'long' });
    assert.deepEqual(await setup({ rowCount: 0, rows: [] }, { rows: [{ pending: true }] }).store.createAppeal('sam', 'a fair request, thanks'), { ok: false, reason: 'pending' });
    assert.deepEqual(await setup({ rowCount: 0, rows: [] }, { rows: [{ pending: false }] }).store.createAppeal('sam', 'a fair request, thanks'), { ok: false, reason: 'not-blocked' });
});

test('approving closes the request and lifts the block; declining only closes it', async () => {
    const approved = setup({ rowCount: 1, rows: [{ id: 1 }] });
    assert.equal(await approved.store.decideAppeal('sam', 'approved', 'boss'), true);
    assert.deepEqual(approved.queries[0].params, ['sam', 'approved', 'boss']);
    assert.deepEqual(approved.unblocked, ['sam']);
    const declined = setup({ rowCount: 1, rows: [{ id: 1 }] });
    assert.equal(await declined.store.decideAppeal('sam', 'declined', 'boss'), true);
    assert.deepEqual(declined.unblocked, []);
    assert.equal(await setup({ rowCount: 0, rows: [] }).store.decideAppeal('sam', 'approved'), false, 'already answered');
    assert.equal(await setup().store.decideAppeal('sam', 'anything'), false, 'only two answers exist');
});

test('the open requests are read for a list of students and counted', async () => {
    const made = setup({ rows: [{ id: 3, username: 'a', message: 'm', created_at: 'd' }] }, { rows: [{ total: 4 }] });
    assert.deepEqual(await made.store.getPendingAppeals(['a', 'b']), { a: { id: 3, message: 'm', createdAt: 'd' } });
    assert.deepEqual(await setup().store.getPendingAppeals([]), {});
    assert.equal(await made.store.countPendingAppeals(), 4);
});

test('the login page links to the request page, the page checks the password, and removing a block closes an open request', () => {
    const account = fs.readFileSync(path.join(root, 'pages/account.jsx'), 'utf8');
    assert.match(account, /\/account\/appeal\?username=/);
    assert.match(account, /action === 'appeal'/);
    assert.match(account, /verifyPassword\(String\(req\.body\?\.password/);
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.match(server, /'\/account\/appeal': \['block-appeal'/);
    const blockStore = fs.readFileSync(path.join(root, 'lib/student-block-store.js'), 'utf8');
    assert.match(blockStore, /UPDATE portal_block_appeals SET status = 'approved'/);
    const users = fs.readFileSync(path.join(root, 'pages/team/admin/users.jsx'), 'utf8');
    for (const word of ["['appeals', 'Review requests']", 'appeal-approve', 'appeal-decline']) assert.ok(users.includes(word), word);
});
