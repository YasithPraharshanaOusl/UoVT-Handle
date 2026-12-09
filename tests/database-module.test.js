// Tests for: the reusable database/ module as a whole: named connections, the PostgreSQL pass-through, the install file folders, and its independence
// from the rest of the app. UNIT tests: a fake `pg` pool class stands in for PostgreSQL and no connection is opened to any server.
// (Real MySQL / MariaDB / PostgreSQL servers are used by tests/real-database.test.js and tests/support-chat-database.test.js, with ULLMS_TEST_SERVERS.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase, installFiles, DatabaseNotConfiguredError, connectionNames } from '../database/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

class FakePool {
    static made = [];
    constructor(options) { this.options = options; this.calls = []; this.handlers = {}; this.ended = false; FakePool.made.push(this); }
    on(event, handler) { this.handlers[event] = handler; }
    async query(text, params) { this.calls.push([text, params]); return { rows: [{ ok: 1 }], rowCount: 1 }; }
    async connect() { return { query: async (text, params) => { this.calls.push([text, params]); return { rows: [], rowCount: 0 }; }, release() {} }; }
    async end() { this.ended = true; }
}
const quietLog = { warn() {}, log() {}, error() {} };

test('PostgreSQL: the pool is the pg pool itself, and a dropped idle connection is a warning, not a crash', async () => {
    FakePool.made = [];
    const warnings = [];
    const db = createDatabase({ env: { DB_ENGINE: 'postgres', DATABASE_URL: 'postgresql://u:secret@db.example.com:6543/app', DB_SSL: 'off' }, PoolClass: FakePool, log: { ...quietLog, warn: message => warnings.push(message) } });
    const pool = db.getPool();
    assert.ok(pool instanceof FakePool, 'no wrapper around the driver pool');
    assert.equal(db.getPool(), pool, 'one pool is reused');
    assert.equal(typeof pool.handlers.error, 'function');
    pool.handlers.error(Object.assign(new Error('terminated'), { code: '57P01' }));
    assert.match(warnings[0], /57P01/);
    const result = await db.query('SELECT $1', [1]);
    assert.deepEqual(pool.calls[0], ['SELECT $1', [1]], 'the SQL and the values reach the driver untouched');
    assert.equal(result.rowCount, 1);
    await db.close();
    assert.equal(pool.ended, true);
});

test('transaction(): COMMIT on success, ROLLBACK when the work throws, the connection always goes back', async () => {
    const log = [];
    class TxPool extends FakePool {
        async connect() { return { query: async text => { log.push(text); return { rows: [], rowCount: 0 }; }, release() { log.push('release'); } }; }
    }
    const db = createDatabase({ env: { DB_ENGINE: 'postgres', DATABASE_URL: 'postgresql://u:p@db.example.com/app', DB_SSL: 'off' }, PoolClass: TxPool, log: quietLog });
    await db.transaction(async client => { await client.query('UPDATE a SET x = 1'); });
    assert.deepEqual(log, ['BEGIN', 'UPDATE a SET x = 1', 'COMMIT', 'release']);
    log.length = 0;
    await assert.rejects(() => db.transaction(async client => { await client.query('UPDATE a SET x = 2'); throw new Error('boom'); }), /boom/);
    assert.deepEqual(log, ['BEGIN', 'UPDATE a SET x = 2', 'ROLLBACK', 'release']);
});

test('named connections: each has its own settings, its own pool and, if it likes, another engine', async () => {
    FakePool.made = [];
    const env = {
        DB_ENGINE: 'postgres', DATABASE_URL: 'postgresql://main:pw@db.example.com/app', DB_SSL: 'off',
        DB_CONNECTIONS: 'Reports, archive',
        DB_REPORTS_URL: 'postgresql://reports:pw2@reports.example.com/stats', DB_REPORTS_SSL: 'off'
    };
    const db = createDatabase({ env, PoolClass: FakePool, log: quietLog });
    assert.deepEqual(db.connectionNames(), ['main', 'reports', 'archive']);
    assert.deepEqual(connectionNames(env), ['main', 'reports', 'archive']);
    const main = db.getPool();
    const reports = db.connection('reports').getPool();
    assert.notEqual(main, reports);
    assert.equal(db.connection('REPORTS').getPool(), reports, 'the name is not case sensitive and the pool is kept');
    assert.match(main.options.connectionString, /main:pw@db\.example\.com/);
    assert.match(reports.options.connectionString, /reports\.example\.com\/stats/);
    await db.connection('reports').query('SELECT 1');
    assert.equal(reports.calls.length, 1);
    assert.equal(main.calls.length, 0, 'a query on one connection never reaches another');
    assert.equal(db.connection('reports').isConfigured(), true);
    assert.equal(db.connection('archive').isConfigured(), false, 'listed but without settings of its own: not configured, and no fallback to main');
    assert.throws(() => db.connection('archive').getPool(), error => error instanceof DatabaseNotConfiguredError && /DB_ARCHIVE_URL/.test(error.message));
    assert.throws(() => db.connection('nonsense'), error => error instanceof DatabaseNotConfiguredError && /DB_CONNECTIONS/.test(error.message));
    await db.close();
    assert.equal(main.ended && reports.ended, true, 'close() closes every connection');
});

test('named connections: the engine of a second connection does not depend on the main one', () => {
    const db = createDatabase({ env: { DB_ENGINE: 'mysql', DB_CONNECTIONS: 'stats', DB_STATS_URL: 'postgresql://u:p@stats.example.com/s' }, PoolClass: FakePool, log: quietLog });
    assert.equal(db.engine, 'mysql');
    assert.equal(db.connection('stats').engine, 'postgres');
});

test('describe(): shows where the connection goes and never a password', () => {
    const db = createDatabase({ env: { DB_ENGINE: 'postgres', DATABASE_URL: 'postgresql://user:very-secret-pw@db.example.com:5432/app', DB_SSL: 'off' }, PoolClass: FakePool, log: quietLog });
    const text = JSON.stringify(db.describe());
    assert.ok(!text.includes('very-secret-pw'));
    assert.match(text, /db\.example\.com/);
});

test('install files: one folder per engine, files run in name order, 001 creates the database and 002 the tables', () => {
    for (const engine of ['mysql', 'postgres']) {
        const files = installFiles(engine).map(url => url.pathname.split('/').pop());
        assert.deepEqual(files, [...files].sort(), `${engine}: sorted`);
        assert.match(files[0], /^001-create-database\.sql$/);
        assert.match(files[1], /^002-schema\.sql$/);
        for (const url of installFiles(engine)) assert.ok(statSync(url).size > 0, `${engine}/${url.pathname.split('/').pop()} is not empty`);
    }
    assert.ok(installFiles('mysql').some(url => /003-seed-data\.sql$/.test(url.pathname)), 'MySQL has the starter rows as a separate file');
    assert.deepEqual(installFiles('anything-else').map(String), installFiles('mysql').map(String), 'an unknown engine name gets the MySQL files (the default engine)');
});

test('the database/ folder is reusable: it imports only packages and its own files', () => {
    const files = [];
    (function walk(dir) {
        for (const name of readdirSync(dir)) {
            const full = join(dir, name);
            if (statSync(full).isDirectory()) walk(full);
            else if (name.endsWith('.js')) files.push(full);
        }
    })(join(root, 'database'));
    assert.ok(files.length >= 10);
    const inside = resolve(root, 'database');
    for (const file of files) {
        const text = readFileSync(file, 'utf8');
        for (const match of text.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
            const target = match[1] || match[2];
            if (!target.startsWith('.')) continue; // a package (pg, mysql2, node:fs ...)
            const resolved = resolve(dirname(file), target);
            assert.ok(resolved === inside || resolved.startsWith(inside + '/'), `${relative(root, file)} imports ${target}, which is outside database/`);
        }
    }
});

test('the database/ folder has no placeholder adapters: every engine file really opens a driver', () => {
    for (const [file, driver] of [['database/engines/mysql.js', 'mysql2'], ['database/engines/postgres.js', 'pg']]) {
        const text = readFileSync(join(root, file), 'utf8');
        assert.match(text, new RegExp(`from '${driver}(/promise)?'`), `${file} imports ${driver}`);
        assert.ok(!/not implemented|TODO|stub adapter/i.test(text), `${file} has no unfinished code`);
    }
});
