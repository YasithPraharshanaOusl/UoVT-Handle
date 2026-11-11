import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isRedisConfigured, redisCommand, parseLegacyDatabase, isValidResourceLink, legacyUserKey } from '../lib/legacy-redis.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const KEYS = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];

async function withEnv(values, run) {
    const saved = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
    for (const key of KEYS) { if (values[key] === undefined) delete process.env[key]; else process.env[key] = values[key]; }
    try { return await run(); } finally {
        for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    }
}

test('Redis counts as configured only when both the address and the token are set', async () => {
    await withEnv({}, () => assert.equal(isRedisConfigured(), false));
    await withEnv({ UPSTASH_REDIS_REST_URL: 'https://r.example' }, () => assert.equal(isRedisConfigured(), false));
    await withEnv({ UPSTASH_REDIS_REST_URL: 'https://r.example', UPSTASH_REDIS_REST_TOKEN: 't' }, () => assert.equal(isRedisConfigured(), true));
});

test('a command without settings is refused before any request is made', async () => {
    await withEnv({}, () => assert.rejects(() => redisCommand('GET', 'x'), /not configured/));
});

test('a command is sent as one POST with the token and the result is returned; errors are raised', async () => {
    const realFetch = globalThis.fetch;
    const seen = [];
    try {
        globalThis.fetch = async (url, options) => { seen.push({ url, options }); return { ok: true, json: async () => ({ result: 'value' }) }; };
        await withEnv({ UPSTASH_REDIS_REST_URL: 'https://r.example///', UPSTASH_REDIS_REST_TOKEN: 'tok' }, async () => {
            assert.equal(await redisCommand('GET', 'portal_database'), 'value');
        });
        assert.equal(seen[0].url, 'https://r.example');
        assert.equal(seen[0].options.method, 'POST');
        assert.equal(seen[0].options.headers.Authorization, 'Bearer tok');
        assert.equal(seen[0].options.body, JSON.stringify(['GET', 'portal_database']));

        globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
        await withEnv({ UPSTASH_REDIS_REST_URL: 'https://r.example', UPSTASH_REDIS_REST_TOKEN: 'tok' }, () => assert.rejects(() => redisCommand('GET', 'x'), /status 500/));

        globalThis.fetch = async () => ({ ok: true, json: async () => ({ error: 'WRONGTYPE' }) });
        await withEnv({ UPSTASH_REDIS_REST_URL: 'https://r.example', UPSTASH_REDIS_REST_TOKEN: 'tok' }, () => assert.rejects(() => redisCommand('GET', 'x'), /WRONGTYPE/));
    } finally { globalThis.fetch = realFetch; }
});

test('the old database text is parsed, also when it was stored twice; bad shapes are refused', () => {
    assert.deepEqual(Object.keys(parseLegacyDatabase(null)), ['lectureVideo', 'pastPaper', 'lecturePresenNote', 'shortNote', 'studentHandbook', 'otherDocuments']);
    assert.deepEqual(parseLegacyDatabase('{"a":{}}'), { a: {} });
    assert.deepEqual(parseLegacyDatabase(JSON.stringify(JSON.stringify({ a: 1 }))), { a: 1 });
    assert.deepEqual(parseLegacyDatabase({ a: 2 }), { a: 2 });
    assert.throws(() => parseLegacyDatabase('[1,2]'), /invalid format/);
    assert.throws(() => parseLegacyDatabase('"text"')); // parsed twice, so plain text is a JSON error
});

test('only https links of a known type with a label are imported', () => {
    assert.ok(isValidResourceLink({ type: 'yt', label: 'Video', url: 'https://youtu.be/x' }));
    assert.ok(!isValidResourceLink({ type: 'yt', label: 'Video', url: 'http://youtu.be/x' }));
    assert.ok(!isValidResourceLink({ type: 'ftp', label: 'x', url: 'https://x.example' }));
    assert.ok(!isValidResourceLink({ type: 'drive', url: 'https://x.example' }));
    assert.ok(!isValidResourceLink(null));
});

test('the old account key is the user name in base64url', () => {
    assert.equal(legacyUserKey('sam'), 'portal_user:' + Buffer.from('sam').toString('base64url'));
    assert.ok(!/[+/=]/.test(legacyUserKey('a?b>c~~')));
});

test('the store imports the Redis helpers, no longer defines them, and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/legacy-redis\.js'/);
    assert.doesNotMatch(store, /function (isRedisConfigured|parseLegacyDatabase|isValidResourceLink|legacyUserKey|redisCommand)\b/);
    assert.doesNotMatch(store, /const DEFAULT_DATABASE/);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 4039);
});
