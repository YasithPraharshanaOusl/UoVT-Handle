// The settings file `ullms.conf`: one readable place that says WHICH databases the site uses and how to reach them.
// It only fills in environment variables (the same names the code has always read), so nothing else in the code changes:
//   real environment variables (the host's dashboard)  >  ullms.conf  >  .env.local  >  .env
// Where it is looked for: the path in ULLMS_CONF, else ./ullms.conf next to server.js, else /etc/ullms/ullms.conf.
//
// Format (INI style):
//   # a whole-line comment (also ;)   -- a # inside a value is part of the value, so passwords may contain it
//   [database]
//   url = postgresql://user:password@host:5432/dbname      (or host / port / user / password / name for a database on this computer)
//   ca_cert = """                                          (a value over several lines sits between """ and """)
//   -----BEGIN CERTIFICATE----- ...
//   """
//   Any real environment name in capitals (DATABASE_URL = ...) may be written in any section and is passed straight through.
// Pure parsing here; applying it to process.env is applyConf().
import { existsSync, readFileSync, statSync } from 'node:fs';

/** section -> key -> environment name. A lower-case key not in this table is reported, never ignored silently. */
export const CONF_KEYS = Object.freeze({
    database: Object.freeze({
        engine: 'DB_ENGINE', url: 'DATABASE_URL', host: 'DB_HOST', port: 'DB_PORT', user: 'DB_USER', password: 'DB_PASSWORD', name: 'DB_NAME',
        ssl: 'DB_SSL', ca_cert: 'DB_CA_CERT', ca_cert_file: 'DB_CA_CERT_FILE', plan: 'DB_PLAN', limit_mb: 'DB_LIMIT_MB',
        pool_max: 'DB_POOL_MAX', query_timeout_ms: 'DB_QUERY_TIMEOUT_MS', auto_setup: 'DB_AUTO_SETUP'
    }),
    support_chat: Object.freeze({
        store: 'SUPPORT_CHAT_DB', connection: 'SUPPORT_CHAT_CONNECTION', mongodb_url: 'MONGODB_CONNECTION_STRING', mongodb_name: 'MONGODB_DB_NAME',
        mongodb_pool_max: 'MONGODB_POOL_MAX', mongodb_limit_mb: 'MONGODB_STORAGE_LIMIT_MB'
    }),
    cache: Object.freeze({ redis_rest_url: 'UPSTASH_REDIS_REST_URL', redis_rest_token: 'UPSTASH_REDIS_REST_TOKEN' }),
    admin: Object.freeze({ username: 'ADMIN_USERNAME', password: 'ADMIN_PASSWORD' }),
    developer: Object.freeze({ username: 'DEV_USERNAME', password: 'DEV_PASSWORD', verify_token: 'DEV_VERIFY_TOKEN', email: 'DEV_EMAIL' }),
    mail: Object.freeze({ host: 'SMTP_HOST', port: 'SMTP_PORT', user: 'SMTP_USER', password: 'SMTP_PASSWORD', from: 'SMTP_FROM' }),
    site: Object.freeze({
        base_url: 'APP_BASE_URL', public_base_url: 'PUBLIC_BASE_URL', contact_email: 'CONTACT_EMAIL', home_email_domain: 'HOME_EMAIL_DOMAIN',
        cron_secret: 'CRON_SECRET', scheduler: 'SCHEDULER', hash_secret: 'SECURITY_HASH_SECRET', sentry_dsn: 'SENTRY_DSN'
    })
});

const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
const normalizeKey = key => String(key).trim().toLowerCase().replace(/[\s-]+/g, '_');

function unquote(value) {
    const text = value.trim();
    if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))) return text.slice(1, -1);
    return text;
}

/**
 * Reads the text of a conf file. Returns { values: { ENV_NAME: 'value' }, problems: [{ line, message }] }.
 * An empty value is skipped (the setting stays unset). The same setting twice: the later line wins.
 */
export function parseConf(text) {
    const values = {}; const problems = [];
    const lines = String(text ?? '').replace(/^﻿/, '').split(/\r?\n/);
    let section = '';
    for (let i = 0; i < lines.length; i += 1) {
        const lineNo = i + 1;
        const line = lines[i].trim();
        if (!line || line.startsWith('#') || line.startsWith(';')) continue;
        const header = /^\[([A-Za-z0-9_ -]+)\]$/.exec(line);
        if (header) { section = normalizeKey(header[1]); continue; }
        const equals = line.indexOf('=');
        if (equals < 1) { problems.push({ line: lineNo, message: 'Expected "name = value".' }); continue; }
        const rawKey = line.slice(0, equals).trim();
        let value = line.slice(equals + 1).trim();
        if (value.startsWith('"""')) {
            const rest = value.slice(3);
            const closeSame = rest.indexOf('"""');
            if (closeSame >= 0) value = rest.slice(0, closeSame);
            else {
                const body = [rest]; let closed = false;
                for (i += 1; i < lines.length; i += 1) {
                    const at = lines[i].indexOf('"""');
                    if (at >= 0) { body.push(lines[i].slice(0, at)); closed = true; break; }
                    body.push(lines[i]);
                }
                if (!closed) { problems.push({ line: lineNo, message: 'A """ block is never closed.' }); break; }
                value = body.join('\n');
            }
            value = value.replace(/^\n+|\n+$/g, '');
        } else value = unquote(value);
        let name = '';
        if (ENV_NAME.test(rawKey)) name = rawKey;
        else {
            const key = normalizeKey(rawKey);
            if (!section) { problems.push({ line: lineNo, message: `"${rawKey}" is outside a [section].` }); continue; }
            name = CONF_KEYS[section]?.[key] || '';
            if (!name) { problems.push({ line: lineNo, message: `Unknown setting "${section}.${key}".` }); continue; }
        }
        if (value === '') { delete values[name]; continue; }
        values[name] = value;
    }
    return { values, problems };
}

/** The conf file to use: ULLMS_CONF, then <root>/ullms.conf, then /etc/ullms/ullms.conf. '' when there is none. */
export function findConfFile(root, env = process.env) {
    const candidates = [env.ULLMS_CONF, root ? `${String(root).replace(/[\\/]+$/, '')}/ullms.conf` : '', '/etc/ullms/ullms.conf'].filter(Boolean);
    return candidates.find(file => { try { return existsSync(file) && statSync(file).isFile(); } catch { return false; } }) || '';
}

/** Puts the values into `env` where a name is not set yet (a real environment variable always wins). Returns the names that were set. */
export function applyConf(values, env = process.env) {
    const applied = [];
    for (const [name, value] of Object.entries(values)) {
        if (env[name] === undefined) { env[name] = value; applied.push(name); }
    }
    return applied;
}

/**
 * Finds, reads and applies the conf file. Prints only names and counts (never a value). Returns { file, applied, problems, loose }.
 * `loose` = the file can be read by every user of the computer (POSIX only): the page of secrets should be private.
 */
export function loadConfFile({ root, env = process.env, log = console } = {}) {
    const file = findConfFile(root, env);
    if (!file) return { file: '', applied: [], problems: [], loose: false };
    let text;
    try { text = readFileSync(file, 'utf8'); } catch (error) {
        log.warn?.(`[config] Could not read ${file}: ${error.code || error.message}`);
        return { file, applied: [], problems: [], loose: false };
    }
    const { values, problems } = parseConf(text);
    const applied = applyConf(values, env);
    let loose = false;
    try { loose = process.platform !== 'win32' && (statSync(file).mode & 0o004) !== 0; } catch { /* unknown: say nothing */ }
    for (const problem of problems) log.warn?.(`[config] ${file} line ${problem.line}: ${problem.message}`);
    if (loose) log.warn?.(`[config] ${file} can be read by every user of this computer. Run: chmod 600 ${file}`);
    return { file, applied, problems, loose };
}
