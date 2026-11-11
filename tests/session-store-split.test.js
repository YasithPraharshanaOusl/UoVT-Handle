import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSessionStore } from '../lib/session-store.js';
import { createSessionCache } from '../lib/session-cache.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const hash = token => createHash('sha256').update(token).digest('hex');

const NAMES = ['createSession', 'getSession', 'getSessionCached', 'deleteSessionsFor', 'deleteSession', 'getStudentSessions',
    'getPanelSessions', 'deletePanelSessionHash', 'deleteOtherPanelSessions', 'deleteStudentSession', 'deleteStudentSessionHash'];

function setup(...results) {
    const queries = [];
    let schema = 0;
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    const sessionCache = createSessionCache();
    const store = createSessionStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; }, hashSessionToken: hash, sessionCache });
    return { store, queries, sessionCache, schema: () => schema };
}

test('the factory returns the eleven functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('a new session stores only the hash of the token and cuts the browser text', async () => {
    const made = setup();
    const original = Math.random; Math.random = () => 0.9; // skip the 5 % clean-up
    try { await made.store.createSession('secret-token', 'sam', 'student', 3600, { userAgent: 'U'.repeat(900), ipHash: 'h'.repeat(300) }); } finally { Math.random = original; }
    const insert = made.queries.at(-1);
    assert.match(insert.sql, /INSERT INTO portal_sessions/);
    assert.equal(insert.params[0], hash('secret-token'));
    assert.ok(!JSON.stringify(insert.params).includes('secret-token'));
    assert.equal(insert.params[4].length, 500);
    assert.equal(insert.params[5].length, 128);
    assert.equal(made.schema(), 1);
});

test('one time in twenty a new session also removes expired ones', async () => {
    const made = setup();
    const original = Math.random; Math.random = () => 0.01;
    try { await made.store.createSession('t', 'sam', 'student', 60); } finally { Math.random = original; }
    assert.match(made.queries[0].sql, /DELETE FROM portal_sessions WHERE expires_at < NOW\(\)/);
});

test('a student session only counts while the account is active, approved and not locked', async () => {
    const made = setup({ rows: [{ username: 'sam' }] }, { rows: [] });
    assert.equal(await made.store.getSession('tok', 'student'), 'sam');
    assert.match(made.queries[0].sql, /account_active = TRUE AND student\.account_approved = TRUE/);
    assert.match(made.queries[0].sql, /account_locked = FALSE/);
    assert.match(made.queries[0].sql, /expires_at > NOW\(\)/);
    assert.deepEqual(made.queries[0].params, [hash('tok'), 'student']);
    assert.equal(await made.store.getSession('nope', 'student'), null);
});

test('the cached lookup asks once, remembers a found user, never a miss, and sign-out forgets it', async () => {
    const made = setup({ rows: [{ username: 'sam' }] }, { rows: [] }, { rows: [] });
    assert.equal(await made.store.getSessionCached('tok', 'student'), 'sam');
    assert.equal(await made.store.getSessionCached('tok', 'student'), 'sam');
    assert.equal(made.queries.length, 1, 'second call came from memory');
    await made.store.deleteSession('tok', 'student');
    assert.equal(made.sessionCache.get('tok', 'student'), undefined);
    assert.equal(await made.store.getSessionCached('tok', 'student'), null);
    assert.equal(await made.store.getSessionCached('tok', 'student'), null);
    assert.equal(made.queries.length, 4, 'a miss is asked again each time');
});

test('removing sessions clears the memory: all of a person, one student session, one by hash', async () => {
    const made = setup({ rows: [], rowCount: 1 }, { rows: [], rowCount: 1 }, { rows: [], rowCount: 0 });
    for (const call of [
        () => made.store.deleteSessionsFor('sam', 'student'),
        () => made.store.deleteStudentSession('sam', 'tok'),
        () => made.store.deleteStudentSessionHash('sam', hash('tok'))
    ]) {
        made.sessionCache.set('tok', 'student', 'sam');
        await call();
        assert.equal(made.sessionCache.get('tok', 'student'), undefined);
    }
    assert.equal(made.queries.length, 3);
});

test('student delete helpers say whether a row went; panel helpers refuse other session types', async () => {
    const made = setup({ rows: [], rowCount: 1 }, { rows: [], rowCount: 0 });
    assert.equal(await made.store.deleteStudentSession('sam', 'tok'), true);
    assert.equal(await made.store.deleteStudentSessionHash('sam', hash('x')), false);
    const none = setup();
    assert.deepEqual(await none.store.getPanelSessions('student', 'sam'), []);
    assert.equal(await none.store.deletePanelSessionHash('student', 'sam', 'a'.repeat(64)), false);
    assert.equal(await none.store.deletePanelSessionHash('admin', 'sam', 'not-a-hash'), false);
    assert.equal(await none.store.deleteOtherPanelSessions('student', 'sam', 'tok'), 0);
    assert.equal(none.queries.length, 0, 'nothing was asked');
});

test('the other-devices helpers keep the current token and use the hash', async () => {
    const made = setup({ rows: [], rowCount: 2 }, { rows: [{ token_hash: 'h' }] });
    assert.equal(await made.store.deleteOtherPanelSessions('admin', 'root', 'cur'), 2);
    assert.match(made.queries[0].sql, /token_hash <> \$3/);
    assert.deepEqual(made.queries[0].params, ['root', 'admin', hash('cur')]);
    assert.deepEqual(await made.store.getStudentSessions('sam', 'cur'), [{ token_hash: 'h' }]);
    assert.deepEqual(made.queries[1].params, ['sam', hash('cur')]);
});

test('the real store still offers them and clears the same memory', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
    assert.equal(typeof store.clearSessionCache, 'function');
    store.clearSessionCache();
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/session-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    assert.match(store, /clearSessionCache: \(\) => sessionCache\.clear\(\)/);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2544);
});
