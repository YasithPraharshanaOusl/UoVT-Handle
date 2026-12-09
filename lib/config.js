// One place that reads and checks environment variables when the server starts.
// A problem is printed once, clearly, at startup instead of showing up later as a confusing page error.
//
// REQUIRED variables are needed for the site to work. OPTIONAL variables switch a feature on when present;
// when they are missing the feature is simply off and the site keeps working (e.g. no SMTP = no e-mail).

import { normalizeCaCertificate, namedConnectionConfigured } from '../database/config/settings.js';
import { supportChatBackend, supportChatChoice, supportChatConnection, mongoUrlSet } from './support-chat-config.js';
import { databaseEngine, ignoredDatabaseUrl, databaseConnection, databaseCaCert, databaseCaCertFile, isDatabaseConfigured, connectionHost, isLocalHost, hostNeedsOwnCa, isSessionPoolerPort, isDbSettingSet } from './db-env.js';

export const APP_NAME = 'University Learning Links Management Space';
export const APP_SHORT_NAME = 'ULLMS';

export const REQUIRED_ENV = [
    ['DATABASE_URL', 'Database connection string (mysql://... or postgresql://...; SUPABASE_DB_CONNECTION_STRING also works for PostgreSQL), or set DB_HOST and DB_NAME instead. On a pooled PostgreSQL host use the transaction pooler, port 6543, on Vercel.'],
    ['ADMIN_USERNAME', 'Admin console username'],
    ['ADMIN_PASSWORD', 'Admin console password (12+ characters)']
];

export const OPTIONAL_ENV = [
    ['MONGODB_CONNECTION_STRING', 'MongoDB connection string (mongodb+srv://...). Optional: when it is set the support chat is stored in MongoDB, otherwise in the main database.'],
    ['MONGODB_DB_NAME', 'MongoDB database name for the support chat (default ullms_support)'],
    ['MONGODB_POOL_MAX', 'MongoDB connections per server instance (default 3)'],
    ['MONGODB_STORAGE_LIMIT_MB', 'MongoDB storage limit in MB for the usage gauge (default 512)'],
    ['SUPPORT_CHAT_DB', 'Where the support chat is stored: mongodb or database (empty = MongoDB when its connection string is set, otherwise the main database)'],
    ['SUPPORT_CHAT_CONNECTION', 'When the chat is stored in a database: the name of the connection that holds its tables (default main, the app database)'],
    ['UPSTASH_REDIS_REST_URL', 'Shared rate-limit / cache storage (Upstash)'],
    ['UPSTASH_REDIS_REST_TOKEN', 'Token for the Upstash URL'],
    ['DEV_USERNAME', 'Developer console username'],
    ['DEV_PASSWORD', 'Developer console password (12+ characters)'],
    ['DEV_VERIFY_TOKEN', 'Developer private verification token (16+ characters)'],
    ['DEV_EMAIL', 'Developer e-mail for sign-in codes and alerts (needs SMTP)'],
    ['SMTP_HOST', 'E-mail: SMTP server'],
    ['SMTP_PORT', 'E-mail: SMTP port (587 or 465)'],
    ['SMTP_USER', 'E-mail: SMTP user'],
    ['SMTP_PASSWORD', 'E-mail: SMTP password (SMTP_PASS also works)'],
    ['SMTP_FROM', 'E-mail: sender address'],
    ['APP_BASE_URL', 'Public https URL, used in e-mail links'],
    ['DB_POOL_MAX', 'Connections per server instance (default 3)'],
    ['DB_QUERY_TIMEOUT_MS', 'Longest one database query may take before the page gives up, in milliseconds (default 15000, 1000 to 120000)'],
    ['SECURITY_HASH_SECRET', 'Extra secret for hashing device ids'],
    ['SENTRY_DSN', 'Error reporting (future)'],
    ['DB_ENGINE', 'Database engine: mysql (MySQL or MariaDB, the default) or postgres (PostgreSQL, Supabase). Without it a postgresql:// URL selects PostgreSQL.'],
    ['DB_HOST', 'Database on your own computer or VPS: host (127.0.0.1, localhost or a socket folder) instead of DATABASE_URL; needs DB_NAME'],
    ['DB_PORT', 'Database port when DB_HOST is used (default 3306 for MySQL, 5432 for PostgreSQL)'],
    ['DB_USER', 'Database user when DB_HOST is used (default root for MySQL, postgres for PostgreSQL)'],
    ['DB_PASSWORD', 'Database password when DB_HOST is used'],
    ['DB_NAME', 'Database name when DB_HOST is used'],
    ['DB_SSL', 'on = force TLS (also for a database on this computer); off = no TLS on a private test network (ignored in production, except on this computer where TLS is off by itself)'],
    ['DB_CA_CERT', 'Database CA certificate text, only if the host uses its own CA (paste the whole -----BEGIN CERTIFICATE----- block). SUPABASE_DB_CA_CERT also works.'],
    ['DB_CA_CERT_FILE', 'Optional local path to the database CA certificate file (SUPABASE_DB_CA_CERT_FILE also works).'],
    ['DB_PLAN', 'Database plan for the size gauge: free, pro, team or custom (SUPABASE_PLAN also works)'],
    ['DB_LIMIT_MB', 'Database size limit in MB when DB_PLAN is custom (SUPABASE_DB_LIMIT_MB also works)'],
    ['HOME_EMAIL_DOMAIN', 'E-mail domain of the home university (for example university.edu); switches on the sign-up address suggestion'],
    ['CONTACT_EMAIL', 'Fallback contact e-mail until the admin sets one in Admin > Site pages'],
    ['CRON_SECRET', 'Secret used by the scheduled database backup route']
];

// The certificate cleaner moved into the database module; it is re-exported here for the callers that import it from config.
export { normalizeCaCertificate };

// Environment variable names sometimes arrive with stray spaces ("SUPABASE_HOST = value" pasted into a
// dashboard). Return a copy of the environment with trimmed names and values so the rest of the code never sees them.
export function cleanEnv(env = process.env) {
    const cleaned = {};
    for (const [key, value] of Object.entries(env)) {
        const name = key.trim();
        cleaned[name] = typeof value === 'string' ? value.trim() : value;
    }
    return cleaned;
}

// Fix the names and values inside process.env itself once at startup.
export function normalizeProcessEnv() {
    for (const [key, value] of Object.entries(process.env)) {
        const name = key.trim();
        const trimmed = typeof value === 'string' ? value.trim() : value;
        if (name !== key) { delete process.env[key]; process.env[name] = trimmed; }
        else if (trimmed !== value) process.env[name] = trimmed;
    }
}

export function isMailConfigured(env = process.env) {
    return Boolean(env.SMTP_HOST && env.SMTP_USER && (env.SMTP_PASSWORD || env.SMTP_PASS) && (env.SMTP_FROM || env.SMTP_USER));
}

// Which features are on, based only on what is set. Names only - never values.
export function featureStatus(env = process.env) {
    return {
        database: isDatabaseConfigured(env),
        adminLogin: Boolean(env.ADMIN_USERNAME && env.ADMIN_PASSWORD),
        developerLogin: Boolean(env.DEV_USERNAME && env.DEV_PASSWORD && env.DEV_VERIFY_TOKEN),
        redis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
        // The chat store is ready: MongoDB has its connection string, or the database that holds the chat tables is set up.
        supportChatDatabase: supportChatBackend(env) === 'mongodb' ? mongoUrlSet(env) : (supportChatConnection(env) === 'main' ? isDatabaseConfigured(env) : namedConnectionConfigured(env, supportChatConnection(env))),
        supportChatStore: supportChatBackend(env),
        mail: isMailConfigured(env),
        developerEmailCode: Boolean(env.DEV_EMAIL) && isMailConfigured(env)
    };
}

// Names and set/unset state of every known variable. Values are never included.
export function envReport(env = process.env) {
    const row = ([name, purpose], required) => ({ name, purpose, required, set: isDbSettingSet(name, env) });
    return [...REQUIRED_ENV.map(item => row(item, true)), ...OPTIONAL_ENV.map(item => row(item, false))];
}

export function checkConfig(env = process.env) {
    const warnings = [];
    if (databaseEngine(env) === 'unknown') warnings.push('DB_ENGINE must be mysql or postgres.');
    if (ignoredDatabaseUrl(env)) warnings.push(`DATABASE_URL points to the other database engine than DB_ENGINE=${databaseEngine(env)}, so it is ignored. Remove it or change DB_ENGINE.`);
    const connectionInfo = databaseConnection(env);
    const connection = connectionInfo?.connectionString || '';
    if (connectionInfo?.source === 'default') {
        warnings.push('No database is configured, so the app uses the MySQL / MariaDB on this computer (127.0.0.1:3306, user root, database ullms). That is only for development: set DATABASE_URL, or DB_HOST and DB_NAME, for anything else.');
    } else if (!connectionInfo) {
        warnings.push(env.DB_HOST && !env.DB_NAME
            ? 'DB_HOST is set but DB_NAME is missing. Set DB_NAME (and DB_USER, DB_PASSWORD), or use DATABASE_URL.'
            : 'No database connection (set DATABASE_URL, or DB_HOST and DB_NAME). Student accounts will not work.');
    } else if (connectionInfo.source === 'url' && (env.DB_HOST || env.DB_NAME)) {
        warnings.push('DATABASE_URL is set, so DB_HOST / DB_NAME are ignored. Remove one of the two ways.');
    } else if (isSessionPoolerPort(connection) && env.VERCEL) {
        warnings.push('The database pooler is on port 5432. On Vercel use the transaction pooler (port 6543) to keep the server fast.');
    }
    if (supportChatChoice(env) === 'unknown') warnings.push(`SUPPORT_CHAT_DB is "${String(env.SUPPORT_CHAT_DB).trim().slice(0, 30)}", which is not understood. Use mongodb or database (the app chose ${supportChatBackend(env)} for now).`);
    if (supportChatChoice(env) === 'mongodb' && !mongoUrlSet(env)) warnings.push('SUPPORT_CHAT_DB is mongodb but MONGODB_CONNECTION_STRING is not set, so the support chat will not work. Add the connection string, or set SUPPORT_CHAT_DB=database to keep the chat in the main database.');
    if (supportChatBackend(env) === 'database' && supportChatConnection(env) !== 'main' && !namedConnectionConfigured(env, supportChatConnection(env))) {
        warnings.push(`SUPPORT_CHAT_CONNECTION is "${supportChatConnection(env)}", but that connection is not configured (list it in DB_CONNECTIONS and set its DB_${supportChatConnection(env).toUpperCase()}_URL, or its _HOST and _NAME).`);
    }
    if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD) warnings.push('ADMIN_USERNAME / ADMIN_PASSWORD are not set. Nobody can sign in to /team/admin.');
    else if (env.ADMIN_PASSWORD.length < 12) warnings.push('ADMIN_PASSWORD is shorter than 12 characters.');
    if (env.DEV_PASSWORD && env.ADMIN_PASSWORD && env.DEV_PASSWORD === env.ADMIN_PASSWORD) warnings.push('DEV_PASSWORD must differ from ADMIN_PASSWORD.');
    const caText = databaseCaCert(env);
    const caValue = caText || databaseCaCertFile(env);
    if (connection && hostNeedsOwnCa(connection) && !caValue) {
        warnings.push('DB_CA_CERT is not set (DB_CA_CERT_FILE may also be used). This host signs its certificate with its own CA: add the database CA certificate for verified TLS.');
    } else if (caText && !normalizeCaCertificate(caText)) {
        warnings.push('DB_CA_CERT is set but does not contain a readable certificate. Paste the whole -----BEGIN CERTIFICATE----- ... -----END CERTIFICATE----- block.');
    }
    if (connectionInfo && String(env.DB_SSL || '').toLowerCase() === 'off' && env.NODE_ENV === 'production' && !isLocalHost(connectionHost(connectionInfo))) {
        warnings.push('DB_SSL=off is ignored in production for a database on another computer; the connection stays encrypted.');
    }
    if (env.SUPABASE_ANON_KEY) warnings.push('SUPABASE_ANON_KEY is set but this app never uses it. Remove it from the environment.');

    const smtpKeys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_FROM'].filter(name => env[name]).length + (env.SMTP_PASSWORD || env.SMTP_PASS ? 1 : 0);
    if (smtpKeys > 0 && !isMailConfigured(env)) {
        warnings.push('E-mail is partly configured (SMTP_HOST, SMTP_USER, SMTP_PASSWORD are all needed). E-mail stays OFF; sign-ups fall back to admin approval.');
    }
    if (isMailConfigured(env) && env.VERCEL && !env.APP_BASE_URL) warnings.push('APP_BASE_URL is not set, so e-mail links will use the Vercel preview URL.');
    if (env.DEV_EMAIL && !isMailConfigured(env)) warnings.push('DEV_EMAIL is set but SMTP is not configured. Developer sign-in will use the verification token only.');
    if ((env.DEV_USERNAME || env.DEV_PASSWORD || env.DEV_VERIFY_TOKEN)
        && !(env.DEV_USERNAME && env.DEV_PASSWORD && env.DEV_VERIFY_TOKEN)) {
        warnings.push('Developer console needs DEV_USERNAME, DEV_PASSWORD and DEV_VERIFY_TOKEN together; it stays locked until all three are set.');
    }
    if (Boolean(env.UPSTASH_REDIS_REST_URL) !== Boolean(env.UPSTASH_REDIS_REST_TOKEN)) {
        warnings.push('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set to use Redis.');
    }
    return warnings;
}
