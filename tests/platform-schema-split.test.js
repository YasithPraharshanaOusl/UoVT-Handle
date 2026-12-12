import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlatformSchema } from '../lib/platform-schema.js';
import { createPortalStore } from '../lib/portal-store.js';
import { SITE_PHRASES } from '../lib/site-phrases.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const lineCount = text => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

// A fake pool whose client records every statement. `ready` says whether the version row already exists.
function setup({ ready = false, failOn = null } = {}) {
    const statements = [];
    let connects = 0, released = 0;
    const client = {
        async query(sql, params) {
            const text = sql.trim().replace(/\s+/g, ' ');
            statements.push({ sql: text, params });
            if (/to_regclass\('public\.portal_migrations'\)/.test(text)) return { rows: [{ ready }] };
            if (failOn && failOn.test(text)) throw new Error('boom');
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = { async connect() { connects++; return client; } };
    const phraseCalls = [];
    const schema = createPlatformSchema({
        getPool: () => pool,
        insertSitePhrases: async (database, phrases) => { phraseCalls.push({ database, phrases }); }
    });
    return { schema, statements, phraseCalls, connects: () => connects, released: () => released, client };
}

const names = statements => statements.map(s => s.sql);

test('the factory returns exactly one function', () => {
    assert.deepEqual(Object.keys(setup().schema), ['ensurePlatformSchema']);
});

test('a database that is already prepared costs one query, no transaction, and the answer is remembered', async () => {
    const made = setup({ ready: true });
    await made.schema.ensurePlatformSchema();
    await made.schema.ensurePlatformSchema();
    assert.equal(made.statements.length, 1);
    assert.match(made.statements[0].sql, /SELECT to_regclass/);
    assert.equal(made.connects(), 1, 'second call does not connect again');
    assert.equal(made.released(), 1, 'connection returned exactly once');
    assert.equal(made.phraseCalls.length, 0);
});

test('a new database is prepared in one transaction: lock, tables, phrases, indexes, security, version row, commit', async () => {
    const made = setup();
    await made.schema.ensurePlatformSchema();
    const sql = names(made.statements);
    assert.match(sql[0], /SELECT to_regclass/);
    assert.equal(sql[1], 'BEGIN');
    assert.match(sql[2], /pg_advisory_xact_lock\(hashtext\('ullms-platform-settings-v1'\)\)/);
    assert.equal(sql.at(-1), 'COMMIT');
    assert.equal(sql.filter(s => s === 'BEGIN').length, 1);
    assert.ok(!sql.includes('ROLLBACK'));
    assert.equal(made.released(), 1);
    // The phrase list is handed to the store's insert, on the transaction's own connection.
    assert.equal(made.phraseCalls.length, 1);
    assert.equal(made.phraseCalls[0].database, made.client);
    assert.equal(made.phraseCalls[0].phrases, SITE_PHRASES);
    // Hardening comes after the phrases and the session columns, and the version row is the last write before COMMIT.
    const phraseAt = sql.findIndex(s => /ADD COLUMN IF NOT EXISTS user_agent TEXT/.test(s));
    const indexAt = sql.findIndex(s => /CREATE INDEX IF NOT EXISTS portal_sessions_username_type/.test(s));
    assert.ok(phraseAt > 0 && indexAt > phraseAt, 'session columns first, then the indexes');
    assert.match(sql.at(-2), /INSERT INTO public\.portal_migrations/);
    assert.deepEqual(made.statements.at(-2).params, [made.statements[0].params[0]], 'the version row equals the one looked up');
});

test('every protected table gets Row Level Security, all 29 indexes and both range checks are created', async () => {
    const made = setup();
    await made.schema.ensurePlatformSchema();
    const sql = names(made.statements);
    const listed = [...read('lib/platform-schema.js').match(/const PROTECTED_TABLES = \[([\s\S]*?)\];/)[1].matchAll(/'(portal_[a-z_]+)'/g)].map(m => m[1]);
    assert.ok(listed.length >= 30, 'the table list is intact');
    assert.equal(new Set(listed).size, listed.length, 'no table twice');
    const secured = sql.filter(s => /ENABLE ROW LEVEL SECURITY/.test(s)).map(s => s.match(/public\.(\w+)/)[1]);
    assert.deepEqual(secured, listed);
    assert.equal(sql.filter(s => /^CREATE INDEX IF NOT EXISTS/.test(s)).length, 29, 'the 22 index statements of before, plus 4 for the degree course columns and the resource scopes, plus 1 for the recycle bin, plus 1 for the link report status plus 1 for the clicks of one student (S-10)');
    assert.ok(sql.some(s => /portal_users_semester_range/.test(s) && /portal_users_gender_values/.test(s)));
    assert.ok(sql.some(s => /CREATE TABLE IF NOT EXISTS public\.portal_migrations/.test(s)));
});

test('a failed step rolls back, returns the connection, and the next call tries again', async () => {
    const made = setup({ failOn: /CREATE INDEX IF NOT EXISTS portal_users_created_at/ });
    await assert.rejects(made.schema.ensurePlatformSchema(), /boom/);
    const sql = names(made.statements);
    assert.equal(sql.at(-1), 'ROLLBACK');
    assert.ok(!sql.includes('COMMIT'));
    assert.equal(made.released(), 1);
    await assert.rejects(made.schema.ensurePlatformSchema(), /boom/);
    assert.equal(made.connects(), 2, 'a failure is not remembered');
    assert.equal(made.released(), 2);
});

test('calls made together share one preparation', async () => {
    const made = setup({ ready: true });
    await Promise.all([made.schema.ensurePlatformSchema(), made.schema.ensurePlatformSchema(), made.schema.ensurePlatformSchema()]);
    assert.equal(made.connects(), 1);
});

test('the version number matches the one in supabase/schema.sql', async () => {
    const made = setup({ ready: true });
    await made.schema.ensurePlatformSchema();
    const version = made.statements[0].params[0];
    assert.match(version, /^platform-schema-v\d+$/);
    assert.ok(read('supabase/schema.sql').includes(`VALUES ('${version}')`), 'bump both together');
});

test('the real store: schema step is reachable, reaches the phrase insert, and nothing is left behind in the store file', async () => {
    const saved = process.env.SUPABASE_DB_CONNECTION_STRING;
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgres://stub';
    const seen = [];
    class FakePool {
        async connect() {
            return {
                async query(sql, params) {
                    seen.push({ sql: sql.trim().replace(/\s+/g, ' '), params });
                    return { rows: [{ ready: false }], rowCount: 0 };
                },
                release() {}
            };
        }
    }
    try {
        const store = createPortalStore({ PoolClass: FakePool });
        assert.equal(typeof store.ensurePlatformSchema, 'function');
        await store.ensurePlatformSchema();
    } finally {
        if (saved === undefined) delete process.env.SUPABASE_DB_CONNECTION_STRING; else process.env.SUPABASE_DB_CONNECTION_STRING = saved;
    }
    const insert = seen.find(s => /INSERT INTO public\.portal_translations/.test(s.sql));
    assert.ok(insert, 'the real site content piece inserted the phrases');
    assert.equal(insert.params[0].length, new Set(SITE_PHRASES.filter(p => typeof p === 'string' && p.trim())).size);
    assert.equal(seen.at(-1).sql, 'COMMIT');
});

test('the store file no longer holds the schema, and stays well under the general file limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/platform-schema\.js'/);
    for (const text of ['PLATFORM_SCHEMA_VERSION', 'PROTECTED_TABLES', 'applyHardening', 'ENABLE ROW LEVEL SECURITY', 'CREATE TABLE', 'platformSchemaPromise']) {
        assert.ok(!store.includes(text), `${text} moved to lib/platform-schema.js`);
    }
    assert.doesNotMatch(store, /SITE_PHRASES/);
    // The old Redis import was not part of this move and is still in the store.
    assert.match(store, /async function importLegacyRedisDatabase\(/);
    assert.ok(lineCount(store) < 600);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    assert.ok(!('lib/portal-store.js' in baseline), 'under 800 lines, so it left the baseline');
    assert.ok(lineCount(read('lib/platform-schema.js')) < 800, 'new file is under the general limit');
});
