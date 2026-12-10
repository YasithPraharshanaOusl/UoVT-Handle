// MySQL / MariaDB engine (MySQL 8.0+, MariaDB 10.4+: XAMPP, WAMP, MySQL Server, a VPS).
//
// The pool it returns looks like the `pg` pool the stores already use:
//     pool.query(sql, params)  -> { rows, rowCount }          pool.connect() -> client { query, release }          pool.end()
// The SQL the app sends is PostgreSQL's. Each statement is translated once (database/dialect), cached by its text, and then costs a Map lookup and a
// string build per call. RETURNING is emulated (database/dialect/mysql-returning.js). Anything that cannot be translated safely throws
// UnsupportedSqlError, or is answered by a hand-written MySQL version registered in `overrides` (see database/README.md).
import mysql from 'mysql2/promise';
import { dbTimeouts, poolMax } from '../config/settings.js';
import { tlsOptions } from '../config/tls.js';
import { compileMysql, compileRawMysql } from '../dialect/mysql-translator.js';
import { bind, literal } from '../dialect/mysql-bind.js';
import { runReturning } from '../dialect/mysql-returning.js';
import { UnsupportedSqlError } from '../dialect/sql-tokens.js';

const CACHE_LIMIT = 2000;
const OVERRIDE_MARKER = /^\s*\/\*\s*mysql:([A-Za-z0-9_.-]+)\s*\*\//;

// MySQL error numbers -> the PostgreSQL error codes the app already checks (23505 duplicate, 23503 foreign key, 42P01 no such table ...).
const ERRNO_TO_SQLSTATE = new Map([
    [1062, '23505'], [1586, '23505'], [1451, '23503'], [1452, '23503'], [1048, '23502'], [1364, '23502'], [3819, '23514'], [4025, '23514'],
    [1146, '42P01'], [1054, '42703'], [1213, '40P01'], [1205, '55P03'], [1064, '42601'], [2006, '57P01'], [2013, '57P01'], [1040, '53300']
]);

/** Gives a MySQL error the PostgreSQL code (error.code), the key name (error.constraint) and keeps the MySQL one (error.mysqlCode). */
export function normalizeMysqlError(error) {
    if (!error || typeof error !== 'object' || error.mysqlCode) return error;
    const errno = Number(error.errno);
    const sqlstate = ERRNO_TO_SQLSTATE.get(errno);
    if (!sqlstate && !error.sqlState) return error;
    error.mysqlCode = error.code;
    if (sqlstate) error.code = sqlstate;
    if (errno === 1062) {
        const key = /for key '([^']+)'/.exec(error.message || '')?.[1];
        if (key) error.constraint = key.includes('.') ? key.split('.').pop() : key;
    }
    return error;
}

/** mysql2 options from the settings: host/port/user/password/database, or a mysql:// URL. */
export function mysqlConnectionOptions(connection, env = process.env, log = console) {
    let base;
    if (connection.connectionString) {
        const url = new URL(connection.connectionString);
        base = {
            host: decodeURIComponent(url.hostname), port: Number(url.port) || 3306, user: decodeURIComponent(url.username || 'root'),
            password: url.password ? decodeURIComponent(url.password) : undefined, database: decodeURIComponent(url.pathname.replace(/^\//, '')) || undefined
        };
        if (url.searchParams.get('socketPath')) base = { ...base, socketPath: url.searchParams.get('socketPath') };
    } else {
        const { source, ...parts } = connection;
        base = parts;
    }
    const ssl = tlsOptions({ host: base.host, connectionString: connection.connectionString }, env, log);
    return {
        ...base,
        ...(ssl ? { ssl } : {}),
        charset: 'utf8mb4_unicode_ci',
        timezone: 'Z',
        supportBigNumbers: true,
        bigNumberStrings: true, // BIGINT / DECIMAL arrive as text, like the PostgreSQL driver gives int8 / numeric
        multipleStatements: false,
        connectionLimit: poolMax(env),
        waitForConnections: true,
        queueLimit: 0,
        connectTimeout: dbTimeouts(env).connectionTimeoutMillis,
        idleTimeout: dbTimeouts(env).idleTimeoutMillis,
        maxIdle: poolMax(env),
        enableKeepAlive: true,
        // The result of a column is shaped like the PostgreSQL driver's: TINYINT(1) is a boolean, a number computed by the query (COUNT, CAST) is a number.
        typeCast(field, next) {
            if (field.type === 'TINY' && field.length === 1) {
                const text = field.string();
                return text === null ? null : text !== '0';
            }
            if (field.type === 'LONGLONG' && field.table === '') {
                const text = field.string();
                if (text === null) return null;
                const value = Number(text);
                return Number.isSafeInteger(value) ? value : text;
            }
            return next();
        }
    };
}

const emptyResult = command => ({ rows: [], rowCount: 0, command });

export function createMysqlPool({ connection, env = process.env, log = console, overrides = {}, driver = mysql }) {
    const options = mysqlConnectionOptions(connection, env, log);
    const queryTimeout = dbTimeouts(env).query_timeout;
    const pool = driver.createPool(options);
    const cache = new Map();
    const metaCache = new Map();
    let jsonColumns = null;

    // Every new connection speaks UTC, concatenates with ||, and uses READ COMMITTED (what the PostgreSQL code was written for).
    pool.pool.on('connection', connectionObject => {
        connectionObject.query("SET sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION,PIPES_AS_CONCAT,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO', time_zone = '+00:00', NAMES utf8mb4 COLLATE utf8mb4_unicode_ci", () => {});
        connectionObject.query('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED', () => {});
        connectionObject.query('SET SESSION group_concat_max_len = 16777216', () => {});
    });

    function compiled(sql) {
        let entry = cache.get(sql);
        if (!entry) {
            entry = compileMysql(sql);
            if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
            cache.set(sql, entry);
        }
        return entry;
    }

    async function loadJsonColumns() {
        if (!jsonColumns) {
            jsonColumns = pool.query("SELECT LOWER(table_name) AS t, LOWER(column_name) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND column_comment = 'ullms:json'")
                .then(([rows]) => new Set(rows.map(row => `${row.t}.${row.c}`)))
                .catch(error => { jsonColumns = null; throw error; });
        }
        return jsonColumns;
    }

    async function meta(table) {
        const key = String(table).toLowerCase();
        if (!metaCache.has(key)) {
            metaCache.set(key, (async () => {
                const [columns] = await pool.query('SELECT column_name AS name, extra AS extra FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position', [table]);
                if (!columns.length) { const error = new Error(`Table "${table}" does not exist in this database.`); error.code = '42P01'; throw error; }
                const [keys] = await pool.query("SELECT column_name AS name FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = 'PRIMARY' ORDER BY ordinal_position", [table]);
                const auto = columns.find(column => /auto_increment/i.test(column.extra || ''));
                return { columns: columns.map(column => column.name), pk: keys.map(row => row.name), auto: auto ? auto.name : null };
            })().catch(error => { metaCache.delete(key); throw error; }));
        }
        return metaCache.get(key);
    }

    async function exec(target, text, { arrays = false } = {}) {
        const json = await loadJsonColumns();
        let result; let fields;
        try {
            [result, fields] = await target.query({ sql: text, timeout: queryTimeout });
        } catch (error) {
            if (error?.code === 'PROTOCOL_SEQUENCE_TIMEOUT') error.code = '57014';
            throw normalizeMysqlError(error);
        }
        if (Array.isArray(result)) {
            if (fields && json.size && result.length) {
                const names = fields.filter(field => json.has(`${field.orgTable}.${field.orgName}`.toLowerCase())).map(field => field.name);
                for (const name of names) {
                    for (const row of result) {
                        const value = row[name];
                        if (typeof value === 'string') { try { row[name] = JSON.parse(value); } catch { /* keep the text */ } }
                    }
                }
            }
            if (arrays && result.length) {
                // ARRAY_AGG / ARRAY[] arrive as '\u0001[...]' text (database/dialect/mysql-expressions.js): back to real arrays
                for (const row of result) {
                    for (const name of Object.keys(row)) {
                        const value = row[name];
                        if (typeof value === 'string' && value.charCodeAt(0) === 1) { try { row[name] = JSON.parse(value.slice(1)); } catch { row[name] = []; } }
                    }
                }
            }
            // `fields` like the pg driver's result: [{ name }] (the table export and the backups read the column names from it)
            return { rows: result, rowCount: result.length, command: 'SELECT', fields: (fields || []).map(field => ({ name: field.name })) };
        }
        return { rows: [], rowCount: result.affectedRows ?? 0, insertId: result.insertId, command: 'OK' };
    }

    /** One caller's view of the database: a held connection (a client, or one borrowed for a multi-step statement) and its transaction state. */
    class Session {
        constructor(held = null) { this.conn = held; this.owned = false; this.inTx = false; this.locks = []; }
        async connection() {
            if (!this.conn) { this.conn = await pool.getConnection(); this.owned = true; }
            return this.conn;
        }
        target() { return this.conn || pool; }
        async releaseLocks() {
            const names = this.locks.splice(0);
            for (const name of names) await this.conn.query('DO RELEASE_LOCK(?)', [name]).catch(() => {});
        }
        async transaction(work) {
            if (this.inTx) return work();
            const conn = await this.connection();
            await conn.query('START TRANSACTION');
            this.inTx = true;
            try {
                const result = await work();
                await conn.query('COMMIT');
                return result;
            } catch (error) {
                await conn.query('ROLLBACK').catch(() => {});
                throw normalizeMysqlError(error);
            } finally {
                this.inTx = false;
                await this.releaseLocks();
            }
        }
        /** Called when the caller is done: an open transaction is rolled back (like closing a PostgreSQL connection), locks are freed, the connection goes back. */
        async finish() {
            if (this.conn) {
                if (this.inTx) await this.conn.query('ROLLBACK').catch(() => {});
                this.inTx = false;
                await this.releaseLocks();
                if (this.owned) this.conn.release();
            }
            this.conn = null;
        }
    }

    const databaseName = options.database || '';

    function contextOf(session) {
        const run = async (text, params) => exec((await session.connection()), bind(compileRawMysql(text).main, params));
        return {
            engine: 'mysql',
            meta,
            literal,
            exec: async text => exec(await session.connection(), text),
            transaction: work => session.transaction(work),
            /** MySQL text with $1 placeholders, run as it is. */
            run,
            /** PostgreSQL text, translated like any other statement. */
            query: (text, params) => runStatement(session, text, params, true)
        };
    }

    async function runStatement(session, text, params = [], skipOverride = false) {
        if (typeof text === 'object' && text !== null) { params = text.values || params; text = text.text; }
        if (!skipOverride) {
            const marker = OVERRIDE_MARKER.exec(text);
            if (marker) {
                const handler = overrides[marker[1]];
                if (!handler) throw new UnsupportedSqlError(`no hand-written MySQL form is registered for "${marker[1]}"`, text);
                await session.connection();
                return handler(contextOf(session), params, text);
            }
        }
        const statement = compiled(text);
        if (statement.kind === 'noop') return emptyResult('EMPTY');
        if (statement.kind === 'tx' && statement.action === 'savepoint') {
            const conn = await session.connection();
            await conn.query(statement.main[0]);
            return emptyResult('SAVEPOINT');
        }
        if (statement.kind === 'tx') {
            const conn = await session.connection();
            if (statement.action === 'begin') {
                if (session.inTx) return emptyResult('BEGIN');
                await conn.query('START TRANSACTION'); session.inTx = true; return emptyResult('BEGIN');
            }
            try { await conn.query(statement.action === 'commit' ? 'COMMIT' : 'ROLLBACK'); } finally { session.inTx = false; await session.releaseLocks(); }
            return emptyResult(statement.action.toUpperCase());
        }
        if (statement.kind === 'lock') {
            const conn = await session.connection();
            const name = `${databaseName}:${statement.name}`.slice(0, 64);
            const [rows] = await conn.query('SELECT GET_LOCK(?, 10) AS got', [name]);
            if (Number(rows[0]?.got) !== 1) { const error = new Error(`Could not get the lock "${statement.name}" in 10 seconds.`); error.code = '55P03'; throw error; }
            if (session.inTx) session.locks.push(name); else await conn.query('DO RELEASE_LOCK(?)', [name]);
            return emptyResult('LOCK');
        }
        if (statement.ret) {
            await session.connection();
            return runReturning(contextOf(session), statement, params, text);
        }
        return exec(session.target(), bind(statement.main, params, { autoIdAssign: '' }), { arrays: statement.arrays });
    }

    const api = {
        engine: 'mysql',
        dialect: 'mysql',
        raw: pool,
        /** Same as the `pg` pool: query(text, values). */
        async query(text, params) {
            const session = new Session();
            try { return await runStatement(session, text, params); } finally { await session.finish(); }
        },
        /** A held connection, for transactions: client.query('BEGIN') ... client.query('COMMIT'), then client.release(). */
        async connect() {
            let conn;
            try { conn = await pool.getConnection(); } catch (error) { throw normalizeMysqlError(error); }
            const session = new Session(conn);
            let released = false;
            return {
                query: (text, params) => runStatement(session, text, params),
                release: async () => {
                    if (released) return;
                    released = true;
                    await session.finish();
                    conn.release();
                }
            };
        },
        /** Runs `work(ctx)` on one borrowed connection with the same context a hand-written override gets (ctx.query, ctx.run, ctx.transaction ...). */
        async custom(work) {
            const session = new Session();
            try { await session.connection(); return await work(contextOf(session)); } finally { await session.finish(); }
        },
        end: () => pool.end(),
        /** Runs MySQL text as it is (the developer console, the database module's own checks): no translation, `?` placeholders are left alone. */
        async rawQuery(text) { return exec(pool, text); },
        translate: text => compiled(text),
        clearCache() { cache.clear(); metaCache.clear(); jsonColumns = null; }
    };
    return api;
}

/** Server version text, for the health check ("8.0.46", "10.11.14-MariaDB"). */
export async function mysqlVersion(pool) {
    const result = await pool.rawQuery('SELECT VERSION() AS version');
    return String(result.rows[0]?.version || '');
}

/** The database size in bytes (data + indexes of its tables). */
export async function mysqlSize(pool) {
    const result = await pool.rawQuery('SELECT COALESCE(SUM(data_length + index_length), 0) AS bytes FROM information_schema.tables WHERE table_schema = DATABASE()');
    return Number(result.rows[0]?.bytes) || 0;
}

export async function mysqlTableCount(pool) {
    const result = await pool.rawQuery('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = \'BASE TABLE\'');
    return Number(result.rows[0]?.n) || 0;
}

/**
 * Builds the tables: creates the database when it is missing (if the account may), then runs each install file as one multi-statement query.
 * `files` are [{ name, text }] in order; the file that only creates the database (001-) is replaced by the CREATE DATABASE here, with the configured name.
 */
export async function setupMysql({ connection, env = process.env, files, log = console }) {
    const options = mysqlConnectionOptions(connection, env, log);
    const name = options.database;
    if (!name || !/^[A-Za-z0-9_$-]{1,64}$/.test(name)) throw new Error('The MySQL database name is missing or has characters other than letters, digits, _ $ and -.');
    const { database, typeCast, ...base } = options;
    const admin = await mysql.createConnection({ ...base, multipleStatements: true });
    try {
        await admin.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`).catch(error => {
            // an account without CREATE rights is fine when the database already exists
            if (![1044, 1227, 1142].includes(Number(error.errno))) throw error;
        });
        await admin.query(`USE \`${name}\``);
        await admin.query("SET sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION,PIPES_AS_CONCAT', time_zone = '+00:00', NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
        for (const file of files) {
            if (/^001-/.test(file.name)) continue;
            await admin.query(file.text);
        }
    } finally {
        await admin.end();
    }
}
