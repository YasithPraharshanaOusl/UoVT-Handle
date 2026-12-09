// ullms-database: the ONLY place that talks to a relational database server (MySQL / MariaDB or PostgreSQL).
// The rest of the app asks this module for a "pool" and sends SQL through it. It runs inside the app's own Node.js process: a call is a function call,
// there is no second server, no HTTP between the app and its database layer.
//
//   import { createDatabase } from './database/index.js';
//   const db = createDatabase();                       // reads DB_ENGINE, DATABASE_URL, DB_HOST ... from process.env (or pass { env })
//   const pool = db.getPool();                         // pool.query(sql, params) -> { rows, rowCount };  pool.connect() -> client { query, release }
//   await db.query('SELECT ...', [params]);            await db.transaction(async client => { ... });
//   await db.health();   db.describe();   await db.close();
//   const reports = db.connection('reports');          // another named connection (DB_CONNECTIONS=reports, DB_REPORTS_* settings), with its own pool
//
// One SQL dialect is used by the whole app: PostgreSQL's ($1 placeholders, RETURNING, ON CONFLICT ...). With the postgres engine the pool is the plain `pg`
// pool, nothing in between. With the mysql engine the pool translates the same SQL for MySQL / MariaDB (database/dialect), once per statement.
// This module imports nothing from the rest of the app, so it can be copied into another project as it is (see database/README.md).
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { databaseConnection, databaseEngine, describeConnection, connectionNames, namedEnv, namedConnectionConfigured, isDatabaseConfigured } from './config/settings.js';
import { createPostgresPool, postgresVersion, postgresSize, postgresTableCount, ensurePostgresDatabase } from './engines/postgres.js';
import { createMysqlPool, mysqlVersion, mysqlSize, mysqlTableCount, setupMysql } from './engines/mysql.js';

export * from './config/settings.js';
export { UnsupportedSqlError } from './dialect/sql-tokens.js';

/** The SQL files that build an empty database, in the order they must run: database/install/<engine>/001-..., 002-... */
export function installFiles(engine = 'mysql') {
    const folder = new URL(`./install/${engine === 'postgres' ? 'postgres' : 'mysql'}/`, import.meta.url);
    return readdirSync(folder).filter(name => name.endsWith('.sql')).sort().map(name => new URL(name, folder));
}

export class DatabaseNotConfiguredError extends Error {
    constructor(message) {
        super(message);
        this.name = 'DatabaseNotConfiguredError';
        this.code = 'PORTAL_DATABASE_NOT_CONFIGURED';
    }
}

/**
 * options: { env, PoolClass (a pg.Pool replacement, for tests), mysqlDriver (a mysql2/promise replacement, for tests), log,
 *            mysql: { overrides } hand-written MySQL versions of statements that cannot be translated }
 */
export function createDatabase({ env = process.env, PoolClass = pg.Pool, mysqlDriver, log = console, mysql: mysqlOptions = {} } = {}) {
    const connections = new Map();

    function makeConnection(name) {
        const view = namedEnv(env, name);
        let pool = null;
        let poolEngine = '';

        const engine = () => {
            const value = databaseEngine(view);
            if (value === 'unknown') throw new DatabaseNotConfiguredError('DB_ENGINE must be mysql or postgres.');
            return value;
        };
        const settingNames = name === 'main' ? 'DATABASE_URL, or DB_HOST and DB_NAME (with DB_USER and DB_PASSWORD)' : `DB_${name.toUpperCase()}_URL, or DB_${name.toUpperCase()}_HOST and DB_${name.toUpperCase()}_NAME`;

        /** The pool the stores use. The settings are read on every call, so a missing setting fails here, in plain words, before any driver is touched. */
        function getPool() {
            const kind = engine();
            const connection = databaseConnection(view);
            if (!connection) {
                throw new DatabaseNotConfiguredError(`The ${kind === 'mysql' ? 'MySQL' : 'PostgreSQL'} connection${name === 'main' ? '' : ` "${name}"`} is not configured. Set ${settingNames}.`);
            }
            if (!pool) {
                pool = kind === 'mysql'
                    ? createMysqlPool({ connection, env: view, log, overrides: mysqlOptions.overrides || {}, ...(mysqlDriver ? { driver: mysqlDriver } : {}) })
                    : createPostgresPool({ connection, env: view, PoolClass, log });
                poolEngine = kind;
            }
            return pool;
        }

        return {
            name,
            get engine() { return poolEngine || databaseEngine(view); },
            isConfigured: () => (name === 'main' ? isDatabaseConfigured(view) : namedConnectionConfigured(env, name)),
            getPool,
            query: (text, params) => getPool().query(text, params),
            /** Runs `work(client)` inside BEGIN ... COMMIT (ROLLBACK when it throws). The connection goes back to the pool in every case. */
            async transaction(work) {
                const client = await getPool().connect();
                try {
                    await client.query('BEGIN');
                    const result = await work(client);
                    await client.query('COMMIT');
                    return result;
                } catch (error) {
                    await client.query('ROLLBACK').catch(() => {});
                    throw error;
                } finally {
                    await client.release();
                }
            },
            /** { ok, engine, version, ms } or { ok: false, error } (never throws). */
            async health() {
                const started = Date.now();
                try {
                    const kind = engine();
                    const current = getPool();
                    const version = kind === 'mysql' ? await mysqlVersion(current) : await postgresVersion(current);
                    return { ok: true, name, engine: kind, version, ms: Date.now() - started };
                } catch (error) {
                    return { ok: false, name, engine: databaseEngine(view), error: error.code || error.message, ms: Date.now() - started };
                }
            },
            /** The size of the data in bytes. */
            async size() {
                const current = getPool();
                return engine() === 'mysql' ? mysqlSize(current) : postgresSize(current);
            },
            /** Builds the tables of an EMPTY database from this engine's install files (database/install/<engine>); safe to run again, nothing is dropped. */
            async setup() {
                const kind = engine();
                const connection = databaseConnection(view);
                if (!connection) throw new DatabaseNotConfiguredError(`The connection${name === 'main' ? '' : ` "${name}"`} is not configured.`);
                const files = installFiles(kind).map(file => ({ name: file.pathname.split('/').pop(), text: readFileSync(file, 'utf8') }));
                if (kind === 'mysql') {
                    await setupMysql({ connection, env: view, files, log });
                    return;
                }
                await ensurePostgresDatabase({ connection, env: view, log });
                for (const file of files) {
                    if (/^001-/.test(file.name)) continue;
                    await getPool().query(file.text);
                }
            },
            async tableCount() {
                const current = getPool();
                return engine() === 'mysql' ? mysqlTableCount(current) : postgresTableCount(current);
            },
            describe: () => describeConnection(view),
            async close() {
                const current = pool;
                pool = null; poolEngine = '';
                if (current?.end) await current.end();
            }
        };
    }

    function connection(name = 'main') {
        const key = String(name || 'main').toLowerCase();
        if (key !== 'main' && !connectionNames(env).includes(key)) throw new DatabaseNotConfiguredError(`There is no database connection named "${key}". Add it to DB_CONNECTIONS.`);
        if (!connections.has(key)) connections.set(key, makeConnection(key));
        return connections.get(key);
    }

    const main = connection('main');
    return {
        // the main connection, under the names the app already uses
        get engine() { return main.engine; },
        isConfigured: main.isConfigured,
        getPool: main.getPool,
        query: main.query,
        transaction: main.transaction,
        health: main.health,
        size: main.size,
        setup: main.setup,
        tableCount: main.tableCount,
        describe: main.describe,
        // every connection
        connection,
        connectionNames: () => connectionNames(env),
        async healthAll() { return Promise.all(connectionNames(env).filter(name => connection(name).isConfigured()).map(name => connection(name).health())); },
        async close() { await Promise.all([...connections.values()].map(item => item.close())); }
    };
}
