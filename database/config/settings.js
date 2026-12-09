// ullms-database / settings: the database settings, read by their neutral names (no other file of the app is needed to read them).
// The older SUPABASE_* names still work, so nothing has to change in a running deployment. When both are set the neutral name wins.
//   engine              DB_ENGINE               mysql (MySQL 8+, MariaDB 10.4+, XAMPP / WAMP) or postgres. See "Which engine" below.
//   connection string   DATABASE_URL            (older: SUPABASE_DB_CONNECTION_STRING, SUPABASE_DB_URL)
//   CA certificate      DB_CA_CERT              (older: SUPABASE_DB_CA_CERT)
//   CA certificate file DB_CA_CERT_FILE         (older: SUPABASE_DB_CA_CERT_FILE)
//   plan                DB_PLAN                 (older: SUPABASE_PLAN)
//   size limit, MB      DB_LIMIT_MB             (older: SUPABASE_DB_LIMIT_MB)
// A database on the same computer (a VPS, a laptop) can be set by its parts instead of one URL:
//   DB_HOST (an address, or a unix-socket folder such as /var/run/postgresql), DB_PORT (default 5432, MySQL 3306), DB_USER, DB_PASSWORD, DB_NAME
// Which engine: (1) DB_ENGINE when it is set; (2) else the protocol of DATABASE_URL (mysql:// or postgres://); (3) else PostgreSQL when only the
// older SUPABASE_* names (or DB_PORT=5432) are set; (4) else MySQL: a fresh installation uses the MySQL on this computer (127.0.0.1:3306, user
// root, database ullms) in development. In production nothing is assumed: the connection must be written down.
// With DB_ENGINE=mysql the SUPABASE_* names and a postgres:// URL are ignored, and with DB_ENGINE=postgres a mysql:// URL is ignored.
// More connections (a second database, a reporting copy ...) are named in DB_CONNECTIONS=reports,archive and set as DB_REPORTS_ENGINE,
// DB_REPORTS_URL, DB_REPORTS_HOST, DB_REPORTS_PORT, DB_REPORTS_USER, DB_REPORTS_PASSWORD, DB_REPORTS_NAME, DB_REPORTS_SSL, ... (see namedEnv()).
// DATABASE_URL, when set, wins over the parts. A database on the same computer (localhost, 127.x.x.x, ::1, a socket) needs no TLS:
// it is connected without it, also in production (DB_SSL=on forces TLS). Any other host always uses a verified TLS connection.
// Pure functions of the environment object, so they are easy to test.

export const DB_ENV_ALIASES = Object.freeze({
    DATABASE_URL: Object.freeze(['SUPABASE_DB_CONNECTION_STRING', 'SUPABASE_DB_URL']),
    DB_CA_CERT: Object.freeze(['SUPABASE_DB_CA_CERT']),
    DB_CA_CERT_FILE: Object.freeze(['SUPABASE_DB_CA_CERT_FILE']),
    DB_PLAN: Object.freeze(['SUPABASE_PLAN']),
    DB_LIMIT_MB: Object.freeze(['SUPABASE_DB_LIMIT_MB'])
});

/** The first of the neutral name and its older names that has a value ('' when none has). */
function pick(env, name) {
    for (const key of [name, ...DB_ENV_ALIASES[name]]) {
        const value = env?.[key];
        if (typeof value === 'string' ? value.trim() !== '' : Boolean(value)) return typeof value === 'string' ? value.trim() : value;
    }
    return '';
}

/** The connection-string setting as written, whatever it points to (neutral name first, then the older names). */
export const rawDatabaseUrl = (env = process.env) => pick(env, 'DATABASE_URL');
export const databaseCaCert = (env = process.env) => pick(env, 'DB_CA_CERT');
export const databaseCaCertFile = (env = process.env) => pick(env, 'DB_CA_CERT_FILE');
export const databasePlanName = (env = process.env) => pick(env, 'DB_PLAN');
export const databaseLimitMb = (env = process.env) => pick(env, 'DB_LIMIT_MB');

/** True when any of the connection-string names is set. */
export const hasDatabaseUrl = (env = process.env) => rawDatabaseUrl(env) !== '';

/** True when `name` (a neutral or an older name) is set, counting its older names; used by the settings lists. */
export function isDbSettingSet(name, env = process.env) {
    if (name === 'DATABASE_URL') return isDatabaseWritten(env);
    if (Object.hasOwn(DB_ENV_ALIASES, name)) return pick(env, name) !== '';
    const neutral = Object.keys(DB_ENV_ALIASES).find(key => DB_ENV_ALIASES[key].includes(name));
    if (neutral === 'DATABASE_URL') return isDatabaseWritten(env);
    return neutral ? pick(env, neutral) !== '' : Boolean(env?.[name]);
}

/** Hosts known to sign their database certificates with their own CA (Node does not trust it by default). Only used for a hint. */
export function hostNeedsOwnCa(connectionString) {
    return /supabase\.(co|com)/i.test(String(connectionString || ''));
}

/** True when the string points at a Supabase pooler on port 5432 (on Vercel the transaction pooler, 6543, is the right one). */
export function isSessionPoolerPort(connectionString) {
    return /pooler\.supabase\.com:5432/.test(String(connectionString || ''));
}

const clean = value => (typeof value === 'string' ? value.trim() : '');
const DEFAULT_PORTS = Object.freeze({ postgres: 5432, mysql: 3306 });
/** What a fresh local installation connects to (development only): the usual XAMPP / WAMP / MySQL Server on this computer. */
export const LOCAL_MYSQL_DEFAULTS = Object.freeze({ host: '127.0.0.1', port: 3306, user: 'root', database: 'ullms' });

const isProduction = env => env?.NODE_ENV === 'production' || Boolean(env?.VERCEL);

/** 'postgres', 'mysql' or '' (empty or not recognised) for a DB_ENGINE value. */
export function engineFromName(value) {
    const name = clean(value).toLowerCase();
    if (name === 'postgres' || name === 'postgresql' || name === 'pg') return 'postgres';
    if (name === 'mysql' || name === 'mariadb') return 'mysql';
    return '';
}

/** 'postgres', 'mysql' or '' for the protocol of a connection URL. */
export function engineFromUrl(url) {
    const match = /^\s*([a-z][a-z0-9+.-]*):\/\//i.exec(String(url || ''));
    return match ? engineFromName(match[1]) : '';
}

/** The engine DB_ENGINE names: 'postgres', 'mysql', 'unknown' (set to something else) or '' (not set). */
export function explicitEngine(env = process.env) {
    const value = clean(env?.DB_ENGINE);
    if (!value) return '';
    return engineFromName(value) || 'unknown';
}

/** The engine in use. See "Which engine" at the top. 'unknown' only when DB_ENGINE is set to something that is not an engine. */
export function databaseEngine(env = process.env) {
    const explicit = explicitEngine(env);
    if (explicit) return explicit;
    const url = rawDatabaseUrl(env);
    if (url) return engineFromUrl(url) || 'postgres';
    if (clean(env?.DB_PORT) === '5432') return 'postgres';
    return 'mysql';
}

/** The connection URL that belongs to the engine in use ('' when the URL points to the other engine). */
export function databaseUrl(env = process.env) {
    const engine = databaseEngine(env);
    if (engine === 'mysql') {
        // The older SUPABASE_* names are PostgreSQL names: they never feed a MySQL connection.
        const url = clean(env?.DATABASE_URL);
        return engineFromUrl(url) === 'mysql' ? url : '';
    }
    const url = rawDatabaseUrl(env);
    return url && engineFromUrl(url) !== 'mysql' ? url : '';
}

/** A URL that is set but points to the other engine, so it is ignored (the configuration check says so). */
export function ignoredDatabaseUrl(env = process.env) {
    const url = rawDatabaseUrl(env);
    return url !== '' && databaseUrl(env) === '';
}

/**
 * The connection in the shape the driver takes:
 *   { connectionString, source: 'url' }  or  { host, port, user, password, database, source: 'parts' }  or the local MySQL { ..., source: 'default' }.
 * null when nothing usable is set (a host without a database name does not count; and in production nothing is assumed).
 */
export function databaseConnection(env = process.env) {
    const engine = databaseEngine(env);
    if (engine === 'unknown') return null;
    const url = databaseUrl(env);
    if (url) return { connectionString: url, source: 'url' };
    const host = clean(env?.DB_HOST);
    const database = clean(env?.DB_NAME);
    const port = Number(clean(env?.DB_PORT));
    const asked = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'].some(name => clean(env?.[name]) !== '');
    const common = {
        port: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORTS[engine],
        password: typeof env?.DB_PASSWORD === 'string' && env.DB_PASSWORD !== '' ? env.DB_PASSWORD : undefined
    };
    if (engine === 'mysql') {
        // MySQL has local defaults for every part, so a partly written connection still works (DB_HOST=db.example.com alone needs a database name in production).
        if (!asked) {
            if (isProduction(env) || env?.__named) return null; // a second connection never falls back to the local default: it would silently be the main database
            return { host: LOCAL_MYSQL_DEFAULTS.host, port: LOCAL_MYSQL_DEFAULTS.port, user: LOCAL_MYSQL_DEFAULTS.user, password: undefined, database: LOCAL_MYSQL_DEFAULTS.database, source: 'default' };
        }
        if ((isProduction(env) || env?.__named) && (!host || !database)) return null;
        return { host: host || LOCAL_MYSQL_DEFAULTS.host, ...common, user: clean(env?.DB_USER) || LOCAL_MYSQL_DEFAULTS.user, database: database || LOCAL_MYSQL_DEFAULTS.database, source: 'parts' };
    }
    if (!host || !database) return null;
    return { host, ...common, user: clean(env?.DB_USER) || 'postgres', database, source: 'parts' };
}

/** The settings of another named connection, read from DB_<NAME>_* as if they were the main DB_* names. Never falls back to the main connection or to SUPABASE_*. */
export function namedEnv(env = process.env, name = 'main') {
    if (!name || name === 'main') return env;
    const key = String(name).toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    const view = { NODE_ENV: env?.NODE_ENV, VERCEL: env?.VERCEL, DB_QUERY_TIMEOUT_MS: env?.DB_QUERY_TIMEOUT_MS };
    const map = { DB_ENGINE: 'ENGINE', DATABASE_URL: 'URL', DB_HOST: 'HOST', DB_PORT: 'PORT', DB_USER: 'USER', DB_PASSWORD: 'PASSWORD', DB_NAME: 'NAME', DB_SSL: 'SSL', DB_CA_CERT: 'CA_CERT', DB_CA_CERT_FILE: 'CA_CERT_FILE', DB_POOL_MAX: 'POOL_MAX' };
    for (const [target, suffix] of Object.entries(map)) {
        const value = env?.[`DB_${key}_${suffix}`];
        if (value !== undefined) view[target] = value;
    }
    // A named connection that sets nothing but its name is not configured (no local defaults for a second database).
    view.__named = key;
    return view;
}

/** The names of the connections: 'main' and every name in DB_CONNECTIONS (comma separated). */
export function connectionNames(env = process.env) {
    const extra = clean(env?.DB_CONNECTIONS).split(',').map(name => name.trim().toLowerCase()).filter(name => /^[a-z][a-z0-9_-]{0,30}$/.test(name) && name !== 'main');
    return ['main', ...new Set(extra)];
}

/** True when a named (not main) connection has any setting of its own. */
export function namedConnectionConfigured(env = process.env, name = 'main') {
    if (!name || name === 'main') return isDatabaseConfigured(env);
    const view = namedEnv(env, name);
    return ['DB_ENGINE', 'DATABASE_URL', 'DB_HOST', 'DB_NAME'].some(key => clean(view[key]) !== '') && databaseConnection(view) !== null;
}

/** True when there is a connection to open: written in the settings, or the local MySQL a fresh development installation uses. */
export const isDatabaseConfigured = (env = process.env) => databaseConnection(env) !== null;

/** True when the connection is written down (a URL or the parts), not just the built-in local MySQL. */
export const isDatabaseWritten = (env = process.env) => {
    const connection = databaseConnection(env);
    return connection !== null && connection.source !== 'default';
};

/** The host of a connection ('' when unknown). A unix-socket folder comes back as the path. */
export function connectionHost(connection) {
    if (!connection) return '';
    if (connection.host) return String(connection.host);
    try {
        const url = new URL(connection.connectionString);
        return decodeURIComponent(url.hostname || '').replace(/^\[|\]$/g, '') || (url.searchParams.get('host') || '');
    } catch {
        return '';
    }
}

/** localhost, 127.x.x.x, ::1 or a unix-socket path: the database is on this computer. */
export function isLocalHost(host) {
    const text = String(host || '').trim().toLowerCase();
    if (!text) return false;
    return text.startsWith('/') || text === 'localhost' || text === '::1' || /^127(\.\d{1,3}){3}$/.test(text);
}

/** What the driver gets as `ssl`: false for a database on this computer (unless DB_SSL=on), otherwise a verified TLS connection. */
export function databaseSsl(connection, env = process.env) {
    const mode = clean(env?.DB_SSL).toLowerCase();
    if (mode === 'on') return { rejectUnauthorized: true };
    if (isLocalHost(connectionHost(connection))) return false;
    // DB_SSL=off for a database on another computer is only honoured outside production (a private test network).
    if (env?.NODE_ENV !== 'production' && mode === 'off') return false;
    return { rejectUnauthorized: true };
}

/** A private string made of the connection (used only to derive a fallback hash secret; never shown). */
export function databaseIdentity(env = process.env) {
    const connection = databaseConnection(env);
    // The built-in local MySQL (no settings written) says nothing private, so it must not seed a secret.
    if (!connection || connection.source === 'default') return '';
    return connection.connectionString || [connection.host, connection.port, connection.user, connection.password || '', connection.database].join('|');
}

// Turns whatever was pasted into a dashboard (real new lines, literal \\n, one long line with spaces, base64 only,
// or wrapped in quotes) into a clean PEM text that Node's TLS accepts. Returns '' when no certificate is found.
export function normalizeCaCertificate(value) {
    if (typeof value !== 'string') return '';
    const text = value.trim().replace(/^["']|["']$/g, '').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r/g, '');
    const blocks = [...text.matchAll(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g)].map(match => match[1]);
    const bodies = blocks.length ? blocks : (/^[A-Za-z0-9+/=\s]{100,}$/.test(text) ? [text] : []);
    return bodies
        .map(body => body.replace(/\s+/g, ''))
        .filter(body => /^[A-Za-z0-9+/]+={0,2}$/.test(body) && body.length > 100)
        .map(body => `-----BEGIN CERTIFICATE-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`)
        .join('');
}

// How long one query may take before the caller gives up, so a slow query fails fast (the visitor sees the themed error page
// with a request id) instead of the page hanging. DB_QUERY_TIMEOUT_MS: default 15000, kept between 1000 and 120000.
// This is a CLIENT side limit on purpose: a server side `statement_timeout` is a start-up parameter that a transaction pooler may refuse.
export function dbTimeouts(env = process.env) {
    const asked = Number(env.DB_QUERY_TIMEOUT_MS);
    const query = Number.isFinite(asked) && asked > 0 ? Math.min(Math.max(Math.round(asked), 1000), 120000) : 15000;
    return { query_timeout: query, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000 };
}

/** The pool size: DB_POOL_MAX, 1 to 20, default 3 (small on serverless hosts, where every instance opens its own pool). */
export const poolMax = (env = process.env) => Math.min(Math.max(Number(env?.DB_POOL_MAX) || 3, 1), 20);

/** What may be shown about the connection (no password, no URL): engine, host, port, database name, whether TLS is used. */
export function describeConnection(env = process.env) {
    const connection = databaseConnection(env);
    if (!connection) return { engine: databaseEngine(env), configured: false };
    let host = connection.host || ''; let port = connection.port || null; let database = connection.database || '';
    if (connection.connectionString) {
        try { const url = new URL(connection.connectionString); host = decodeURIComponent(url.hostname); port = Number(url.port) || DEFAULT_PORTS[databaseEngine(env) === 'mysql' ? 'mysql' : 'postgres']; database = decodeURIComponent(url.pathname.replace(/^\//, '')); } catch { /* unreadable: show nothing */ }
    }
    return { engine: databaseEngine(env), configured: true, source: connection.source, host, port, database, tls: databaseSsl(connection, env) !== false };
}
