// PostgreSQL -> MySQL / MariaDB: the expression level rewrites (casts, intervals, ANY(array), FILTER, IS DISTINCT FROM, functions ...).
// Every rule looks at tokens (never at raw text), so text inside string literals and quoted names is never touched.
// A construct that has no safe MySQL form throws UnsupportedSqlError: the caller then needs a hand-written MySQL query (see database/README.md).
import { stringValue } from './tokenizer.js';
import { mustQuote } from './mysql-reserved.js';
import {
    UnsupportedSqlError, word, op, str, num, isOp, isWord, isName, pairs, primaryBefore, primaryAfter, expressionBefore, expressionAfter, splitTopLevel, findTopLevel
} from './sql-tokens.js';

/** The start of a text that is really a list (an array): the rows are scanned for it after the query ran. */
export const ARRAY_MARK = '\u0001';

const CAST_TYPES = new Map([
    ['INT', 'SIGNED'], ['INTEGER', 'SIGNED'], ['INT2', 'SIGNED'], ['INT4', 'SIGNED'], ['INT8', 'SIGNED'], ['SMALLINT', 'SIGNED'], ['BIGINT', 'SIGNED'],
    ['TEXT', 'CHAR'], ['VARCHAR', 'CHAR'], ['CHAR', 'CHAR'], ['BPCHAR', 'CHAR'], ['CHARACTER', 'CHAR'], ['NAME', 'CHAR'],
    ['NUMERIC', 'DECIMAL(38,10)'], ['DECIMAL', 'DECIMAL(38,10)'],
    ['FLOAT', 'DOUBLE'], ['FLOAT4', 'DOUBLE'], ['FLOAT8', 'DOUBLE'], ['REAL', 'DOUBLE'], ['DOUBLE', 'DOUBLE'],
    ['DATE', 'DATE'], ['TIMESTAMP', 'DATETIME(6)'], ['TIMESTAMPTZ', 'DATETIME(6)'], ['TIME', 'TIME']
]);
// Casts that only tell PostgreSQL which type a value is: the value stays as it is.
const NO_OP_TYPES = new Set(['BOOLEAN', 'BOOL', 'JSON', 'JSONB']);
const TYPE_TAIL = new Set(['PRECISION', 'VARYING', 'WITH', 'WITHOUT', 'TIME', 'ZONE']);
const INTERVAL_UNITS = { SECOND: 'SECOND', SECONDS: 'SECOND', MINUTE: 'MINUTE', MINUTES: 'MINUTE', HOUR: 'HOUR', HOURS: 'HOUR', DAY: 'DAY', DAYS: 'DAY', WEEK: 'WEEK', WEEKS: 'WEEK', MONTH: 'MONTH', MONTHS: 'MONTH', YEAR: 'YEAR', YEARS: 'YEAR' };
/** True when the tokens are one bracket group "( ... )" from the first token to the last. */
function wrapped(tokens) {
    if (!isOp(tokens[0], '(') || !isOp(tokens[tokens.length - 1], ')')) return false;
    let depth = 0;
    for (let i = 0; i < tokens.length; i++) {
        if (isOp(tokens[i], '(')) depth++;
        else if (isOp(tokens[i], ')') && --depth === 0 && i < tokens.length - 1) return false;
    }
    return true;
}
const isSimpleValue = tokens => tokens.length === 1 && ['param', 'string', 'number'].includes(tokens[0].t) || (tokens.length === 1 && isWord(tokens[0], 'NULL'));

/** 1. Small token-for-token changes: public. prefix, ILIKE, quoted names, U&'...' text, ~ regex, BTRIM, current_database(). */
export function simpleRewrites(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (isWord(token, 'PUBLIC') && isOp(tokens[i + 1], '.') && !isOp(tokens[i - 1], '.')) { i += 1; continue; }
        if (token.t === 'word') {
            if (token.u === 'ILIKE') { out.push(word('LIKE')); continue; }
            if (token.u === 'BTRIM') { out.push(word('TRIM')); continue; }
            if (token.u === 'CURRENT_DATABASE' && isOp(tokens[i + 1], '(')) { out.push(word('DATABASE')); continue; }
            if (token.u === 'LENGTH' && isOp(tokens[i + 1], '(')) { out.push(word('CHAR_LENGTH')); continue; }
            if (token.u === 'JSONB_BUILD_OBJECT' || token.u === 'JSON_BUILD_OBJECT') { out.push(word('JSON_OBJECT')); continue; }
            if (mustQuote(token.u, isOp(tokens[i + 1], '('))) { out.push({ t: 'qident', v: `\`${token.v}\``, name: token.v }); continue; }
            out.push(token); continue;
        }
        if (token.t === 'qident') {
            const name = token.v[0] === '"' ? token.v.slice(1, -1).replace(/""/g, '"') : token.v.slice(1, -1).replace(/``/g, '`');
            out.push({ t: 'qident', v: `\`${name.replace(/`/g, '``')}\``, name });
            continue;
        }
        if (token.t === 'string') {
            if (token.mysql) { out.push(token); continue; }
            out.push(str(stringValue(token)));
            continue;
        }
        if (isOp(token, '!~', '!~*')) { out.push(word('NOT'), word('REGEXP')); continue; }
        if (isOp(token, '~', '~*')) { out.push(word('REGEXP')); continue; }
        out.push(token);
    }
    return out;
}

/** 2. expr::type  ->  CAST(expr AS type)  (or just expr when the cast only names a type). */
export function castRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 500; guard++) {
        const at = S.findIndex(token => isOp(token, '::'));
        if (at === -1) return S;
        const pair = pairs(S);
        const start = primaryBefore(S, at - 1, pair);
        let j = at + 1;
        if (!isWord(S[j])) throw new UnsupportedSqlError('a cast needs a type name', sqlForMessages);
        const names = [S[j].u];
        j += 1;
        if (isOp(S[j], '(')) j = pair.get(j) + 1;
        while (isWord(S[j]) && TYPE_TAIL.has(S[j].u)) { names.push(S[j].u); j += 1; }
        let isArray = false;
        while (isOp(S[j], '[') && isOp(S[j + 1], ']')) { isArray = true; j += 2; }
        const operand = S.slice(start, at);
        const type = names[0] === 'DOUBLE' ? 'DOUBLE' : names[0];
        let replacement;
        if (isArray || NO_OP_TYPES.has(type) || isSimpleValue(operand)) replacement = operand;
        else if (CAST_TYPES.has(type)) replacement = [word('CAST'), op('('), ...operand, word('AS'), word(CAST_TYPES.get(type)), op(')')];
        else throw new UnsupportedSqlError(`the cast to ${names.join(' ')} has no MySQL form`, sqlForMessages);
        S = [...S.slice(0, start), ...replacement, ...S.slice(j)];
    }
    throw new UnsupportedSqlError('too many casts', sqlForMessages);
}

/** 3. INTERVAL '14 days'  ->  INTERVAL 14 DAY ;   (x * INTERVAL '1 second')  ->  INTERVAL x SECOND. */
export function intervalRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 200; guard++) {
        const at = S.findIndex((token, index) => isWord(token, 'INTERVAL') && S[index + 1]?.t === 'string' && !S[index].done);
        if (at === -1) return S;
        const text = stringValue(S[at + 1]).trim();
        const match = /^(\d+)\s+([A-Za-z]+)$/.exec(text) || /^()(\d+)$/.exec(text);
        const unit = match && INTERVAL_UNITS[String(match[2]).toUpperCase()];
        if (!match || !unit) throw new UnsupportedSqlError(`the interval '${text}' is not "<number> <unit>"`, sqlForMessages);
        const count = Number(match[1]);
        if (isOp(S[at - 1], '*')) {
            const pair = pairs(S);
            const start = primaryBefore(S, at - 2, pair);
            const operand = S.slice(start, at - 1);
            const amount = count === 1 ? operand : [op('('), ...operand, op('*'), num(count), op(')')];
            let from = start; let to = at + 2;
            if (isOp(S[start - 1], '(') && isOp(S[to], ')') && pair.get(start - 1) === to) { from -= 1; to += 1; }
            S = [...S.slice(0, from), word('INTERVAL'), ...amount, word(unit), ...S.slice(to)];
        } else {
            S = [...S.slice(0, at), word('INTERVAL'), num(count), word(unit), ...S.slice(at + 2)];
        }
    }
    throw new UnsupportedSqlError('too many intervals', sqlForMessages);
}

/** 4. x = ANY($1)  ->  x IN (<list>);  x <> ALL($1)  ->  x NOT IN (<list>). The list is filled with the array's values when the query runs. */
export function arrayRewrites(tokens, sqlForMessages = '') {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (isWord(token, 'ANY', 'ALL', 'SOME') && isOp(tokens[i + 1], '(')) {
            const previous = out[out.length - 1];
            const pair = pairs(tokens);
            const close = pair.get(i + 1);
            const inner = tokens.slice(i + 2, close);
            const negative = isWord(token, 'ALL');
            const compare = previous && previous.t === 'op' ? previous.v : '';
            const isEquals = compare === '=' && !negative;
            const isNotEquals = (compare === '<>' || compare === '!=') && negative;
            if ((!isEquals && !isNotEquals) || inner.length !== 1 || inner[0].t !== 'param') {
                throw new UnsupportedSqlError('ANY / ALL only works as  = ANY($n)  or  <> ALL($n)  with an array parameter', sqlForMessages);
            }
            out.pop();
            out.push(word(isNotEquals ? 'NOT IN' : 'IN'), op('('), { t: 'expand', v: inner[0].v, n: inner[0].n, negative: isNotEquals }, op(')'));
            i = close;
            continue;
        }
        out.push(token);
    }
    return out;
}

const TO_CHAR_PARTS = [['YYYY', '%Y'], ['YY', '%y'], ['MM', '%m'], ['DD', '%d'], ['HH24', '%H'], ['HH12', '%h'], ['HH', '%h'], ['MI', '%i'], ['SS', '%s'], ['Mon', '%b'], ['Day', '%W']];
function toCharFormat(format) {
    let out = ''; let i = 0;
    while (i < format.length) {
        const part = TO_CHAR_PARTS.find(([pg]) => format.startsWith(pg, i));
        if (part) { out += part[1]; i += part[0].length; continue; }
        out += format[i] === '%' ? '%%' : format[i]; i += 1;
    }
    return out;
}

/** 5. Function and operator differences. */
export function functionRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 400; guard++) {
        const pair = pairs(S);
        let changed = false;
        for (let i = 0; i < S.length && !changed; i++) {
            const token = S[i];
            if (isWord(token) && !token.done && isOp(S[i + 1], '(') && !isOp(S[i - 1], '.')) {
                const close = pair.get(i + 1);
                const args = splitTopLevel(S, i + 2, close - 1);
                const name = token.u;
                let replacement = null;
                if ((name === 'GREATEST' || name === 'LEAST') && args.length === 2) {
                    // PostgreSQL ignores a NULL argument, MySQL returns NULL: fall back to the other value.
                    replacement = [word('COALESCE'), op('('), { ...word(name), done: true }, op('('), ...args[0], op(','), ...args[1], op(')'), op(','), ...args[0], op(','), ...args[1], op(')')];
                } else if (name === 'EXTRACT' && isWord(args[0]?.[0], 'EPOCH') && isWord(args[0][1], 'FROM')) {
                    const inner = args[0].slice(2);
                    const body = wrapped(inner) ? inner.slice(1, -1) : inner;
                    const minus = body.findLastIndex((t, k) => isOp(t, '-') && k > 0 && k < body.length - 1);
                    if (minus > 0) {
                        replacement = [op('('), word('TIMESTAMPDIFF'), op('('), word('MICROSECOND'), op(','), ...body.slice(minus + 1), op(','), ...body.slice(0, minus), op(')'), op('/'), num(1000000), op(')')];
                    } else {
                        replacement = [word('UNIX_TIMESTAMP'), op('('), ...inner, op(')')];
                    }
                } else if (name === 'TO_CHAR' && args.length === 2 && args[1].length === 1 && args[1][0].t === 'string') {
                    const format = stringValue(args[1][0]);
                    replacement = [word('DATE_FORMAT'), op('('), ...args[0], op(','), str(toCharFormat(format)), op(')')];
                } else if (name === 'SPLIT_PART' && args.length === 3) {
                    const [text, delimiter, position] = args;
                    const count = [word('CHAR_LENGTH'), op('('), ...text, op(')'), op('-'), word('CHAR_LENGTH'), op('('), word('REPLACE'), op('('), ...text, op(','), ...delimiter, op(','), str(''), op(')'), op(')')];
                    replacement = [word('IF'), op('('), op('('), ...count, op(')'), op('>='), op('('), ...position, op('-'), num(1), op(')'), op('*'), word('CHAR_LENGTH'), op('('), ...delimiter, op(')'), op(','),
                        word('SUBSTRING_INDEX'), op('('), word('SUBSTRING_INDEX'), op('('), ...text, op(','), ...delimiter, op(','), ...position, op(')'), op(','), ...delimiter, op(','), op('-'), num(1), op(')'), op(','), str(''), op(')')];
                } else if (name === 'REGEXP_REPLACE' && args.length === 4 && args[3].length === 1 && args[3][0].t === 'string' && /^'g'$/.test(args[3][0].v)) {
                    replacement = [word('REGEXP_REPLACE'), op('('), ...args[0], op(','), ...args[1], op(','), ...args[2], op(')')];
                } else if (name === 'TO_REGCLASS' && args.length === 1 && args[0].length === 1 && args[0][0].t === 'string') {
                    const table = stringValue(args[0][0]).replace(/^public\./, '');
                    replacement = [op('('), word('SELECT'), word('MAX'), op('('), word('table_name'), op(')'), word('FROM'), word('information_schema'), op('.'), word('tables'), word('WHERE'), word('table_schema'), op('='), word('DATABASE'), op('('), op(')'), word('AND'), word('table_name'), op('='), str(table), op(')')];
                } else if (name === 'DATE_TRUNC' && args.length === 2 && args[0].length === 1 && args[0][0].t === 'string') {
                    const unit = stringValue(args[0][0]).toLowerCase();
                    const format = { year: '%Y-01-01', month: '%Y-%m-01', day: '%Y-%m-%d', hour: '%Y-%m-%d %H:00:00', minute: '%Y-%m-%d %H:%i:00' }[unit];
                    if (!format) throw new UnsupportedSqlError(`date_trunc('${unit}', ...) has no MySQL form`, sqlForMessages);
                    replacement = [word('CAST'), op('('), word('DATE_FORMAT'), op('('), ...args[1], op(','), str(format), op(')'), word('AS'), word('DATETIME'), op(')')];
                } else if (name === 'JSONB_TYPEOF' && args.length === 1) {
                    replacement = [word('LOWER'), op('('), word('JSON_TYPE'), op('('), ...args[0], op(')'), op(')')];
                } else if (name === 'MAKE_INTERVAL' && args.length === 1 && args[0].length >= 3 && isName(args[0][0]) && isOp(args[0][1], '=>')) {
                    // make_interval(hours => $1)  ->  INTERVAL ($1) HOUR   (one unit only: MySQL cannot add two intervals before the date)
                    const unit = { YEARS: 'YEAR', MONTHS: 'MONTH', WEEKS: 'WEEK', DAYS: 'DAY', HOURS: 'HOUR', MINS: 'MINUTE', SECS: 'SECOND' }[String(args[0][0].name || args[0][0].v).toUpperCase()];
                    if (!unit) throw new UnsupportedSqlError(`make_interval(${args[0][0].v} => ...) has no MySQL form`, sqlForMessages);
                    replacement = [word('INTERVAL'), op('('), ...args[0].slice(2), op(')'), word(unit)];
                } else if (name === 'ARRAY_AGG' && isOp(S[i - 1], '(') && isOp(S[close + 1], ')') && isOp(S[close + 2], '[') && S[close + 3]?.v === '1' && isOp(S[close + 4], ']') && pair.get(i - 1) === close + 1) {
                    // (ARRAY_AGG(x ORDER BY o))[1]  ->  the first value: the text before the first separator (U+001F) of the ordered list
                    const inner = S.slice(i + 2, close);
                    const orderAt = findTopLevel(inner, token => isWord(token, 'ORDER'));
                    const value = orderAt === -1 ? inner : inner.slice(0, orderAt);
                    const order = orderAt === -1 ? [] : inner.slice(orderAt);
                    const sep = str('\u001f');
                    S = [...S.slice(0, i - 1), word('SUBSTRING_INDEX'), op('('), word('GROUP_CONCAT'), op('('), ...value, ...order, word('SEPARATOR'), sep, op(')'), op(','), sep, op(','), num(1), op(')'), ...S.slice(close + 5)];
                    changed = true;
                } else if (name === 'ARRAY_AGG' && !isOp(S[close + 1], '[')) {
                    // ARRAY_AGG(x ORDER BY o)  ->  text '\u0001[...]' (a JSON list), turned into an array when the row is read; no rows -> NULL like PostgreSQL
                    const inner = S.slice(i + 2, close);
                    const orderAt = findTopLevel(inner, token => isWord(token, 'ORDER'));
                    const value = orderAt === -1 ? inner : inner.slice(0, orderAt);
                    const order = orderAt === -1 ? [] : inner.slice(orderAt);
                    if (isWord(value[0], 'DISTINCT')) throw new UnsupportedSqlError('ARRAY_AGG(DISTINCT ...) has no direct MySQL form', sqlForMessages);
                    replacement = [word('CONCAT'), op('('), str(ARRAY_MARK + '['), op(','), word('GROUP_CONCAT'), op('('), word('JSON_QUOTE'), op('('), word('CAST'), op('('), ...value, word('AS'), word('CHAR'), op(')'), op(')'),
                        ...order, word('SEPARATOR'), str(','), op(')'), op(','), str(']'), op(')')];
                } else if ((name === 'JSONB_AGG' || name === 'JSON_AGG') && !isOp(S[close + 1], '[')) {
                    // JSONB_AGG(JSONB_BUILD_OBJECT(...) ORDER BY o)  ->  the same marked JSON list as ARRAY_AGG makes: the ordered JSON texts joined by commas (MySQL's
                    // JSON_ARRAYAGG cannot be ordered). Only a JSON object is accepted as the value; a plain value would need its own quoting rules.
                    const inner = S.slice(i + 2, close);
                    const orderAt = findTopLevel(inner, token => isWord(token, 'ORDER'));
                    const value = orderAt === -1 ? inner : inner.slice(0, orderAt);
                    const order = orderAt === -1 ? [] : inner.slice(orderAt);
                    if (!isWord(value[0], 'JSON_OBJECT')) throw new UnsupportedSqlError(`${token.v}() of a value that is not JSONB_BUILD_OBJECT(...) has no direct MySQL form`, sqlForMessages);
                    replacement = [word('CONCAT'), op('('), str(ARRAY_MARK + '['), op(','), word('GROUP_CONCAT'), op('('), ...value, ...order, word('SEPARATOR'), str(','), op(')'), op(','), str(']'), op(')')];
                } else if (['ARRAY_AGG', 'UNNEST', 'GENERATE_SERIES', 'JSONB_POPULATE_RECORD', 'JSONB_TO_RECORDSET', 'JSON_POPULATE_RECORD', 'ARRAY_LENGTH', 'CARDINALITY', 'STRING_AGG', 'TO_TIMESTAMP', 'AGE', 'PG_ADVISORY_XACT_LOCK', 'HASHTEXT', 'FORMAT'].includes(name)
                    || /^PG_/.test(name)) {
                    throw new UnsupportedSqlError(`${token.v}() has no direct MySQL form`, sqlForMessages);
                }
                if (replacement) { S = [...S.slice(0, i), ...replacement, ...S.slice(close + 1)]; changed = true; }
            } else if (isOp(token, '->>', '->')) {
                const left = primaryBefore(S, i - 1, pair);
                const right = primaryAfter(S, i + 1, pair);
                const key = S.slice(i + 1, right + 1);
                let path;
                if (key.length === 1 && key[0].t === 'string') {
                    const name = stringValue(key[0]);
                    path = [str(/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `$.${name}` : `$."${name.replace(/"/g, '\\"')}"`)];
                } else if (key.length >= 1) {
                    path = [word('CONCAT'), op('('), str('$."'), op(','), ...key, op(','), str('"'), op(')')];
                } else throw new UnsupportedSqlError('a JSON key is missing', sqlForMessages);
                const extract = [word('JSON_EXTRACT'), op('('), ...S.slice(left, i), op(','), ...path, op(')')];
                const replacement = token.v === '->>' ? [word('JSON_UNQUOTE'), op('('), ...extract, op(')')] : extract;
                S = [...S.slice(0, left), ...replacement, ...S.slice(right + 1)];
                changed = true;
            } else if (isWord(token, 'FOR') && !token.done && isWord(S[i + 1], 'SHARE', 'UPDATE', 'NO', 'KEY')) {
                // Row locks. MariaDB has no FOR SHARE and neither database takes  OF table  the PostgreSQL way: lock the rows the whole SELECT reads (never less than before).
                let k = i + 1;
                let share = false;
                if (isWord(S[k], 'NO') && isWord(S[k + 1], 'KEY') && isWord(S[k + 2], 'UPDATE')) k += 3;
                else if (isWord(S[k], 'KEY') && isWord(S[k + 1], 'SHARE')) { share = true; k += 2; }
                else if (isWord(S[k], 'SHARE')) { share = true; k += 1; }
                else if (isWord(S[k], 'UPDATE')) k += 1;
                else continue;
                let end = k;
                if (isWord(S[end], 'OF')) {
                    end += 1;
                    for (;;) {
                        if (!isName(S[end])) throw new UnsupportedSqlError('FOR ... OF needs table names', sqlForMessages);
                        end += 1;
                        while (isOp(S[end], '.') && isName(S[end + 1])) end += 2;
                        if (isOp(S[end], ',')) end += 1; else break;
                    }
                }
                const wait = [];
                if (isWord(S[end], 'NOWAIT')) { wait.push(S[end]); end += 1; } else if (isWord(S[end], 'SKIP') && isWord(S[end + 1], 'LOCKED')) { wait.push(S[end], S[end + 1]); end += 2; }
                if (share && wait.length) throw new UnsupportedSqlError('FOR SHARE with NOWAIT / SKIP LOCKED has no MariaDB form', sqlForMessages);
                const lock = share ? [word('LOCK'), word('IN'), word('SHARE'), word('MODE')] : [{ ...word('FOR'), done: true }, word('UPDATE'), ...wait];
                S = [...S.slice(0, i), ...lock, ...S.slice(end)];
                changed = true;
            } else if (isOp(token, '#>', '#>>', '@>', '<@', '&&')) {
                throw new UnsupportedSqlError(`the operator ${token.v} has no direct MySQL form`, sqlForMessages);
            } else if (isWord(token, 'ORDINALITY', 'LATERAL', 'UNNEST')) {
                throw new UnsupportedSqlError(`${token.v} has no direct MySQL form`, sqlForMessages);
            }
        }
        if (!changed) return S;
    }
    throw new UnsupportedSqlError('too many function rewrites', sqlForMessages);
}

/** An empty array literal  ARRAY[]  (with or without ::TYPE[]) is the text '\u0001[]', like the arrays ARRAY_AGG makes. */
export function emptyArrayRewrites(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        if (isWord(tokens[i], 'ARRAY') && isOp(tokens[i + 1], '[') && isOp(tokens[i + 2], ']')) { out.push(str(ARRAY_MARK + '[]')); i += 2; continue; }
        out.push(tokens[i]);
    }
    return out;
}

/** 6. COUNT(x) FILTER (WHERE c)  ->  COUNT(CASE WHEN c THEN x END). */
export function filterRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 200; guard++) {
        const at = S.findIndex((token, i) => isWord(token, 'FILTER') && isOp(S[i + 1], '(') && isWord(S[i + 2], 'WHERE'));
        if (at === -1) return S;
        const pair = pairs(S);
        const filterClose = pair.get(at + 1);
        const condition = S.slice(at + 3, filterClose);
        if (!isOp(S[at - 1], ')')) throw new UnsupportedSqlError('FILTER must follow an aggregate call', sqlForMessages);
        const open = pair.get(at - 1);
        const nameToken = S[open - 1];
        let args = S.slice(open + 1, at - 1);
        let distinct = [];
        if (isWord(args[0], 'DISTINCT')) { distinct = [args[0]]; args = args.slice(1); }
        const orderAt = findTopLevel(args, token => isWord(token, 'ORDER'));
        const order = orderAt === -1 ? [] : args.slice(orderAt);
        if (orderAt !== -1) args = args.slice(0, orderAt);
        const value = args.length === 1 && isOp(args[0], '*') ? [num(1)] : args;
        const aggregate = [...S.slice(open - 1, open + 1), ...distinct, word('CASE'), word('WHEN'), ...condition, word('THEN'), ...value, word('END'), ...order, op(')')];
        S = [...S.slice(0, open - 1), ...aggregate, ...S.slice(filterClose + 1)];
        if (!isName(nameToken)) throw new UnsupportedSqlError('FILTER must follow an aggregate call', sqlForMessages);
    }
    throw new UnsupportedSqlError('too many FILTER clauses', sqlForMessages);
}

/** 7. a IS DISTINCT FROM b  ->  NOT (a <=> b);  a IS NOT DISTINCT FROM b  ->  (a <=> b). */
export function distinctRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 100; guard++) {
        const at = S.findIndex((token, i) => isWord(token, 'IS') && (isWord(S[i + 1], 'DISTINCT') || (isWord(S[i + 1], 'NOT') && isWord(S[i + 2], 'DISTINCT'))));
        if (at === -1) return S;
        const negated = isWord(S[at + 1], 'NOT');
        const fromIndex = at + (negated ? 4 : 3);
        if (!isWord(S[fromIndex - 1], 'FROM')) throw new UnsupportedSqlError('IS DISTINCT must be followed by FROM', sqlForMessages);
        const pair = pairs(S);
        const left = expressionBefore(S, at - 1, pair);
        const right = expressionAfter(S, fromIndex, pair);
        const core = [op('('), ...S.slice(left, at), op('<=>'), ...S.slice(fromIndex, right + 1), op(')')];
        S = [...S.slice(0, left), ...(negated ? core : [word('NOT'), ...core]), ...S.slice(right + 1)];
    }
    throw new UnsupportedSqlError('too many IS DISTINCT FROM', sqlForMessages);
}

/** 8. ORDER BY x [ASC|DESC] NULLS FIRST|LAST. MySQL puts NULL first in ASC and last in DESC; this keeps what was written. */
export function nullsRewrites(tokens, sqlForMessages = '') {
    let S = tokens;
    for (let guard = 0; guard < 50; guard++) {
        const at = S.findIndex((token, i) => isWord(token, 'NULLS') && isWord(S[i + 1], 'FIRST', 'LAST'));
        if (at === -1) return S;
        const last = isWord(S[at + 1], 'LAST');
        let direction = 'ASC';
        let itemEnd = at - 1;
        if (isWord(S[itemEnd], 'ASC', 'DESC')) { direction = S[itemEnd].u; itemEnd -= 1; }
        const start = expressionBefore(S, itemEnd);
        const item = S.slice(start, itemEnd + 1);
        let replacement;
        if (direction === 'ASC') replacement = last ? [op('('), ...item, word('IS'), word('NULL'), op(')'), op(','), ...item, word('ASC')] : [...item, word('ASC')];
        else replacement = last ? [...item, word('DESC')] : [op('('), ...item, word('IS'), word('NOT'), word('NULL'), op(')'), op(','), ...item, word('DESC')];
        S = [...S.slice(0, start), ...replacement, ...S.slice(at + 2)];
    }
    throw new UnsupportedSqlError('too many NULLS FIRST / LAST', sqlForMessages);
}

/** 9. Numbers that must be whole numbers (LIMIT / OFFSET) are marked, so a text "10" from a form is sent as 10. */
export function limitRewrites(tokens) {
    return tokens.map((token, i) => (token.t === 'param' && isWord(tokens[i - 1], 'LIMIT', 'OFFSET') ? { ...token, int: true } : token));
}

/** Words that must be gone after every rewrite: they would reach MySQL as a syntax error, so say so clearly instead. */
export function assertNothingLeft(tokens, sqlForMessages = '') {
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (isOp(token, '::')) throw new UnsupportedSqlError('a "::" cast is left', sqlForMessages);
        if (isWord(token, 'RETURNING', 'EXCLUDED', 'CONFLICT', 'ILIKE', 'LATERAL', 'ORDINALITY', 'UNNEST', 'DISTINCT') && token.u !== 'DISTINCT') {
            throw new UnsupportedSqlError(`${token.v} is not handled here`, sqlForMessages);
        }
        if (isOp(token, '[')) throw new UnsupportedSqlError('an array subscript or array literal is left', sqlForMessages);
        if (isWord(token, 'ARRAY') && isOp(tokens[i + 1], '[', '(')) throw new UnsupportedSqlError('an ARRAY expression is left', sqlForMessages);
    }
}

/** All the expression rewrites in order. */
export function rewriteExpressions(tokens, sqlForMessages = '') {
    let S = emptyArrayRewrites(simpleRewrites(tokens));
    S = filterRewrites(S, sqlForMessages);
    S = castRewrites(S, sqlForMessages);
    S = intervalRewrites(S, sqlForMessages);
    S = arrayRewrites(S, sqlForMessages);
    S = functionRewrites(S, sqlForMessages);
    S = distinctRewrites(S, sqlForMessages);
    S = nullsRewrites(S, sqlForMessages);
    return limitRewrites(S);
}
