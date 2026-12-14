// Tests for: deep health check (SUP-33, NFR-13) and the .env.example check (IMP-06).
// Run with:  npm test      (no database needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deepHealth, pingRedis } from '../lib/health.js';
import { REQUIRED_ENV, OPTIONAL_ENV } from '../lib/config.js';

const allOn = {
    SUPABASE_DB_CONNECTION_STRING: 'postgres://secret-user:secret-pass@host/db',
    MONGODB_CONNECTION_STRING: 'mongodb+srv://secret-user:secret-pass@cluster/x',
    UPSTASH_REDIS_REST_URL: 'https://redis.example', UPSTASH_REDIS_REST_TOKEN: 'secret-token'
};

test('deep health: all three answer, each with a time', async () => {
    const report = await deepHealth({
        env: allOn, pingPostgres: async () => {}, pingMongo: async () => {}, pingRedisFn: async () => {}
    });
    assert.equal(report.ok, true);
    for (const name of ['postgres', 'mongo', 'redis']) {
        assert.equal(report.services[name].status, 'ok', name);
        assert.equal(typeof report.services[name].ms, 'number');
    }
});

test('deep health: services that are not set up say "off" and are not called', async () => {
    let called = false;
    const report = await deepHealth({
        env: { SUPABASE_DB_CONNECTION_STRING: 'x' }, pingPostgres: async () => {},
        pingMongo: async () => { called = true; }, pingRedisFn: async () => { called = true; }
    });
    assert.equal(report.services.mongo.status, 'off');
    assert.equal(report.services.redis.status, 'off');
    assert.equal(called, false);
    assert.equal(report.ok, true, 'optional services being off is not a failure');
});

test('deep health: Postgres down makes ok false; Mongo down alone does not', async () => {
    const pgDown = await deepHealth({ env: allOn, pingPostgres: async () => { throw Object.assign(new Error('boom host=secret'), { code: 'ECONNREFUSED' }); },
        pingMongo: async () => {}, pingRedisFn: async () => {} });
    assert.equal(pgDown.ok, false);
    assert.deepEqual({ status: pgDown.services.postgres.status, code: pgDown.services.postgres.code }, { status: 'down', code: 'ECONNREFUSED' });
    const mongoDown = await deepHealth({ env: allOn, pingPostgres: async () => {}, pingMongo: async () => { throw new Error('x'); }, pingRedisFn: async () => {} });
    assert.equal(mongoDown.ok, true);
    assert.equal(mongoDown.services.mongo.status, 'down');
    assert.equal(mongoDown.services.mongo.code, 'ERROR');
});

test('deep health: a hung service is cut off at the time limit', async () => {
    const started = Date.now();
    const report = await deepHealth({ env: allOn, timeoutMs: 80, pingPostgres: () => new Promise(() => {}),
        pingMongo: async () => {}, pingRedisFn: async () => {} });
    assert.ok(Date.now() - started < 1000);
    assert.equal(report.services.postgres.code, 'TIMEOUT');
    assert.equal(report.ok, false);
});

test('deep health: the answer never contains a secret or raw error text', async () => {
    const report = await deepHealth({ env: allOn, pingPostgres: async () => { throw new Error('password=secret-pass'); },
        pingMongo: async () => { throw new Error('secret-user'); }, pingRedisFn: async () => { throw new Error('secret-token'); } });
    const text = JSON.stringify(report);
    for (const secret of ['secret-pass', 'secret-user', 'secret-token', 'postgres://', 'mongodb+srv']) assert.ok(!text.includes(secret), secret);
});

test('pingRedis sends PING with the token and accepts only PONG', async () => {
    let seen;
    const fake = body => async (url, init) => { seen = { url, init }; return { ok: true, json: async () => body }; };
    await pingRedis(allOn, fake({ result: 'PONG' }));
    assert.equal(seen.url, 'https://redis.example');
    assert.equal(seen.init.headers.Authorization, 'Bearer secret-token');
    assert.equal(seen.init.body, '["PING"]');
    await assert.rejects(pingRedis(allOn, fake({ result: 'nope' })), { code: 'BAD_REPLY' });
    await assert.rejects(pingRedis(allOn, async () => ({ ok: false, status: 401 })), { code: 'HTTP_401' });
});

test('server: plain /healthz stays free; deep needs the developer session first, and also lives under /team/develop', async () => {
    const server = (await readFile(new URL('../server.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'); // server.js may have Windows (CRLF) line endings; the pattern below matches \n
    assert.match(server, /app\.get\('\/healthz', \(req, res\) => \{\n\s+if \('deep' in req\.query\) return sendDeepHealth\(req, res\);\n\s+res\.setHeader\('Cache-Control', 'no-store'\);\n\s+return res\.json\(\{ ok: true \}\);/);
    const fn = server.slice(server.indexOf('async function sendDeepHealth'), server.indexOf("app.get('/healthz'"));
    assert.ok(fn.indexOf('developerAuth.require') > -1 && fn.indexOf('developerAuth.require') < fn.indexOf('deepHealth('),
        'the session check comes before any database work');
    assert.match(fn, /api: true/);
    assert.match(server, /app\.get\('\/team\/develop\/health', sendDeepHealth\)/);
    const auth = await readFile(new URL('../lib/developer-auth.js', import.meta.url), 'utf8');
    assert.match(auth, /Path=\/team\/develop;/, 'the cookie path is why the /team/develop/health route exists');
});

test('.env.example lists every setting that lib/config.js reads', async () => {
    const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
    const listed = new Set(example.split('\n').map(line => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1]).filter(Boolean));
    const missing = [...REQUIRED_ENV, ...OPTIONAL_ENV].map(([name]) => name).filter(name => !listed.has(name));
    assert.deepEqual(missing, [], 'add these names to .env.example (empty values)');
});

test('.env.example holds names only: no value after "=" except plain numbers', async () => {
    const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
    for (const line of example.split('\n')) {
        const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
        if (match) assert.match(match[2], /^\d*$/, `${match[1]} must be empty or a plain number`);
    }
});

test('one release log: the old report is gone and nothing points to it', async () => {
    const { existsSync } = await import('node:fs');
    assert.equal(existsSync(new URL('../ULLMS-UPDATE-REPORT.md', import.meta.url)), false);
    for (const name of ['ROADMAP_STATUS.md', 'README.md', 'ARCHITECTURE.md', 'docs/RUNBOOK.md']) {
        const text = await readFile(new URL('../' + name, import.meta.url), 'utf8');
        assert.doesNotMatch(text, /ULLMS-UPDATE-REPORT/, name);
    }
    const log = await readFile(new URL('../CHANGES.md', import.meta.url), 'utf8');
    assert.match(log, /Earlier updates/);
    assert.match(log, /Update 7/, 'the merged report text is there');
});
