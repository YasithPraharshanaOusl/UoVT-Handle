// Rules for the developer console's SQL box. Pure functions only (no database) so they are easy to test.
//
// The console is READ-ONLY by design:
//   1. only one SELECT / WITH / EXPLAIN / SHOW statement is accepted,
//   2. dangerous keywords and functions are refused,
//   3. the statement runs inside a READ ONLY transaction with a timeout (the database itself refuses writes),
//   4. secret-looking columns (password hashes, tokens ...) are hidden in the result,
//   5. tables that only hold login secrets cannot be queried at all.

export const HIDDEN_TABLES = [
    'portal_sessions',
    'portal_email_verifications',
    'portal_password_resets',
    'portal_developer_login_challenges',
    'portal_auth_throttles'
];

const FORBIDDEN_WORDS = [
    'insert', 'update', 'delete', 'drop', 'alter', 'create', 'truncate', 'grant', 'revoke', 'copy', 'call', 'do',
    'execute', 'vacuum', 'analyze', 'reindex', 'cluster', 'lock', 'listen', 'notify', 'set', 'reset', 'begin',
    'commit', 'rollback', 'savepoint', 'into', 'comment', 'security', 'refresh', 'prepare', 'deallocate'
];
const FORBIDDEN_FUNCTIONS = [
    'pg_sleep', 'pg_read_file', 'pg_read_binary_file', 'pg_ls_dir', 'pg_stat_file', 'lo_import', 'lo_export',
    'dblink', 'pg_terminate_backend', 'pg_cancel_backend', 'pg_reload_conf', 'set_config', 'pg_advisory_lock',
    'current_setting', 'pg_logical_emit_message',
    'sleep', 'benchmark', 'load_file', 'get_lock', 'release_lock', 'release_all_locks', 'is_free_lock', 'is_used_lock' // MySQL / MariaDB
];

export const MAX_QUERY_LENGTH = 5000;
export const MAX_ROWS = 500;

// Replace quoted text with blanks so keywords inside strings/identifiers do not trigger the checks.
function stripQuoted(sql) {
    return sql
        .replace(/--[^\n]*/g, ' ')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/'(?:[^']|'')*'/g, "''")
        .replace(/\$\$[\s\S]*?\$\$/g, "''")
        .replace(/"(?:[^"]|"")*"/g, match => '"' + match.slice(1, -1).replace(/[^A-Za-z0-9_]/g, '_') + '"');
}

// Returns { ok: true, sql, kind } or { ok: false, error }.
export function validateQuery(input) {
    if (typeof input !== 'string') return { ok: false, error: 'Write a query first.' };
    let sql = input.trim();
    if (!sql) return { ok: false, error: 'Write a query first.' };
    if (sql.length > MAX_QUERY_LENGTH) return { ok: false, error: `Queries are limited to ${MAX_QUERY_LENGTH} characters.` };
    if (/\0/.test(sql)) return { ok: false, error: 'Invalid character in the query.' };

    // MySQL / MariaDB run the text of /*! ... */ and /*M! ... */ as SQL; the checks below would not see it.
    if (/\/\*\s*(?:m?!|\+)/i.test(sql)) return { ok: false, error: 'Executable comments (/*! ... */) are not allowed in the console.' };
    sql = sql.replace(/;+\s*$/, '');
    const bare = stripQuoted(sql);
    if (bare.includes(';')) return { ok: false, error: 'Only one statement at a time (remove the extra semicolon).' };

    const first = (bare.match(/^\s*\(?\s*([a-z]+)/i) || [])[1]?.toLowerCase();
    if (!['select', 'with', 'explain', 'show'].includes(first)) {
        return { ok: false, error: 'Read-only console: start with SELECT, WITH, EXPLAIN or SHOW.' };
    }
    const words = bare.toLowerCase().match(/[a-z_][a-z0-9_]*/g) || [];
    const badWord = words.find(word => FORBIDDEN_WORDS.includes(word));
    if (badWord) return { ok: false, error: `"${badWord.toUpperCase()}" is not allowed. This console is read-only.` };
    const badFunction = words.find(word => FORBIDDEN_FUNCTIONS.includes(word));
    if (badFunction) return { ok: false, error: `The function ${badFunction} is not allowed.` };
    // Secret columns may not be named at all (an alias such as "AS x" would otherwise dodge the output masking).
    // SELECT * is still fine: those columns come back under their real names and are hidden below.
    const secretName = words.find(word => isSecretColumn(word) && !SAFE_WORDS.has(word));
    if (secretName) return { ok: false, error: `The column "${secretName}" holds secrets and cannot be named in a query. Use SELECT * or pick other columns; secret values are always hidden.` };
    if (/\b(to_json|to_jsonb|row_to_json|json_agg|jsonb_agg|json_build_object|jsonb_build_object|to_hstore|hstore)\s*\(/i.test(bare)) {
        return { ok: false, error: 'JSON row functions are not available in this console.' };
    }
    const hidden = HIDDEN_TABLES.find(table => words.includes(table));
    if (hidden) return { ok: false, error: `The table ${hidden} holds login secrets and cannot be queried here.` };
    if (/\bpg_(catalog|shadow|authid|roles|user)\b|\binformation_schema\.(routines|parameters)\b/i.test(bare)) {
        return { ok: false, error: 'System catalogs are not available in this console. Use the table list on the right.' };
    }
    return { ok: true, sql, kind: first };
}

const SECRET_COLUMN = /(password|passwd|_salt$|^salt$|hash|token|secret|api_?key)/i;
const SAFE_WORDS = new Set(['hashtext', 'md5']); // plain functions, not columns
const SECRET_VALUE = /[0-9a-f]{32,}/i; // a long hex run is a hash or salt, whatever the column is called
export function isSecretColumn(name) {
    return SECRET_COLUMN.test(String(name || ''));
}

function maskDeep(value, depth = 0) {
    if (value === null || value === undefined) return value;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') return SECRET_VALUE.test(value) ? '[hidden]' : value;
    if (typeof value !== 'object' || depth > 6) return value;
    if (Array.isArray(value)) return value.map(item => maskDeep(item, depth + 1));
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = isSecretColumn(key) && item != null ? '[hidden]' : maskDeep(item, depth + 1);
    return out;
}

// Hides secret columns (by name AND by what the value looks like) and converts values to something JSON/HTML safe.
export function maskRows(columns, rows) {
    return rows.map(row => {
        const out = {};
        for (const column of columns) {
            const value = row[column];
            if (isSecretColumn(column) && value !== null && value !== undefined) out[column] = '[hidden]';
            else if (typeof value === 'object' && value !== null && !(value instanceof Date)) out[column] = JSON.stringify(maskDeep(value));
            else out[column] = maskDeep(value);
        }
        return out;
    });
}

// Words offered by the editor's code suggestions (tables and columns are added from the live schema).
export const SQL_KEYWORDS = [
    'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'LIKE', 'ILIKE', 'IS NULL', 'IS NOT NULL', 'BETWEEN',
    'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'AS', 'JOIN', 'LEFT JOIN', 'INNER JOIN',
    'ON', 'WITH', 'UNION', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'COUNT(*)', 'SUM()', 'AVG()', 'MIN()', 'MAX()',
    'NOW()', 'CURRENT_DATE', 'DATE_TRUNC(\'day\', )', 'COALESCE()', 'EXPLAIN', 'ASC', 'DESC'
];

// Ready-made queries shown as one-click snippets.
export const SAMPLE_QUERIES = [
    ['Students per department', 'SELECT department, COUNT(*) AS students\nFROM portal_users\nGROUP BY department\nORDER BY students DESC'],
    ['Waiting for approval', 'SELECT username, university_name, department, created_at\nFROM portal_users\nWHERE account_approved = FALSE\nORDER BY created_at DESC'],
    ['Newest sign-ups', 'SELECT username, university_name, current_semester, created_at\nFROM portal_users\nORDER BY created_at DESC\nLIMIT 20'],
    ['Table sizes', "SELECT relname AS table_name, n_live_tup AS rows\nFROM pg_stat_user_tables\nORDER BY n_live_tup DESC"],
    ['Recent security events', 'SELECT *\nFROM portal_security_events\nORDER BY created_at DESC\nLIMIT 50']
];
