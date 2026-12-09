// A throwaway database for the real-database tests: created on a server named by a URL, filled from database/install/<engine>, dropped afterwards.
//   ULLMS_TEST_SERVERS="mysql://user:pw@127.0.0.1:3306/,postgresql://postgres:pw@127.0.0.1:5432/"   (one or more servers, comma separated)
// The user needs the right to create and drop databases. Never point it at a server that holds real data you care about: only databases named ullms_it_* are touched.
import pg from 'pg';
import mysql from 'mysql2/promise';
import { createDatabase, engineFromUrl } from '../../database/index.js';

export function testServers() {
    return String(process.env.ULLMS_TEST_SERVERS || '').split(',').map(item => item.trim()).filter(Boolean);
}

const CONFIG_NAMES = ['DB_ENGINE', 'DATABASE_URL', 'SUPABASE_DB_CONNECTION_STRING', 'SUPABASE_DATABASE_URL', 'POSTGRES_URL', 'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'DB_SSL',
    'DB_CONNECTIONS', 'MONGODB_URI', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'ULLMS_CONF'];

/** Runs `work({ url, engine, name })` against a new database on `serverUrl`, then drops it. process.env points at it meanwhile (DATABASE_URL, DB_SSL=off). */
export async function withTemporaryDatabase(serverUrl, work) {
    const engine = engineFromUrl(serverUrl);
    const name = `ullms_it_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const server = new URL(serverUrl);
    const url = new URL(serverUrl); url.pathname = `/${name}`;
    const saved = Object.fromEntries(CONFIG_NAMES.map(key => [key, process.env[key]]));
    for (const key of CONFIG_NAMES) delete process.env[key];
    process.env.DATABASE_URL = url.toString();
    process.env.DB_SSL = 'off';
    const admin = engine === 'mysql'
        ? await mysql.createConnection({ host: server.hostname, port: Number(server.port) || 3306, user: decodeURIComponent(server.username), password: decodeURIComponent(server.password) })
        : (() => { const client = new pg.Client({ connectionString: Object.assign(new URL(serverUrl), { pathname: '/postgres' }).toString() }); return client.connect().then(() => client); })();
    const connection = await admin;
    const setup = createDatabase({ env: process.env });
    try {
        await setup.setup();
        await setup.close();
        return await work({ url: url.toString(), engine, name });
    } finally {
        await setup.close().catch(() => {});
        if (engine === 'mysql') { await connection.query(`DROP DATABASE IF EXISTS \`${name}\``); await connection.end(); }
        else { await connection.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`); await connection.end(); }
        for (const key of CONFIG_NAMES) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    }
}
