import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createDeveloperLoginStore } from '../lib/developer-login-store.js';
import { createAccountTokenStore } from '../lib/account-token-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const hash = token => createHash('sha256').update(token).digest('hex');

const LOGIN = ['createDeveloperLoginChallenge', 'verifyDeveloperLoginChallenge', 'failDeveloperLoginChallenge', 'isDeveloperLoginChallengeOpen', 'consumeDeveloperLoginChallenge', 'deleteDeveloperLoginChallenge'];
const TOKENS = ['createPasswordReset', 'createEmailVerification', 'deleteEmailVerification', 'getEmailVerificationUsername', 'verifyEmail', 'deletePasswordReset', 'getPasswordResetUsername', 'updatePasswordFromReset'];

function setup(...results) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    const deps = { getPool: () => pool, ensurePlatformSchema: async () => {}, hashSessionToken: hash };
    return { queries, login: createDeveloperLoginStore(deps), tokens: createAccountTokenStore(deps) };
}

test('each factory returns exactly its functions', () => {
    const { login, tokens } = setup();
    assert.deepEqual(Object.keys(login).sort(), [...LOGIN].sort());
    assert.deepEqual(Object.keys(tokens).sort(), [...TOKENS].sort());
});

test('creating a sign-in challenge first removes expired ones, then stores only hashes', async () => {
    const { login, queries } = setup();
    await login.createDeveloperLoginChallenge('c-hash', 'code-hash', 300);
    assert.match(queries[0].sql, /DELETE FROM portal_developer_login_challenges WHERE expires_at <= NOW\(\)/);
    assert.deepEqual(queries[1].params, ['c-hash', 'code-hash', 300]);
});

test('a right code is used up once; a wrong code counts an attempt and is refused', async () => {
    const right = setup({ rowCount: 1 });
    assert.equal(await right.login.verifyDeveloperLoginChallenge('c', 'k'), true);
    assert.equal(right.queries.length, 1);
    const wrong = setup({ rowCount: 0 });
    assert.equal(await wrong.login.verifyDeveloperLoginChallenge('c', 'k'), false);
    assert.equal(wrong.queries.length, 2);
    assert.match(wrong.queries[1].sql, /attempts = attempts \+ 1/);
    assert.match(wrong.queries[0].sql, /attempts < 5/);
});

test('open, consume and delete answer from the row count', async () => {
    assert.equal(await setup({ rowCount: 1 }).login.isDeveloperLoginChallengeOpen('c'), true);
    assert.equal(await setup({ rowCount: 0 }).login.isDeveloperLoginChallengeOpen('c'), false);
    assert.equal(await setup({ rowCount: 1 }).login.consumeDeveloperLoginChallenge('c'), true);
    assert.equal(await setup({ rowCount: 0 }).login.consumeDeveloperLoginChallenge('c'), false);
});

test('tokens are stored only as their hash, and a token that is not found gives null', async () => {
    const found = setup({ rows: [{ username: 'sam' }] });
    assert.equal(await found.tokens.getPasswordResetUsername('secret-token'), 'sam');
    assert.deepEqual(found.queries[0].params, [hash('secret-token')]);
    assert.ok(!JSON.stringify(found.queries).includes('secret-token'));
    assert.equal(await setup({ rows: [] }).tokens.getEmailVerificationUsername('t'), null);
    assert.equal(await setup({ rows: [{ username: 'sam' }] }).tokens.verifyEmail('t'), 'sam');
    assert.equal(await setup({ rows: [] }).tokens.verifyEmail('t'), null);
});

test('a new verification mail inside one minute of the last is refused; a fresh one is accepted', async () => {
    const fresh = setup({ rowCount: 1 });
    assert.equal(await fresh.tokens.createEmailVerification('t', 'sam', 3600), true);
    assert.match(fresh.queries[0].sql, /created_at < NOW\(\) - INTERVAL '1 minute'/);
    assert.deepEqual(fresh.queries[0].params, [hash('t'), 'sam', 3600]);
    assert.equal(await setup({ rowCount: 0 }).tokens.createEmailVerification('t', 'sam', 3600), false);
});

test('a password reset sets the new password, ends student sessions and works once', async () => {
    const ok = setup({ rowCount: 1 });
    assert.equal(await ok.tokens.updatePasswordFromReset('t', 'salt', 'pw-hash'), true);
    assert.deepEqual(ok.queries[0].params, [hash('t'), 'salt', 'pw-hash']);
    assert.match(ok.queries[0].sql, /DELETE FROM portal_sessions/);
    assert.match(ok.queries[0].sql, /session_type = 'student'/);
    assert.equal(await setup({ rowCount: 0 }).tokens.updatePasswordFromReset('t', 's', 'h'), false);
});

test('the real store still offers all fourteen', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of [...LOGIN, ...TOKENS]) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/developer-login-store\.js'/);
    assert.match(store, /from '\.\/account-token-store\.js'/);
    for (const name of [...LOGIN, ...TOKENS]) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 3457);
});
