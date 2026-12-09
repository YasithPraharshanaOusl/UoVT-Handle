// PostgreSQL engine. The pool IS the plain `pg` pool: the app's SQL is already PostgreSQL, so nothing sits between a query and the driver
// (no translation, no copy of the result), and the speed is exactly what it was before the database part was separated.
import pg from 'pg';
import { dbTimeouts, poolMax } from '../config/settings.js';
import { tlsOptions } from '../config/tls.js';

export function createPostgresPool({ connection, env = process.env, PoolClass = pg.Pool, log = console }) {
    const ssl = tlsOptions(connection, env, log);
    const { source, ...driverOptions } = connection;
    const pool = new PoolClass({ ...driverOptions, ssl, max: poolMax(env), ...dbTimeouts(env) });
    // An idle connection the server drops (a restart, a failover, a timeout) is reported on the pool. Without a listener Node treats it as a crash; the pool opens a new one when needed.
    if (typeof pool.on === 'function') pool.on('error', error => log.warn?.(`A database connection was closed by the server (${error.code || error.message}); the next request opens a new one.`));
    return pool;
}

/** Server version text, for the health check and the developer pages. */
export async function postgresVersion(pool) {
    const result = await pool.query('SHOW server_version');
    return String(result.rows[0]?.server_version || '');
}

/** The database size in bytes (used by the storage pages). */
export async function postgresSize(pool) {
    const result = await pool.query('SELECT pg_database_size(current_database())::BIGINT AS bytes');
    return Number(result.rows[0]?.bytes) || 0;
}

/** SQL files of one engine run as they are: a PostgreSQL pool takes a whole file in one query. */
export const runPostgresFile = (pool, text) => pool.query(text);

export async function postgresTableCount(pool) {
    const result = await pool.query("SELECT COUNT(*)::INT AS n FROM information_schema.tables WHERE table_schema = 'public'");
    return Number(result.rows[0]?.n) || 0;
}

/**
 * Creates the PostgreSQL database when it does not exist yet (a local server where the account may create databases).
 * Does nothing when it exists or when the account may not create it (then the host created it already).
 */
export async function ensurePostgresDatabase({ connection, env = process.env, log = console, ClientClass = pg.Client }) {
    let name = connection.database;
    let maintenance;
    if (connection.connectionString) {
        const url = new URL(connection.connectionString);
        name = decodeURIComponent(url.pathname.replace(/^\//, ''));
        url.pathname = '/postgres';
        maintenance = { connectionString: url.toString() };
    } else maintenance = { ...connection, database: 'postgres' };
    if (!name || !/^[A-Za-z0-9_$-]{1,63}$/.test(name)) return false;
    const { source, ...options } = maintenance;
    const client = new ClientClass({ ...options, ssl: tlsOptions(connection, env, log) });
    try {
        await client.connect();
        const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
        if (!exists.rowCount) { await client.query(`CREATE DATABASE "${name}"`); return true; }
        return false;
    } catch (error) {
        log.warn?.('[db] Could not check or create the database:', error.code || error.message);
        return false;
    } finally {
        await client.end().catch(() => {});
    }
}
