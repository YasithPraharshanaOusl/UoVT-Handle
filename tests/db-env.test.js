// Neutral database setting names (docs/DATABASE-INDEPENDENCE-REPORT.md, option B): DATABASE_URL, DB_CA_CERT(_FILE), DB_PLAN, DB_LIMIT_MB.
// The older SUPABASE_* names keep working. No database needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseUrl, databaseCaCert, databaseCaCertFile, databasePlanName, databaseLimitMb, hasDatabaseUrl, isDbSettingSet, hostNeedsOwnCa, isSessionPoolerPort, databaseConnection, isDatabaseConfigured, connectionHost, isLocalHost, databaseSsl, databaseIdentity, databaseEngine } from '../lib/db-env.js';
import { checkConfig, featureStatus, envReport, REQUIRED_ENV, OPTIONAL_ENV } from '../lib/config.js';
import { createPortalStore } from '../lib/portal-store.js';
import { getDatabasePlan } from '../lib/developer-ui.js';
import { deepHealth } from '../lib/health.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');

test('the neutral name wins; every older name still works; blanks are ignored', () => {
    assert.equal(databaseUrl({ DATABASE_URL: 'a', SUPABASE_DB_CONNECTION_STRING: 'b', SUPABASE_DB_URL: 'c' }), 'a');
    assert.equal(databaseUrl({ SUPABASE_DB_CONNECTION_STRING: 'b', SUPABASE_DB_URL: 'c' }), 'b');
    assert.equal(databaseUrl({ SUPABASE_DB_URL: 'c' }), 'c');
    assert.equal(databaseUrl({ DATABASE_URL: '  ', SUPABASE_DB_URL: 'c' }), 'c');
    assert.equal(databaseUrl({}), '');
    assert.equal(databaseCaCert({ DB_CA_CERT: 'n', SUPABASE_DB_CA_CERT: 'o' }), 'n');
    assert.equal(databaseCaCert({ SUPABASE_DB_CA_CERT: 'o' }), 'o');
    assert.equal(databaseCaCertFile({ SUPABASE_DB_CA_CERT_FILE: '/x' }), '/x');
    assert.equal(databasePlanName({ SUPABASE_PLAN: 'pro' }), 'pro');
    assert.equal(databasePlanName({ DB_PLAN: 'team', SUPABASE_PLAN: 'pro' }), 'team');
    assert.equal(databaseLimitMb({ SUPABASE_DB_LIMIT_MB: '900' }), '900');
    assert.equal(hasDatabaseUrl({ SUPABASE_DB_URL: 'x' }), true);
    assert.equal(hasDatabaseUrl({}), false);
});

test('the settings list counts an older name as the neutral setting being set (names only, never values)', () => {
    assert.equal(isDbSettingSet('DATABASE_URL', { SUPABASE_DB_CONNECTION_STRING: 'x' }), true);
    assert.equal(isDbSettingSet('SUPABASE_DB_CONNECTION_STRING', { DATABASE_URL: 'x' }), true);
    assert.equal(isDbSettingSet('DB_CA_CERT', {}), false);
    assert.equal(isDbSettingSet('ADMIN_USERNAME', { ADMIN_USERNAME: 'a' }), true);
    const report = envReport({ SUPABASE_DB_CONNECTION_STRING: 'postgres://zz-hidden-value-123' });
    assert.equal(report.find(item => item.name === 'DATABASE_URL').set, true);
    assert.ok(!JSON.stringify(report).includes('zz-hidden-value-123'));
    assert.equal(REQUIRED_ENV[0][0], 'DATABASE_URL');
    assert.ok(OPTIONAL_ENV.some(([name]) => name === 'DB_PLAN'));
    assert.equal(featureStatus({ SUPABASE_DB_URL: 'x' }).database, true);
    assert.equal(featureStatus({ DATABASE_URL: 'x' }).database, true);
});

test('config warnings use the neutral names and still work for the older ones', () => {
    assert.match(checkConfig({}).join('\n'), /DATABASE_URL/);
    const pooler = 'postgresql://u:p@aws-0-x.pooler.supabase.com:5432/postgres';
    assert.match(checkConfig({ VERCEL: '1', DATABASE_URL: pooler }).join('\n'), /6543/);
    assert.match(checkConfig({ VERCEL: '1', SUPABASE_DB_CONNECTION_STRING: pooler }).join('\n'), /6543/);
    assert.equal(isSessionPoolerPort(pooler), true);
    assert.equal(isSessionPoolerPort('postgres://u:p@db.example.com:5432/x'), false);
    assert.equal(hostNeedsOwnCa('postgres://u:p@db.abc.supabase.co:5432/postgres'), true);
    assert.equal(hostNeedsOwnCa('postgres://u:p@db.example.com:5432/x'), false);
    // another PostgreSQL host needs no CA warning
    assert.deepEqual(checkConfig({ DATABASE_URL: 'postgres://u:p@db.example.com:5432/x', MONGODB_CONNECTION_STRING: 'mongodb://x', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-123' }), []);
});

test('the plan and the size limit read DB_PLAN / DB_LIMIT_MB first, then SUPABASE_PLAN / SUPABASE_DB_LIMIT_MB', () => {
    const saved = ['DB_PLAN', 'SUPABASE_PLAN', 'DB_LIMIT_MB', 'SUPABASE_DB_LIMIT_MB'].map(name => [name, process.env[name]]);
    const reset = () => { for (const [name] of saved) delete process.env[name]; };
    try {
        reset();
        assert.deepEqual({ key: getDatabasePlan().key, configured: getDatabasePlan().configured }, { key: 'free', configured: false });
        process.env.SUPABASE_PLAN = 'pro';
        assert.deepEqual({ key: getDatabasePlan().key, configured: getDatabasePlan().configured }, { key: 'pro', configured: true });
        process.env.DB_PLAN = 'custom'; process.env.DB_LIMIT_MB = '1234';
        const plan = getDatabasePlan();
        assert.equal(plan.key, 'custom');
        assert.equal(plan.limitMb, 1234);
        assert.match(plan.note, /DB_LIMIT_MB/);
        reset(); process.env.SUPABASE_PLAN = 'custom'; process.env.SUPABASE_DB_LIMIT_MB = '777';
        assert.equal(getDatabasePlan().limitMb, 777);
    } finally {
        reset();
        for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
    }
});

test('the pool connects with DATABASE_URL (or an older name) and a missing setting says so in plain words', async () => {
    const saved = ['DATABASE_URL', 'SUPABASE_DB_CONNECTION_STRING', 'SUPABASE_DB_URL'].map(name => [name, process.env[name]]);
    const reset = () => { for (const [name] of saved) delete process.env[name]; };
    const seen = [];
    class FakePool { constructor(options) { seen.push(options); } async connect() { return { query: async () => ({ rows: [], fields: [] }), release() {} }; } }
    const savedEnvironment = ['NODE_ENV', 'DB_ENGINE', 'DB_HOST', 'DB_NAME'].map(name => [name, process.env[name]]);
    try {
        reset();
        // nothing is assumed in production (outside development a missing setting is an error, not a guess)
        process.env.NODE_ENV = 'production'; delete process.env.DB_ENGINE; delete process.env.DB_HOST; delete process.env.DB_NAME;
        const store = createPortalStore({ PoolClass: FakePool });
        await assert.rejects(() => store.runReadOnlyQuery('SELECT 1'), error => {
            assert.equal(error.code, 'PORTAL_DATABASE_NOT_CONFIGURED');
            assert.match(error.message, /DATABASE_URL/);
            assert.doesNotMatch(error.message, /Supabase/);
            return true;
        });
        process.env.SUPABASE_DB_URL = 'postgres://old-name/db';
        await store.runReadOnlyQuery('SELECT 1');
        assert.equal(seen.at(-1).connectionString, 'postgres://old-name/db');
    } finally {
        reset();
        for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
        for (const [name, value] of savedEnvironment) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
    }
    // a second store, so a fresh pool is built, picks DATABASE_URL first
    process.env.DATABASE_URL = 'postgres://neutral/db'; process.env.SUPABASE_DB_CONNECTION_STRING = 'postgres://old/db';
    try {
        await createPortalStore({ PoolClass: FakePool }).runReadOnlyQuery('SELECT 1');
        assert.equal(seen.at(-1).connectionString, 'postgres://neutral/db');
    } finally { reset(); for (const [name, value] of saved) if (value !== undefined) process.env[name] = value; }
});

test('deep health sees a database set with any of the names', async () => {
    for (const env of [{ DATABASE_URL: 'x' }, { SUPABASE_DB_CONNECTION_STRING: 'x' }, { SUPABASE_DB_URL: 'x' }]) {
        const report = await deepHealth({ env, pingPostgres: async () => {}, pingMongo: async () => {}, pingRedisFn: async () => {} });
        assert.equal(report.services.postgres.status, 'ok', Object.keys(env)[0]);
    }
});

test('only lib/db-env.js reads the older SUPABASE_DB_* / SUPABASE_PLAN names from the environment', () => {
    const skip = new Set(['node_modules', '.git', 'tests', 'docs']);
    const hits = [];
    const walk = dir => {
        for (const name of readdirSync(path.join(root, dir))) {
            if (skip.has(name)) continue;
            const relative = path.join(dir, name);
            if (statSync(path.join(root, relative)).isDirectory()) walk(relative);
            else if (/\.(js|jsx)$/.test(name) && /env\.SUPABASE_(DB|PLAN)/.test(read(relative))) hits.push(relative);
        }
    };
    walk('.');
    assert.deepEqual(hits.filter(file => file !== path.join('lib', 'db-env.js')), []);
});

test('the setup pages, the developer pages and the admin storage page say PostgreSQL, not a provider name', () => {
    for (const file of ['lib/database-setup-pages.js', 'pages/team/develop/database.jsx', 'pages/team/develop/system.jsx', 'pages/team/develop/console.jsx', 'pages/team/admin/storage.jsx', 'lib/developer-ui.js']) {
        assert.doesNotMatch(read(file), /Supabase|SUPABASE_/, `${file}: use the neutral wording`);
    }
    assert.match(read('lib/database-setup-pages.js'), /DATABASE_URL/);
    assert.match(read('lib/database-setup-pages.js'), /database\/install/);
});

test('database/install/postgres/002-schema.sql is the same text as supabase/schema.sql, and vercel.json ships both', () => {
    assert.equal(read('database/install/postgres/002-schema.sql'), read('supabase/schema.sql'), 'run: node scripts/build-starter-seed-sql.js (it writes both), or copy the file');
    const includes = JSON.parse(read('vercel.json')).builds[0].config.includeFiles;
    assert.ok(includes.includes('database/**') && includes.includes('supabase/**'));
});

test('.env.example names the neutral settings first and keeps no unused provider keys', () => {
    const example = read('.env.example');
    for (const name of ['DATABASE_URL', 'DB_CA_CERT', 'DB_CA_CERT_FILE', 'DB_PLAN', 'DB_LIMIT_MB']) assert.match(example, new RegExp(`^${name}=`, 'm'), name);
    assert.doesNotMatch(example, /^SUPABASE_[A-Z_]+=/m, 'older names are only mentioned in a comment');
    assert.match(example, /SUPABASE_DB_CONNECTION_STRING still works/);
});

test('npm run setup:db builds an empty database from database/install/<engine>/*.sql, and the docs say the app does not do it alone', () => {
    assert.equal(JSON.parse(read('package.json')).scripts['setup:db'], 'node scripts/setup-database.js');
    const script = read('scripts/setup-database.js');
    assert.match(script, /runCli/);
    assert.match(read('database/index.js'), /installFiles/);
    assert.match(read('README.md'), /npm run setup:db/);
    assert.match(read('README.md'), /does not create the first tables by itself/);
    assert.match(read('lib/database-setup-pages.js'), /npm run setup:db/);
    assert.doesNotMatch(read('docs/DATABASE-INDEPENDENCE-REPORT.md'), /it builds the tables itself/);
});

// ---- a database on this computer (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME) ---------------------------------------------------------
test('a database can be set by its parts; the URL wins; a host without a name is not enough', () => {
    assert.deepEqual(databaseConnection({ DB_HOST: '127.0.0.1', DB_NAME: 'ullms', DB_USER: 'app', DB_PASSWORD: 'pw', DB_PORT: '5433' }),
        { host: '127.0.0.1', port: 5433, user: 'app', password: 'pw', database: 'ullms', source: 'parts' });
    // without DB_ENGINE a database set by its parts is MySQL / MariaDB (3306, root); DB_ENGINE=postgres gives the PostgreSQL defaults
    assert.deepEqual(databaseConnection({ DB_HOST: ' localhost ', DB_NAME: 'x', DB_PORT: 'abc' }),
        { host: 'localhost', port: 3306, user: 'root', password: undefined, database: 'x', source: 'parts' });
    assert.deepEqual(databaseConnection({ DB_ENGINE: 'postgres', DB_HOST: ' localhost ', DB_NAME: 'x', DB_PORT: 'abc' }),
        { host: 'localhost', port: 5432, user: 'postgres', password: undefined, database: 'x', source: 'parts' });
    // PostgreSQL needs a host and a name; MySQL fills the missing parts with the local ones in development, and assumes nothing in production
    assert.equal(databaseConnection({ DB_ENGINE: 'postgres', DB_HOST: 'localhost' }), null);
    assert.equal(databaseConnection({ DB_ENGINE: 'postgres', DB_NAME: 'x' }), null);
    assert.equal(databaseConnection({ DB_HOST: 'localhost' }).database, 'ullms');
    assert.equal(databaseConnection({ DB_HOST: 'localhost', NODE_ENV: 'production' }), null);
    assert.equal(databaseConnection({ DB_ENGINE: 'postgres', DB_HOST: 'h', DB_NAME: 'n', DB_PORT: '70000' }).port, 5432);
    assert.equal(databaseConnection({ DB_HOST: 'h', DB_NAME: 'n', DB_PORT: '70000' }).port, 3306);
    assert.deepEqual(databaseConnection({ DATABASE_URL: 'postgres://a/b', DB_HOST: 'h', DB_NAME: 'n' }), { connectionString: 'postgres://a/b', source: 'url' });
    assert.deepEqual(databaseConnection({ SUPABASE_DB_URL: 'postgres://old/b' }), { connectionString: 'postgres://old/b', source: 'url' });
    assert.equal(isDatabaseConfigured({ DB_HOST: 'h', DB_NAME: 'n' }), true);
    assert.equal(isDatabaseConfigured({ DB_ENGINE: 'postgres', DB_HOST: 'h' }), false);
    assert.equal(isDbSettingSet('DATABASE_URL', { DB_HOST: 'h', DB_NAME: 'n' }), true);
    assert.equal(isDbSettingSet('SUPABASE_DB_CONNECTION_STRING', { DB_HOST: 'h', DB_NAME: 'n' }), true);
    assert.ok(databaseIdentity({ DB_HOST: 'h', DB_NAME: 'n', DB_PASSWORD: 'pw' }).includes('pw'));
    assert.equal(databaseIdentity({}), '');
    assert.equal(envReport({ DB_HOST: 'h', DB_NAME: 'n' }).find(item => item.name === 'DATABASE_URL').set, true);
    assert.equal(featureStatus({ DB_HOST: 'h', DB_NAME: 'n' }).database, true);
});

test('TLS is off by itself for a database on this computer (also in production) and always on for another computer', () => {
    for (const host of ['localhost', 'LOCALHOST', '127.0.0.1', '127.1.2.3', '::1', '/var/run/postgresql']) assert.equal(isLocalHost(host), true, host);
    for (const host of ['', '10.0.0.5', 'db.example.com', '127.0.0.1.evil.com', '1270.0.0.1', 'localhost.evil.com']) assert.equal(isLocalHost(host), false, host);
    const local = { host: '127.0.0.1', database: 'x' };
    const remote = { host: 'db.example.com', database: 'x' };
    assert.equal(databaseSsl(local, {}), false);
    assert.equal(databaseSsl(local, { NODE_ENV: 'production' }), false);
    assert.deepEqual(databaseSsl(local, { DB_SSL: 'on' }), { rejectUnauthorized: true });
    assert.deepEqual(databaseSsl(remote, {}), { rejectUnauthorized: true });
    assert.equal(databaseSsl(remote, { DB_SSL: 'off' }), false); // a private test network, outside production
    assert.deepEqual(databaseSsl(remote, { DB_SSL: 'off', NODE_ENV: 'production' }), { rejectUnauthorized: true });
    // the host is read from a URL too, including a unix-socket folder
    assert.equal(connectionHost({ connectionString: 'postgres://u:p@db.example.com:5432/x' }), 'db.example.com');
    assert.equal(connectionHost({ connectionString: 'postgres://u:p@[::1]:5432/x' }), '::1');
    assert.equal(connectionHost({ connectionString: 'postgres://u:p@%2Fvar%2Frun%2Fpostgresql/x' }), '/var/run/postgresql');
    assert.equal(databaseSsl({ connectionString: 'postgres://u:p@localhost:5432/x' }, { NODE_ENV: 'production' }), false);
    assert.deepEqual(databaseSsl({ connectionString: 'postgres://u:p@aws-0.pooler.supabase.com:6543/postgres' }, { NODE_ENV: 'production' }), { rejectUnauthorized: true });
    assert.equal(connectionHost({ connectionString: 'not a url' }), '');
});

test('the pool is built from the parts, without TLS for localhost, and the plain-text password never reaches the settings list', async () => {
    const names = ['DATABASE_URL', 'SUPABASE_DB_CONNECTION_STRING', 'SUPABASE_DB_URL', 'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'DB_SSL', 'NODE_ENV'];
    const saved = names.map(name => [name, process.env[name]]);
    const reset = () => { for (const name of names) delete process.env[name]; };
    const seen = [];
    class FakePool { constructor(options) { seen.push(options); } async connect() { return { query: async () => ({ rows: [], fields: [] }), release() {} }; } }
    try {
        reset();
        Object.assign(process.env, { DB_HOST: '127.0.0.1', DB_PORT: '5432', DB_USER: 'ullms', DB_PASSWORD: 'pw-1', DB_NAME: 'ullms', NODE_ENV: 'production' });
        await createPortalStore({ PoolClass: FakePool }).runReadOnlyQuery('SELECT 1');
        const options = seen.at(-1);
        assert.deepEqual({ host: options.host, port: options.port, user: options.user, password: options.password, database: options.database, ssl: options.ssl },
            { host: '127.0.0.1', port: 5432, user: 'ullms', password: 'pw-1', database: 'ullms', ssl: false });
        assert.equal(options.connectionString, undefined);
        assert.equal(options.source, undefined);
        process.env.DB_HOST = 'db.example.com';
        await createPortalStore({ PoolClass: FakePool }).runReadOnlyQuery('SELECT 1');
        assert.deepEqual(seen.at(-1).ssl, { rejectUnauthorized: true });
        assert.ok(!JSON.stringify(envReport(process.env)).includes('pw-1'));
    } finally {
        reset();
        for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
    }
});

test('config warnings cover the parts, a half-set host, two ways at once, DB_SSL=off in production and DB_ENGINE', () => {
    const base = { ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-123', MONGODB_CONNECTION_STRING: 'mongodb://x' };
    const warnings = env => checkConfig({ ...base, ...env }).join('\n');
    assert.equal(warnings({ DB_HOST: '127.0.0.1', DB_NAME: 'ullms' }), '');
    assert.match(warnings({ DB_ENGINE: 'postgres', DB_HOST: '127.0.0.1' }), /DB_NAME is missing/);
    assert.match(warnings({ NODE_ENV: 'production' }), /DATABASE_URL, or DB_HOST and DB_NAME/, 'in production nothing is assumed');
    assert.match(warnings({ DATABASE_URL: 'postgres://u:p@h/x', DB_HOST: '127.0.0.1', DB_NAME: 'x' }), /DB_HOST \/ DB_NAME are ignored/);
    assert.match(warnings({ DB_HOST: 'db.example.com', DB_NAME: 'x', DB_SSL: 'off', NODE_ENV: 'production' }), /DB_SSL=off is ignored in production/);
    assert.doesNotMatch(warnings({ DB_HOST: '127.0.0.1', DB_NAME: 'x', DB_SSL: 'off', NODE_ENV: 'production' }), /DB_SSL/);
    assert.equal(warnings({ DB_HOST: '127.0.0.1', DB_NAME: 'x', DB_ENGINE: 'mysql' }), '', 'MySQL / MariaDB is a normal engine');
    assert.match(warnings({ DB_ENGINE: 'mysql', DATABASE_URL: 'postgres://u:p@h/x' }), /points to the other database engine/, 'an old PostgreSQL URL is ignored by MySQL, and the check says so');
    assert.match(warnings({}), /No database is configured, so the app uses the MySQL/, 'nothing set: the local MySQL, with a development-only note');
    assert.match(warnings({ DB_HOST: '127.0.0.1', DB_NAME: 'x', DB_ENGINE: 'oracle' }), /mysql or postgres/);
    assert.deepEqual(['', 'postgres', 'PostgreSQL', 'pg', 'mysql', 'MariaDB', 'oracle'].map(value => databaseEngine({ DB_ENGINE: value })), ['mysql', 'postgres', 'postgres', 'postgres', 'mysql', 'mysql', 'unknown']);
});

test('a plan written as a bare number is a custom limit in MB', () => {
    const saved = ['DB_PLAN', 'SUPABASE_PLAN', 'DB_LIMIT_MB', 'SUPABASE_DB_LIMIT_MB'].map(name => [name, process.env[name]]);
    const reset = () => { for (const [name] of saved) delete process.env[name]; };
    try {
        reset(); process.env.SUPABASE_PLAN = '500';
        const plan = getDatabasePlan();
        assert.deepEqual({ key: plan.key, limitMb: plan.limitMb, configured: plan.configured }, { key: 'custom', limitMb: 500, configured: true });
        process.env.DB_PLAN = '2048';
        assert.equal(getDatabasePlan().limitMb, 2048);
        process.env.DB_LIMIT_MB = '1000'; // an explicit limit still wins
        assert.equal(getDatabasePlan().limitMb, 1000);
    } finally { reset(); for (const [name, value] of saved) if (value !== undefined) process.env[name] = value; }
});

test('with nothing private set the hash secret is random per process, never a fixed public text', async () => {
    const { createSecurity } = await import('../lib/security.js');
    const keys = ['SECURITY_HASH_SECRET', 'ADMIN_PASSWORD', 'DEV_VERIFY_TOKEN', 'DATABASE_URL', 'DB_HOST', 'DB_NAME', 'DB_ENGINE', 'SUPABASE_DB_CONNECTION_STRING', 'SUPABASE_DB_URL'];
    const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    try {
        for (const key of keys) delete process.env[key];
        const a = createSecurity({}); const b = createSecurity({});
        assert.notEqual(a.hashIp?.('1.2.3.4') ?? a.hash?.('x', '1'), b.hashIp?.('1.2.3.4') ?? b.hash?.('x', '1'));
        process.env.ADMIN_PASSWORD = 'something-private';
        const c = createSecurity({}); const d = createSecurity({});
        assert.equal(c.hashIp?.('1.2.3.4') ?? c.hash?.('x', '1'), d.hashIp?.('1.2.3.4') ?? d.hash?.('x', '1'));
    } finally {
        for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    }
});
