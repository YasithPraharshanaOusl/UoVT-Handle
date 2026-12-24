import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTranslationStore } from '../lib/translation-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = ['getTranslations', 'getTranslationStats', 'getTranslationMap', 'getSiteLanguages', 'saveSiteLanguage',
    'setSiteLanguageEnabled', 'saveTranslation', 'deleteTranslation', 'deleteTranslations', 'addBuiltInPhrases',
    'getTranslationSource', 'publishExistingTranslation'];

function setup(...results) {
    const queries = [];
    const memoCalls = [];
    let cleared = 0;
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    const store = createTranslationStore({
        getPool: () => pool,
        ensurePlatformSchema: async () => { },
        memo: async (key, seconds, load) => { memoCalls.push({ key, seconds }); return load(); },
        translationSeconds: 60,
        clearMemo: () => { cleared++; }
    });
    return { store, queries, memoCalls, cleared: () => cleared };
}

test('the factory returns the public functions and keeps the map loader private', () => {
    const { store } = setup();
    assert.deepEqual(Object.keys(store).sort(), [...NAMES].sort());
});

test('the translation map is kept in the short cache for 60 seconds, one key per language', async () => {
    const made = setup({ rows: [{ source_text: 'Home', translated_text: 'මුල' }] });
    assert.deepEqual(await made.store.getTranslationMap('si'), [{ source_text: 'Home', translated_text: 'මුල' }]);
    assert.deepEqual(made.memoCalls, [{ key: 'translations:si', seconds: 60 }]);
    assert.deepEqual(made.queries[0].params, ['si']);
    await made.store.getTranslationMap();
    assert.equal(made.memoCalls[1].key, 'translations:en');
});

test('translation counts: pending is never negative and the percentage is rounded; an empty table is zero', async () => {
    const some = setup({ rows: [{ total: 8, translated: 3 }] });
    assert.deepEqual(await some.store.getTranslationStats('si'), { total: 8, translated: 3, pending: 5, percentage: 38 });
    const empty = setup({ rows: [] });
    assert.deepEqual(await empty.store.getTranslationStats(), { total: 0, translated: 0, pending: 0, percentage: 0 });
});

test('the language list can leave out disabled languages and puts English first', async () => {
    const all = setup(); await all.store.getSiteLanguages();
    const on = setup(); await on.store.getSiteLanguages({ includeDisabled: false });
    assert.doesNotMatch(all.queries[0].sql, /WHERE enabled = TRUE/);
    assert.match(on.queries[0].sql, /WHERE enabled = TRUE/);
    assert.match(on.queries[0].sql, /CASE WHEN code = 'en' THEN 0/);
});

test('adding a language clears the cache only when a row was added', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 0 });
    assert.equal(await made.store.saveSiteLanguage({ code: 'ta', name: 'Tamil' }, 'admin'), true);
    assert.equal(made.cleared(), 1);
    assert.equal(await made.store.saveSiteLanguage({ code: 'ta', name: 'Tamil' }, 'admin'), false);
    assert.equal(made.cleared(), 1);
});

test('English can never be switched off (no query at all); others can, and the cache is cleared', async () => {
    const made = setup({ rowCount: 1 });
    assert.equal(await made.store.setSiteLanguageEnabled('en', false, 'admin'), false);
    assert.equal(made.queries.length, 0);
    assert.equal(await made.store.setSiteLanguageEnabled('si', false, 'admin'), true);
    assert.equal(made.cleared(), 1);
});

test('saving a phrase always sends English, flags Sinhala only when given, and clears the cache', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 1 });
    assert.equal(await made.store.saveTranslation({ sourceText: 'Home', translations: { si: 'මුල' } }, 'admin'), true);
    const [source, json, by, hasSinhala] = made.queries[0].params;
    assert.equal(source, 'Home');
    assert.deepEqual(JSON.parse(json), { en: 'Home', si: 'මුල' });
    assert.equal(by, 'admin');
    assert.equal(hasSinhala, true);
    await made.store.saveTranslation({ sourceText: 'Home', translations: { ta: 'x' } }, 'admin');
    assert.equal(made.queries[1].params[3], false);
    assert.equal(made.cleared(), 2);
});

test('deleting phrases: one by id; many are made unique, positive whole numbers, at most 100; nothing valid sends no query', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 2 });
    assert.equal(await made.store.deleteTranslation(5), true);
    const ids = [3, 3, -1, 0, 1.5, '7', 4, ...Array.from({ length: 150 }, (_, i) => 1000 + i)];
    assert.equal(await made.store.deleteTranslations(ids), 2);
    const sent = made.queries[1].params[0];
    assert.equal(sent.length, 100);
    assert.deepEqual(sent.slice(0, 2), [3, 4]);
    assert.ok(!sent.includes(-1) && !sent.includes(0) && !sent.includes(1.5) && !sent.includes('7'));
    const none = setup();
    assert.equal(await none.store.deleteTranslations(['x', null]), 0);
    assert.equal(await none.store.deleteTranslations('nope'), 0);
    assert.equal(none.queries.length, 0);
});

test('the real store exposes the translation API and stays under its lowered limit', () => {
    const real = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof real[name], 'function', name);
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/translation-store\.js'/);
    for (const name of [...NAMES, 'loadTranslationMap']) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2890);
});
