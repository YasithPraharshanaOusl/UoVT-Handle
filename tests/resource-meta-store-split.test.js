import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createResourceMetaStore } from '../lib/resource-meta-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = ['rateResource', 'getResourceRating', 'recordResourceClick', 'getResourceAnalytics',
    'getResourceCategories', 'addResourceCategory', 'updateResourceCategory', 'setResourceCategoryActive', 'deleteResourceCategory'];

function setup(...results) {
    const queries = [];
    let schema = 0;
    let cleared = 0;
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    const store = createResourceMetaStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; }, clearMemo: () => { cleared++; } });
    return { store, queries, schema: () => schema, cleared: () => cleared };
}

test('the factory returns the nine functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('a rating is only saved for an active resource and returns the row or null', async () => {
    const made = setup({ rows: [{ resource_id: 1, helpful: true }] }, { rows: [] });
    assert.deepEqual(await made.store.rateResource(1, 'sam', true), { resource_id: 1, helpful: true });
    assert.match(made.queries[0].sql, /active = TRUE/);
    assert.deepEqual(made.queries[0].params, [1, 'sam', true]);
    assert.equal(await made.store.rateResource(9, 'sam', false), null);
});

test('the rating of a resource with no votes is zero, not undefined', async () => {
    const { store } = setup({ rows: [] });
    assert.deepEqual(await store.getResourceRating(1), { helpful: '0', not_helpful: '0', total: '0' });
});

test('a click is recorded only for an active resource', async () => {
    const made = setup({ rows: [{ resource_id: 2 }] }, { rows: [] });
    assert.deepEqual(await made.store.recordResourceClick(2), { resource_id: 2 });
    assert.deepEqual(made.queries[0].params, [2, null]);
    assert.match(made.queries[0].sql, /resource\.active = TRUE/);
    assert.equal(await made.store.recordResourceClick(3, 'sam'), null);
});

test('analytics keep the limit between 1 and 100 and the days between 1 and 365', async () => {
    const low = setup(); await low.store.getResourceAnalytics({ limit: -4, days: 0 });
    const high = setup(); await high.store.getResourceAnalytics({ limit: 5000, days: 9999 });
    const none = setup(); await none.store.getResourceAnalytics();
    assert.deepEqual(low.queries[0].params, [1, 30]); // -4 is cut up to 1; 0 days means the default 30
    assert.deepEqual(high.queries[0].params, [100, 365]);
    assert.deepEqual(none.queries[0].params, [10, 30]);
    assert.equal(none.schema(), 1);
});

test('categories: inactive ones are hidden unless asked for', async () => {
    const hidden = setup(); await hidden.store.getResourceCategories();
    const all = setup(); await all.store.getResourceCategories({ includeInactive: true });
    assert.match(hidden.queries[0].sql, /WHERE active = TRUE/);
    assert.doesNotMatch(all.queries[0].sql, /WHERE active = TRUE/);
});

test('a new category gets a clean slug and label, a short icon, and clears the cache', async () => {
    const made = setup({ rows: [{ slug: 'past-papers' }] });
    assert.deepEqual(await made.store.addResourceCategory('  Past   Papers ', '📄📄📄'), { slug: 'past-papers' });
    assert.deepEqual(made.queries[0].params, ['past-papers', 'Past Papers', '📄📄'.slice(0, 4)]);
    assert.equal(made.cleared(), 1);
});

test('a category name that is too short, too long or has no letters is refused before the database', async () => {
    const made = setup();
    assert.equal(await made.store.addResourceCategory('a'), null);
    assert.equal(await made.store.addResourceCategory('x'.repeat(81)), null);
    assert.equal(await made.store.addResourceCategory('!!!'), null);
    assert.equal(await made.store.updateResourceCategory('s', ' '), null);
    assert.equal(made.queries.length, 0);
    assert.equal(made.cleared(), 0);
});

test('only a built-in category cannot be switched off; the answer is true when one row changed', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 0 });
    assert.equal(await made.store.setResourceCategoryActive('notes', false), true);
    assert.match(made.queries[0].sql, /system_category = FALSE/);
    assert.equal(await made.store.setResourceCategoryActive('system', false), false);
    assert.equal(made.cleared(), 2);
});

test('the real store still offers all eight, the store no longer defines them, and it stays under its lowered limit', () => {
    const real = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof real[name], 'function', name);
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/resource-meta-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2996);
});

test('a category is deleted only when it is custom and no link uses it', async () => {
    const made = setup({ rowCount: 1, rows: [{ slug: 'x' }] }, { rowCount: 0, rows: [] });
    assert.equal(await made.store.deleteResourceCategory('x'), true);
    assert.match(made.queries[0].sql, /system_category = FALSE/);
    assert.match(made.queries[0].sql, /NOT EXISTS \(SELECT 1 FROM portal_resources/);
    assert.equal(await made.store.deleteResourceCategory('lectureNotes'), false);
    assert.equal(made.cleared(), 2);
});
