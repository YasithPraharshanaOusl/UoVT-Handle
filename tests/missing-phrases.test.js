import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslatorStore } from '../lib/translator-store.js';
import { applyQueueAction, createMissingPhraseStore } from '../lib/missing-phrases.js';

test('an import sends one upsert without duplicate keys', async () => {
    const calls = [];
    const store = createMissingPhraseStore({ ensurePlatformSchema: async () => {}, getPool: () => ({ query: async (sql, values) => (calls.push(values), { rows: [] }) }) });
    assert.equal(await store.importMissingPhrases([{ text: 'A b', at: 'x', count: 1 }, { text: 'a  B', at: 'y', count: 1 }]), 1);
    assert.equal(calls.length, 1);
});

test('unknown actions and empty or bad selections are refused', async () => {
    const admin = { role: 'admin' };
    for (const body of [{ action: 'delete', key: 'a'.repeat(64) }, { action: 'add' }, { action: 'add', key: 'x' }, { action: 'ignore', key: 'a'.repeat(64) }]) {
        assert.equal((await applyQueueAction({}, admin, body)).code, 400);
    }
    assert.equal((await applyQueueAction({}, { role: 'translator' }, { action: 'import' })).code, 403);
});

// Needs a throw-away PostgreSQL database with the portal_translations table and the migration: TEST_DATABASE_URL=... npm test
test('database: classification, filtering, paging and concurrent registration', { skip: !process.env.TEST_DATABASE_URL }, async () => {
    assert.match(new URL(process.env.TEST_DATABASE_URL).pathname, /test/, 'refusing to empty a database whose name has no "test" in it');
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const store = createMissingPhraseStore({ getPool: () => pool, ensurePlatformSchema: async () => {} });
    await pool.query('TRUNCATE portal_translations, portal_missing_phrases CASCADE');
    await pool.query(`INSERT INTO portal_translations (source_text, sinhala_text) VALUES ('7 files', 'ගොනු'), ('{count} files', 'ගොනු {count}'), ('{count} links', 'සබැඳි'), ('Save', '   ')`);
    await pool.query(`UPDATE portal_translations SET sinhala_text = 'x {count}' WHERE source_text = '7 files'`);
    await store.importMissingPhrases(['7 files', '9 files', '3 links', 'Save', 'New one'].map(text => ({ text, at: 'a.jsx:1', count: 1 })));
    const list = await store.listMissingPhrases('si', { size: 50 });
    assert.deepEqual(Object.fromEntries(list.items.map(i => [i.source_text, i.status])),
        { '7 files': 'invalid', '9 files': 'template', '3 links': 'invalid', Save: 'untranslated', 'New one': 'new' });
    const shared = await pool.query("SELECT id FROM portal_translations WHERE source_text = '{count} files'");
    assert.equal(String(list.items.find(i => i.source_text === '9 files').phrase_id), String(shared.rows[0].id));
    const second = await store.listMissingPhrases('si', { size: 2, page: 2 });
    assert.deepEqual([second.items.length, second.pages, second.total], [2, 3, 5]);
    assert.equal((await store.listMissingPhrases('si', { q: '%' })).total, 0);
    const key = list.items.find(i => i.source_text === 'New one').key_hash;
    const added = await Promise.all(Array.from({ length: 8 }, () => store.addMissingPhrase(key, 't')));
    assert.equal(added.filter(a => a.created).length, 1);
    assert.equal(new Set(added.map(a => String(a.id))).size, 1);
    await pool.end();
});

test('database: assign, draft, return, approve, verify and per-language ignore', { skip: !process.env.TEST_DATABASE_URL }, async () => {
    assert.match(new URL(process.env.TEST_DATABASE_URL).pathname, /test/);
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const deps = { getPool: () => pool, ensurePlatformSchema: async () => {} };
    const events = [];
    const store = { ...createTranslatorStore(deps), ...createMissingPhraseStore(deps), recordSecurityEvent: async event => events.push(event) };
    const one = async (sql, values) => (await pool.query(sql, values)).rows[0];
    await pool.query('TRUNCATE portal_translations, portal_missing_phrases, portal_translators CASCADE');
    await pool.query("INSERT INTO portal_site_languages (code, name) VALUES ('si', 'Sinhala') ON CONFLICT DO NOTHING");
    await pool.query("UPDATE portal_site_languages SET enabled = TRUE WHERE code = 'si'");
    const { id } = await one("INSERT INTO portal_translators (username, display_name, password_salt, password_hash, status) VALUES ('t1', 'T One', 'a', 'b', 'active') RETURNING id");
    await pool.query("INSERT INTO portal_translator_languages (translator_id, language_code, assigned_by) VALUES ($1, 'si', 'r')", [id]);
    await store.importMissingPhrases([{ text: 'Open shelf', at: 'a.jsx:1', count: 1 }]);
    const item = async (language = 'si') => (await store.listMissingPhrases(language)).items[0];
    const run = (action, extra = {}, language = 'si') => item().then(i => applyQueueAction(store, { role: 'admin', username: 'r' }, { action, key: i.key_hash, ...extra }, [], language));

    const assigned = await run('assign', { translator: String(id) });
    assert.equal(assigned.code, 0, assigned.message);
    assert.equal((await item()).status, 'assigned');
    const work = await one('SELECT id, batch_id FROM portal_translation_work');
    const draft = () => store.saveTranslationDraft({ translatorId: id, batchId: work.batch_id, workId: work.id, translation: 'රාක්කය', actor: 't1' });
    await draft();
    assert.equal((await item()).status, 'draft');
    await store.submitTranslationBatch(id, work.batch_id, 't1');
    assert.equal((await item()).status, 'review');
    await store.reviewTranslationWork({ workId: work.id, decision: 'changes_requested', note: 'Check spelling', reviewer: 'r' });
    assert.equal((await item()).status, 'returned');
    await draft();
    await store.submitTranslationBatch(id, work.batch_id, 't1');
    await store.reviewTranslationWork({ workId: work.id, decision: 'approve', reviewer: 'r' });
    assert.equal((await item()).status, 'translated');
    await run('verify');
    assert.equal((await item()).status, 'verified');
    await run('ignore', { reason: 'not needed' });
    assert.deepEqual([(await item()).status, (await item('ta')).status], ['ignored', 'untranslated']);
    await run('reopen');
    assert.equal((await item()).status, 'translated'); // reopening clears the verification too
    assert.ok(events.length >= 4);
    await pool.end();
});
