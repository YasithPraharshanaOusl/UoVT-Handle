import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSiteContentStore } from '../lib/site-content-store.js';
import { createSecurityEventStore } from '../lib/security-event-store.js';
import { createThrottleStore } from '../lib/throttle-store.js';
import { createPortalStore } from '../lib/portal-store.js';

// The throttle store clears old rows on about 2% of requests (an extra query); without this the one query a test expects sometimes
// gets the extra ones too and the test fails once in about fifty runs. This file runs in its own process, so the stub stays here.
Math.random = () => 0.5;

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const SITE = ['getSiteContentRow', 'saveSiteContentRow', 'insertSitePhrases', 'deleteSiteContentRow', 'getSiteContentMeta', 'getPublicResourceCounts'];
const EVENTS = ['recordSecurityEvent', 'getSecurityEvents'];
const THROTTLE = ['consumeRequestLimit', 'getAuthThrottle', 'recordAuthFailure', 'clearAuthThrottles'];

function pool(...results) {
    const queries = [];
    return { queries, async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
}
const deps = (p, extra = {}) => ({ getPool: () => p, ensurePlatformSchema: async () => {}, ...extra });

test('each factory returns exactly its functions', () => {
    const p = pool();
    assert.deepEqual(Object.keys(createSiteContentStore(deps(p))).sort(), [...SITE].sort());
    assert.deepEqual(Object.keys(createSecurityEventStore(deps(p, { createNotification: async () => true }))).sort(), [...EVENTS].sort());
    assert.deepEqual(Object.keys(createThrottleStore(deps(p))).sort(), [...THROTTLE].sort());
});

test('site content: a saved page gives a version stamp and its phrases are offered to the translator once each', async () => {
    const p = pool({ rows: [] }, { rows: [{ updated_at: '2026-11-10T00:00:00.000Z' }] });
    const store = createSiteContentStore(deps(p));
    const saved = await store.saveSiteContentRow('about', { title: 'About us', intro: 'About us' }, 'admin');
    assert.equal(saved.version, '2026-11-10T00:00:00.000Z');
    assert.ok(p.queries[0].sql.includes('portal_translations'));
    assert.deepEqual([...p.queries[0].params[0]].sort(), [...new Set(p.queries[0].params[0])].sort());
    assert.ok(p.queries[0].params[0].includes('About us'));
    assert.deepEqual(p.queries[1].params, ['about', JSON.stringify({ title: 'About us', intro: 'About us' }), 'admin']);
});

test('site content: rows, meta and counts are shaped for the pages; an empty phrase list sends nothing', async () => {
    const row = createSiteContentStore(deps(pool({ rows: [{ content: { a: 1 }, updated_at: '2026-01-01T00:00:00Z' }] })));
    assert.deepEqual(await row.getSiteContentRow('about'), { content: { a: 1 }, version: '2026-01-01T00:00:00.000Z' });
    assert.equal(await createSiteContentStore(deps(pool({ rows: [] }))).getSiteContentRow('x'), null);
    const meta = createSiteContentStore(deps(pool({ rows: [{ content_key: 'about', updated_by: 'admin', updated_at: 't' }] })));
    assert.deepEqual(await meta.getSiteContentMeta(), { about: { updatedBy: 'admin', updatedAt: 't' } });
    const counts = createSiteContentStore(deps(pool({ rows: [{ category: 'shortNote', total: 4 }] })));
    assert.deepEqual(await counts.getPublicResourceCounts(), { shortNote: 4 });
    const empty = pool();
    await createSiteContentStore(deps(empty)).insertSitePhrases(empty, ['', '  ', 5]);
    assert.equal(empty.queries.length, 0);
});

test('security events: a database failure never breaks the caller; the list limit stays 1 to 500; filters become parameters', async () => {
    const original = console.error; console.error = () => {};
    try {
        const failing = { async query() { throw Object.assign(new Error('down'), { code: 'X' }); } };
        await createSecurityEventStore(deps(failing, { createNotification: async () => true })).recordSecurityEvent({ eventType: 'login_failed' });
    } finally { console.error = original; }
    const p = pool();
    const store = createSecurityEventStore(deps(p, { createNotification: async () => true }));
    await store.getSecurityEvents(99999);
    assert.equal(p.queries[0].params.at(-1), 500);
    await store.getSecurityEvents(0, { eventType: 'login_failed', severity: 'high' });
    assert.deepEqual(p.queries[1].params.slice(0, 2), ['login_failed', 'high']);
    assert.match(p.queries[1].sql, /event_type = \$1 AND severity = \$2/);
    assert.ok(!p.queries[1].sql.includes('login_failed'), 'values are never put into the SQL text');
});

test('request limit: allowed until the maximum, with the seconds left', async () => {
    const store = createThrottleStore(deps(pool({ rows: [{ request_count: 3, retry_after: 40 }] })));
    assert.deepEqual(await store.consumeRequestLimit('login', 'h', 3, 60), { allowed: true, retryAfter: 40 });
    const over = createThrottleStore(deps(pool({ rows: [{ request_count: 4, retry_after: 12 }] })));
    assert.deepEqual(await over.consumeRequestLimit('login', 'h', 3, 60), { allowed: false, retryAfter: 12 });
});

test('sign-in throttle: threshold is at least 1, a block is read or null, clearing nothing asks nothing', async () => {
    const p = pool({ rows: [{ failure_count: 1, retry_after: 0 }] });
    const store = createThrottleStore(deps(p));
    await store.recordAuthFailure('admin', 'h', 0);
    assert.equal(p.queries[0].params[2], 1);
    assert.equal(await createThrottleStore(deps(pool({ rows: [] }))).getAuthThrottle('h'), null);
    const none = pool();
    await createThrottleStore(deps(none)).clearAuthThrottles([]);
    assert.equal(none.queries.length, 0);
});

test('the real store still offers the eleven public ones, and the schema step can still reach the phrase insert', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of [...SITE.filter(n => n !== 'insertSitePhrases'), ...EVENTS, ...THROTTLE]) assert.equal(typeof store[name], 'function', name);
    // The schema step moved to lib/platform-schema.js; the store hands the phrase insert in.
    assert.match(read('lib/platform-schema.js'), /insertSitePhrases\(client, SITE_PHRASES\)/);
    assert.match(read('lib/portal-store.js'), /createPlatformSchema\(\{ getPool, insertSitePhrases: \(\.\.\.args\) => insertSitePhrases\(\.\.\.args\) \}\)/);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    for (const file of ['site-content-store', 'security-event-store', 'throttle-store']) assert.match(store, new RegExp("from '\\./" + file + "\\.js'"));
    for (const name of [...SITE, ...EVENTS, ...THROTTLE]) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 3284);
});
