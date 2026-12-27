import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSupportSchema, SUPPORT_TABLES } from '../lib/support-schema.js';
import { createSupportStore, SUPPORT_TABLES as REEXPORTED } from '../lib/support-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const lineCount = text => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
const flat = sql => sql.trim().replace(/\s+/g, ' ');

// `done` lists the migration markers that already exist; `failOn` makes one statement throw.
function setup({ done = [], failOn = null, platformFails = false } = {}) {
    const poolQueries = [], clientQueries = [];
    let connects = 0, released = 0, platformCalls = 0;
    const markers = new Set(done);
    const client = {
        async query(sql, params) {
            clientQueries.push({ sql: flat(sql), params });
            if (failOn && failOn.test(sql)) throw new Error('boom');
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) {
            poolQueries.push({ sql: flat(sql), params });
            if (/SELECT EXISTS/.test(sql)) return { rows: [{ ready: markers.has(params[0]) }] };
            if (/INSERT INTO public\.portal_migrations/.test(sql)) markers.add(params[0]);
            return { rows: [], rowCount: 0 };
        },
        async connect() { connects++; return client; }
    };
    const schema = createSupportSchema({
        getPool: () => pool,
        ensurePlatformSchema: async () => { platformCalls++; if (platformFails) throw new Error('platform down'); }
    });
    return { schema, poolQueries, clientQueries, markers, connects: () => connects, released: () => released, platformCalls: () => platformCalls };
}

test('the factory returns exactly `ensure`, and the table list is still the same one (also exported by the store)', () => {
    assert.deepEqual(Object.keys(setup().schema), ['ensure']);
    assert.deepEqual(SUPPORT_TABLES, ['portal_staff']);
    assert.equal(REEXPORTED, SUPPORT_TABLES);
});

test('a prepared database: the platform check first, then cheap reads, no transaction, remembered', async () => {
    const made = setup({ done: ['support-schema-v1', 'support-schema-v2', 'support-schema-v3', 'support-schema-v4'] });
    await made.schema.ensure();
    await made.schema.ensure();
    assert.equal(made.platformCalls(), 1);
    assert.deepEqual(made.poolQueries.map(q => q.params[0]), ['support-schema-v1', 'support-schema-v2', 'support-schema-v3', 'support-schema-v4']);
    assert.equal(made.connects(), 0);
});

test('a new database: one transaction with lock, table, unique index, session types, security, marker; then the column change', async () => {
    const made = setup();
    await made.schema.ensure();
    const sql = made.clientQueries.map(q => q.sql);
    assert.equal(sql[0], 'BEGIN');
    assert.match(sql[1], /pg_advisory_xact_lock\(hashtext\('ullms-support-schema-v1'\)\)/);
    assert.match(sql[2], /^CREATE TABLE IF NOT EXISTS public\.portal_staff/);
    assert.match(sql[2], /role IN \('admin', 'developer', 'support', 'manager'\)/);
    assert.match(sql[3], /^CREATE UNIQUE INDEX IF NOT EXISTS portal_staff_username_unique ON public\.portal_staff \(LOWER\(username\)\)/);
    assert.match(sql[4], /DROP CONSTRAINT/);
    assert.match(sql[4], /session_type IN \('student', 'admin', 'developer', 'staff', 'manager', 'moderator', 'lecturer', 'translator'\)/);
    assert.equal(sql[5], 'ALTER TABLE IF EXISTS public.portal_staff ENABLE ROW LEVEL SECURITY');
    assert.match(sql[6], /INSERT INTO public\.portal_migrations/);
    assert.deepEqual(made.clientQueries[6].params, ['support-schema-v1']);
    assert.equal(sql[7], 'COMMIT');
    assert.equal(sql.length, 8);
    assert.equal(made.connects(), 1);
    assert.equal(made.released(), 1);
    // After the commit, the second step adds the approval column and its marker.
    const after = made.poolQueries.map(q => q.sql);
    assert.ok(after.some(s => /ALTER TABLE public\.portal_staff ADD COLUMN IF NOT EXISTS approval TEXT NOT NULL DEFAULT 'approved'/.test(s)));
    assert.ok(after.some(s => /ADD COLUMN IF NOT EXISTS blocked_until TIMESTAMPTZ/.test(s)));
    assert.ok(made.markers.has('support-schema-v1') === false, 'the first marker is written inside the transaction, not through the pool');
    assert.ok(made.markers.has('support-schema-v2'));
    assert.ok(made.markers.has('support-schema-v3'));
    assert.ok(made.markers.has('support-schema-v4'));
});

test('only the second and third steps are missing: no transaction, just the columns and their markers', async () => {
    const made = setup({ done: ['support-schema-v1'] });
    await made.schema.ensure();
    assert.equal(made.connects(), 0);
    assert.equal(made.poolQueries.length, 13);
    assert.match(made.poolQueries[2].sql, /ADD COLUMN IF NOT EXISTS approval/);
    assert.deepEqual(made.poolQueries[3].params, ['support-schema-v2']);
    assert.match(made.poolQueries[5].sql, /ADD COLUMN IF NOT EXISTS blocked_until/);
    assert.deepEqual(made.poolQueries[6].params, ['support-schema-v3']);
    assert.match(made.poolQueries[8].sql, /portal_staff_role_check/);
    assert.match(made.poolQueries[10].sql, /portal_sessions_session_type_check/);
    assert.deepEqual(made.poolQueries[12].params, ['support-schema-v4']);
});

test('a failed step rolls back, returns the connection, and the next call tries again', async () => {
    const made = setup({ failOn: /ENABLE ROW LEVEL SECURITY/ });
    await assert.rejects(made.schema.ensure(), /boom/);
    assert.equal(made.clientQueries.at(-1).sql, 'ROLLBACK');
    assert.ok(!made.clientQueries.some(q => q.sql === 'COMMIT'));
    assert.equal(made.released(), 1);
    await assert.rejects(made.schema.ensure(), /boom/);
    assert.equal(made.connects(), 2, 'the failure was not remembered');
});

test('a failing platform check is not remembered either, and calls made together share one run', async () => {
    const down = setup({ platformFails: true });
    await assert.rejects(down.schema.ensure(), /platform down/);
    await assert.rejects(down.schema.ensure(), /platform down/);
    assert.equal(down.platformCalls(), 2);
    const together = setup({ done: ['support-schema-v1', 'support-schema-v2', 'support-schema-v3', 'support-schema-v4'] });
    await Promise.all([together.schema.ensure(), together.schema.ensure(), together.schema.ensure()]);
    assert.equal(together.platformCalls(), 1);
});

test('the markers are the ones written in supabase/schema.sql', () => {
    const source = read('lib/support-schema.js');
    const sqlFile = read('supabase/schema.sql');
    const markers = [...new Set(source.match(/'support-schema-v\d+'/g))];
    assert.deepEqual(markers, ["'support-schema-v1'", "'support-schema-v2'", "'support-schema-v3'", "'support-schema-v4'"]);
    for (const marker of markers) assert.ok(sqlFile.includes(marker.slice(1, -1)), marker);
    assert.ok(sqlFile.includes("VALUES ('support-schema-v2')"));
    assert.ok(sqlFile.includes("VALUES ('support-schema-v3')"));
    assert.ok(sqlFile.includes("support-schema-v4"));
});

test('the real support store looks the platform check up when it runs (a later replacement is used)', async () => {
    let calls = 0;
    const store = { getPool: () => ({ async query() { return { rows: [{ ready: true }] }; } }), ensurePlatformSchema: async () => { throw new Error('too early'); } };
    const support = createSupportStore(store);
    store.ensurePlatformSchema = async () => { calls++; };
    await support.ensure();
    assert.equal(calls, 1);
    assert.equal(typeof support.getSettings, 'function');
});

test('the store file holds no schema text, is under the general limit, and left the baseline', () => {
    const store = read('lib/support-store.js');
    assert.match(store, /from '\.\/support-schema\.js'/);
    for (const text of ['SCHEMA_SQL', 'SUPPORT_SCHEMA_VERSION', 'SUPPORT_SCHEMA_V2', 'applyV2', 'schemaPromise', 'CREATE TABLE', 'ENABLE ROW LEVEL SECURITY']) {
        assert.ok(!store.includes(text), `${text} moved to lib/support-schema.js`);
    }
    assert.ok(lineCount(store) < 800);
    assert.ok(lineCount(read('lib/support-schema.js')) < 200);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    assert.ok(!('lib/support-store.js' in baseline), 'under 800 lines, so it left the baseline');
});
