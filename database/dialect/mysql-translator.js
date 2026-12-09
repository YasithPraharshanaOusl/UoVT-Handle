// PostgreSQL -> MySQL / MariaDB statement translator.
//
// The application writes ONE kind of SQL (PostgreSQL's: $1 placeholders, RETURNING, ON CONFLICT ...). With a MySQL / MariaDB database every statement
// goes through compile() once; the result is cached by the statement text, so a repeated query costs one Map lookup and one string build.
//
// compile(sql) -> {
//   kind     'select' | 'insert' | 'update' | 'delete' | 'tx' | 'lock' | 'noop'
//   main     the statement as "parts": strings, { p: n } (a parameter), { expand: n } (an array parameter turned into a list), { rt: name } (filled in at run time)
//   ret      null, or what is needed to emulate RETURNING (MySQL has none): see mysql-returning.js
//   ...
// }
// Constructs MySQL cannot express safely throw UnsupportedSqlError (code DB_UNSUPPORTED_SQL) naming the construct; nothing is guessed.
import { tokenize, isSpace, stringValue } from './tokenizer.js';
import {
    UnsupportedSqlError, word, op, ids, isOp, isWord, isName, pairs, splitTopLevel, findTopLevel, findAllTopLevel
} from './sql-tokens.js';
import { rewriteExpressions, assertNothingLeft, simpleRewrites } from './mysql-expressions.js';

/** Turns tokens into "parts". Whitespace is chosen here (the original spacing is gone), always safe for MySQL: no space before "(" after a name, none around ".". */
export function emit(tokens) {
    const parts = [];
    let text = '';
    const flush = () => { if (text) { parts.push(text); text = ''; } };
    let previous = null;
    for (const token of tokens) {
        const glue = previous === null
            || isOp(previous, '(', '.') || isOp(token, ')', ',', '.', ';')
            || (isOp(token, '(') && (previous.t === 'word' || previous.t === 'qident') && !isWord(previous, 'IN', 'AND', 'OR', 'NOT', 'ON', 'WHEN', 'THEN', 'ELSE', 'WHERE', 'AS', 'FROM', 'JOIN', 'SELECT', 'SET', 'VALUES', 'USING', 'BY', 'HAVING', 'EXISTS', 'ANY', 'ALL', 'UNION', 'INTO', 'DISTINCT', 'LIMIT', 'OFFSET', 'LIKE', 'BETWEEN', 'IS', 'INTERVAL', 'CASE', 'END', 'FOR', 'UPDATE', 'DELETE', 'INSERT', 'IGNORE', 'WITH', 'RECURSIVE', 'LEFT', 'RIGHT', 'INNER', 'CROSS', 'OUTER', 'NULL', 'TRUE', 'FALSE', 'REGEXP', 'DIV', 'MOD'));
        if (!glue) text += ' ';
        if (token.t === 'param') { flush(); parts.push({ p: token.n - 1, ...(token.int ? { int: true } : {}) }); }
        else if (token.t === 'expand') { flush(); parts.push({ expand: token.n - 1, negative: Boolean(token.negative) }); }
        else if (token.t === 'rt') { flush(); parts.push({ rt: token.name }); }
        else text += token.v;
        previous = token;
    }
    flush();
    return parts;
}

const withSpaces = tokens => tokens; // (kept for readability: spacing is decided in emit())

function significantTokens(sql) {
    return tokenize(sql).filter(token => !isSpace(token)).map(token => (token.t === 'param' ? { ...token, n: Number(token.v.slice(1)) } : token));
}

/** The ON DUPLICATE KEY UPDATE list: EXCLUDED.x -> VALUES(x), and the assignments are ordered so that PostgreSQL's "every right side sees the OLD row" still holds. */
function duplicateKeyAssignments(assignments, sql) {
    const items = assignments.map(tokens => {
        const eq = tokens.findIndex(token => isOp(token, '='));
        if (eq < 1) throw new UnsupportedSqlError('an ON CONFLICT assignment must look like  column = value', sql);
        const column = tokens[eq - 1];
        const right = [];
        for (let i = eq + 1; i < tokens.length; i++) {
            if (isWord(tokens[i], 'EXCLUDED') && isOp(tokens[i + 1], '.') && isName(tokens[i + 2])) {
                right.push(word('VALUES'), op('('), tokens[i + 2], op(')')); i += 2;
            } else right.push(tokens[i]);
        }
        return { column, name: (column.name || column.v).toLowerCase(), right };
    });
    // reads: names used outside VALUES(...); a statement that reads a column another assignment writes must run first.
    const readsOf = right => {
        const names = new Set();
        for (let i = 0; i < right.length; i++) {
            if (isWord(right[i], 'VALUES') && isOp(right[i + 1], '(')) { i += 3; continue; }
            if (isName(right[i]) && !isOp(right[i + 1], '(')) names.add((right[i].name || right[i].v).toLowerCase());
        }
        return names;
    };
    const reads = items.map(item => readsOf(item.right));
    const ordered = []; const done = new Set();
    while (ordered.length < items.length) {
        const next = items.findIndex((item, index) => !done.has(index)
            && !items.some((other, otherIndex) => otherIndex !== index && !done.has(otherIndex) && reads[otherIndex].has(item.name)));
        if (next === -1) throw new UnsupportedSqlError('the ON CONFLICT assignments read each other\'s old values in a circle; write the MySQL form by hand', sql);
        done.add(next); ordered.push(items[next]);
    }
    return ordered.map(item => [item.column, op('='), ...item.right]);
}

/**
 * UPDATE t SET a = ..., b = ...:  PostgreSQL evaluates every right side against the OLD row, MySQL assigns left to right (a later right side sees the new value).
 * The assignments are put in an order where nothing reads a column that was already changed; a circle (a reads b, b reads a) has no safe order.
 */
function orderedAssignments(assignments, qualifiers, sql) {
    const items = assignments.map(tokens => {
        const eq = tokens.findIndex(token => isOp(token, '='));
        if (eq < 1) return null;
        const column = tokens[eq - 1];
        return { tokens, name: nameOf(column).toLowerCase(), right: tokens.slice(eq + 1) };
    });
    if (items.some(item => item === null) || items.length < 2) return assignments;
    const readsOf = right => {
        const names = new Set();
        right.forEach((token, i) => { if (isName(token) && !isOp(right[i + 1], '(')) names.add(nameOf(token).toLowerCase()); });
        return names;
    };
    const reads = items.map(item => readsOf(item.right));
    if (!items.some((item, index) => items.some((other, otherIndex) => otherIndex !== index && reads[index].has(other.name)))) return assignments;
    const ordered = []; const done = new Set();
    while (ordered.length < items.length) {
        const next = items.findIndex((item, index) => !done.has(index)
            && !items.some((other, otherIndex) => otherIndex !== index && !done.has(otherIndex) && reads[otherIndex].has(item.name)));
        if (next === -1) throw new UnsupportedSqlError('the UPDATE assignments read each other\'s old values in a circle; write the MySQL form by hand', sql);
        done.add(next); ordered.push(items[next].tokens);
    }
    return ordered;
}

function joinWith(lists, separator) {
    const out = [];
    lists.forEach((list, index) => { if (index) out.push(separator); out.push(...list); });
    return out;
}

function parseTableRef(S, at, sql) {
    // table or schema.table, optional [AS] alias
    let i = at;
    if (isWord(S[i], 'ONLY')) i += 1;
    if (!isName(S[i])) throw new UnsupportedSqlError('a table name is missing', sql);
    let table = S[i]; i += 1;
    while (isOp(S[i], '.') && isName(S[i + 1])) { table = S[i + 1]; i += 2; }
    let alias = null;
    if (isWord(S[i], 'AS') && isName(S[i + 1])) { alias = S[i + 1]; i += 2; }
    else if (isName(S[i]) && !isWord(S[i], 'SET', 'WHERE', 'USING', 'FROM', 'VALUES', 'SELECT', 'ON', 'RETURNING', 'DEFAULT', 'WITH', 'JOIN', 'LEFT', 'INNER', 'ORDER', 'LIMIT', 'GROUP', 'HAVING', 'UNION')) { alias = S[i]; i += 1; }
    return { table, alias, next: i };
}

const nameOf = token => (token.name || token.v).replace(/^`|`$/g, '');
const asIdent = token => (token.t === 'qident' ? token : ids(token.v));

const JOIN_STOP = new Set(['SET', 'WHERE', 'USING', 'FROM', 'VALUES', 'SELECT', 'ON', 'RETURNING', 'DEFAULT', 'WITH', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'CROSS', 'FULL', 'NATURAL', 'ORDER', 'LIMIT', 'GROUP', 'HAVING', 'UNION', 'FOR', 'LOCK', 'OFFSET']);

/**
 * MySQL refuses  UPDATE t ... WHERE x IN (SELECT ... FROM t)  (error 1093: the target table is read in a subquery); MariaDB allows it.
 * A subquery that reads the target table reads it through a derived table instead:  FROM t AS a  ->  FROM (SELECT * FROM t) AS a  (same rows, same meaning).
 * Only used for the small admin tables this happens on; a big table should have its own hand-written form (database/README.md).
 */
export function readTargetThroughDerivedTable(tokens, target) {
    const wanted = String(target).toLowerCase();
    const out = [];
    const subquery = [];
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (isOp(token, '(')) subquery.push(isWord(tokens[i + 1], 'SELECT', 'WITH'));
        else if (isOp(token, ')')) subquery.pop();
        out.push(token);
        if (isWord(token, 'FROM', 'JOIN') && subquery.includes(true) && isName(tokens[i + 1]) && !isOp(tokens[i + 2], '.') && nameOf(tokens[i + 1]).toLowerCase() === wanted) {
            const name = tokens[i + 1];
            out.push(op('('), word('SELECT'), op('*'), word('FROM'), name, op(')'));
            let next = i + 2;
            if (isWord(tokens[next], 'AS') && isName(tokens[next + 1])) { out.push(tokens[next], tokens[next + 1]); next += 2; }
            else if (isName(tokens[next]) && !(tokens[next].t === 'word' && JOIN_STOP.has(tokens[next].u))) { out.push(word('AS'), tokens[next]); next += 1; }
            else out.push(word('AS'), name);
            i = next - 1;
        }
    }
    return out;
}

function compileInsert(S, sql) {
    const intoAt = S.findIndex(token => isWord(token, 'INTO'));
    if (intoAt === -1 || intoAt > 2) throw new UnsupportedSqlError('INSERT without INTO', sql);
    const ref = parseTableRef(S, intoAt + 1, sql);
    let i = ref.next;
    let columns = null;
    if (isOp(S[i], '(') && !isWord(S[i + 1], 'SELECT', 'WITH', 'VALUES')) {
        const close = pairs(S).get(i);
        columns = S.slice(i + 1, close).filter(token => !isOp(token, ','));
        i = close + 1;
    }
    const conflictAt = findTopLevel(S, (token, index) => isWord(token, 'ON') && isWord(S[index + 1], 'CONFLICT'), i);
    const returningAt = findTopLevel(S, token => isWord(token, 'RETURNING'), i);
    const bodyEnd = Math.min(...[conflictAt, returningAt].filter(index => index !== -1), S.length) - 1;
    let body = S.slice(i, bodyEnd + 1);
    if (isWord(body[0], 'DEFAULT') && isWord(body[1], 'VALUES')) body = [op('('), op(')'), word('VALUES'), op('('), op(')')];

    let ignore = false;
    let tail = [];
    let conflictTarget = null;
    let upsert = false;
    if (conflictAt !== -1) {
        let j = conflictAt + 2;
        if (isOp(S[j], '(')) {
            const close = pairs(S).get(j);
            const targetTokens = S.slice(j + 1, close);
            const items = splitTopLevel(targetTokens);
            conflictTarget = items.every(item => item.length === 1 && isName(item[0])) ? items.map(item => nameOf(item[0])) : [];
            j = close + 1;
        }
        if (isWord(S[j], 'WHERE')) {
            // a partial unique index: MySQL has none, the schema uses a generated column that is NULL outside the condition (database/install/mysql)
            while (j < S.length && !isWord(S[j], 'DO')) j += 1;
        }
        if (!isWord(S[j], 'DO')) throw new UnsupportedSqlError('ON CONFLICT must be followed by DO NOTHING or DO UPDATE', sql);
        if (isWord(S[j + 1], 'NOTHING')) ignore = true;
        else if (isWord(S[j + 1], 'UPDATE') && isWord(S[j + 2], 'SET')) {
            const end = (returningAt === -1 ? S.length : returningAt) - 1;
            const whereAt = findTopLevel(S, token => isWord(token, 'WHERE'), j + 3, end);
            if (whereAt !== -1) throw new UnsupportedSqlError('ON CONFLICT ... DO UPDATE ... WHERE (a conditional upsert) needs a hand-written MySQL form', sql);
            const assignments = splitTopLevel(S, j + 3, end);
            tail = [word('ON'), word('DUPLICATE'), word('KEY'), word('UPDATE'), ...joinWith(duplicateKeyAssignments(assignments, sql), op(',')), { t: 'rt', name: 'autoIdAssign' }];
            upsert = true;
        } else throw new UnsupportedSqlError('ON CONFLICT must be followed by DO NOTHING or DO UPDATE SET', sql);
    }
    let cteTokens = [];
    if (isWord(body[0], 'WITH')) {
        const selectAt = findTopLevel(body, token => isWord(token, 'SELECT'));
        cteTokens = body.slice(0, selectAt); body = body.slice(selectAt);
    }
    const head = [word('INSERT'), ...(ignore ? [word('IGNORE')] : []), word('INTO'), asIdent(ref.table), ...(columns ? [op('('), ...joinWith(columns.map(column => [asIdent(column)]), op(',')), op(')')] : [])];
    const reads = list => readTargetThroughDerivedTable(list, nameOf(ref.table));
    const main = [...head, ...cteTokens, ...(isWord(body[0], 'VALUES') ? reads(body) : body), ...reads(tail)];
    let ret = null;
    if (returningAt !== -1) {
        ret = {
            type: 'insert', table: nameOf(ref.table), alias: ref.alias ? nameOf(ref.alias) : null, list: S.slice(returningAt + 1),
            columns: columns ? columns.map(nameOf) : null, body, upsert, ignore, conflictTarget
        };
    }
    return { kind: 'insert', mainTokens: main, ret, table: nameOf(ref.table), upsert, ignore };
}

function compileUpdate(S, sql) {
    const ref = parseTableRef(S, 1, sql);
    if (!isWord(S[ref.next], 'SET')) throw new UnsupportedSqlError('UPDATE without SET', sql);
    const setAt = ref.next;
    const fromAt = findTopLevel(S, token => isWord(token, 'FROM'), setAt);
    const whereAt = findTopLevel(S, token => isWord(token, 'WHERE'), setAt);
    const returningAt = findTopLevel(S, token => isWord(token, 'RETURNING'), setAt);
    const stops = [fromAt, whereAt, returningAt].filter(index => index !== -1);
    const setEnd = Math.min(...stops, S.length) - 1;
    let assignments = splitTopLevel(S, setAt + 1, setEnd);
    const fromEnd = fromAt === -1 ? -1 : Math.min(...[whereAt, returningAt].filter(index => index !== -1), S.length) - 1;
    const fromTokens = fromAt === -1 ? [] : S.slice(fromAt + 1, fromEnd + 1);
    const whereTokens = whereAt === -1 ? [] : S.slice(whereAt + 1, (returningAt === -1 ? S.length : returningAt));
    const qualifier = ref.alias || ref.table;
    assignments = orderedAssignments(assignments, [], sql);
    if (fromAt !== -1) {
        // multi-table UPDATE: the columns being set are named with their table, so another table's same-named column cannot be picked by mistake
        assignments = assignments.map(tokens => (isName(tokens[0]) && !isOp(tokens[1], '.') ? [asIdent(qualifier), op('.'), asIdent(tokens[0]), ...tokens.slice(1)] : tokens));
    }
    const main = readTargetThroughDerivedTable([word('UPDATE'), asIdent(ref.table), ...(ref.alias ? [word('AS'), asIdent(ref.alias)] : []),
        ...(fromAt !== -1 ? [op(','), ...fromTokens] : []), word('SET'), ...joinWith(assignments, op(',')), ...(whereAt !== -1 ? [word('WHERE'), ...whereTokens] : [])], nameOf(ref.table));
    let ret = null;
    if (returningAt !== -1) {
        ret = { type: 'update', table: nameOf(ref.table), alias: ref.alias ? nameOf(ref.alias) : null, list: S.slice(returningAt + 1), where: whereTokens, from: fromTokens, setColumns: assignments.map(tokens => nameOf(isOp(tokens[1], '.') ? tokens[2] : tokens[0])) };
    }
    return { kind: 'update', mainTokens: main, ret, table: nameOf(ref.table) };
}

function compileDelete(S, sql) {
    if (!isWord(S[1], 'FROM')) throw new UnsupportedSqlError('DELETE without FROM', sql);
    const ref = parseTableRef(S, 2, sql);
    let i = ref.next;
    let using = [];
    const whereAt = findTopLevel(S, token => isWord(token, 'WHERE'), i);
    const returningAt = findTopLevel(S, token => isWord(token, 'RETURNING'), i);
    if (isWord(S[i], 'USING')) {
        const end = Math.min(...[whereAt, returningAt].filter(index => index !== -1), S.length);
        using = S.slice(i + 1, end);
        i = end;
    }
    const whereTokens = whereAt === -1 ? [] : S.slice(whereAt + 1, returningAt === -1 ? S.length : returningAt);
    const target = ref.alias || ref.table;
    const useMulti = Boolean(ref.alias) || using.length > 0;
    const main = readTargetThroughDerivedTable(useMulti
        ? [word('DELETE'), asIdent(target), word('FROM'), asIdent(ref.table), ...(ref.alias ? [word('AS'), asIdent(ref.alias)] : []), ...(using.length ? [op(','), ...using] : []), ...(whereAt !== -1 ? [word('WHERE'), ...whereTokens] : [])]
        : [word('DELETE'), word('FROM'), asIdent(ref.table), ...(whereAt !== -1 ? [word('WHERE'), ...whereTokens] : [])], nameOf(ref.table));
    let ret = null;
    if (returningAt !== -1) {
        ret = { type: 'delete', table: nameOf(ref.table), alias: ref.alias ? nameOf(ref.alias) : null, list: S.slice(returningAt + 1), where: whereTokens, using };
    }
    return { kind: 'delete', mainTokens: main, ret, table: nameOf(ref.table) };
}

/** WITH ... SELECT is fine in MySQL 8 / MariaDB 10.2+, a WITH that changes data is not. */
function checkWith(S, sql) {
    const pair = pairs(S);
    for (let i = 0; i < S.length; i++) {
        if (isOp(S[i], '(') && isWord(S[i + 1], 'INSERT', 'UPDATE', 'DELETE') && isWord(S[i - 1], 'AS')) {
            throw new UnsupportedSqlError('a WITH that inserts, updates or deletes (data-modifying CTE) needs a hand-written MySQL form', sql);
        }
        if (isOp(S[i], '(')) i = pair.get(i);
    }
}

const TX_WORDS = new Map([['BEGIN', 'START TRANSACTION'], ['START', 'START TRANSACTION'], ['COMMIT', 'COMMIT'], ['ROLLBACK', 'ROLLBACK']]);

/**
 * Compiles one PostgreSQL statement. `sql` is the text the application sent.
 * The result is plain data (no functions), so it can be cached and shared.
 */
export function compileMysql(sql) {
    const text = String(sql);
    const raw = significantTokens(text);
    if (raw.length === 0) return { kind: 'noop', main: [], ret: null };
    const first = raw[0];
    // SAVEPOINT name / ROLLBACK TO [SAVEPOINT] name / RELEASE [SAVEPOINT] name: the same words in MySQL (the name is quoted).
    const savepointName = isWord(first, 'SAVEPOINT') && isName(raw[1]) && raw.length === 2 ? raw[1]
        : isWord(first, 'ROLLBACK') && isWord(raw[1], 'TO') ? raw[raw.length - 1]
            : isWord(first, 'RELEASE') && raw.length >= 2 ? raw[raw.length - 1] : null;
    if (savepointName && isName(savepointName) && raw.length <= 4) {
        const quoted = `\`${nameOf(savepointName).replace(/`/g, '``')}\``;
        const action = first.u === 'SAVEPOINT' ? `SAVEPOINT ${quoted}` : first.u === 'RELEASE' ? `RELEASE SAVEPOINT ${quoted}` : `ROLLBACK TO SAVEPOINT ${quoted}`;
        return { kind: 'tx', action: 'savepoint', main: [action], ret: null };
    }
    if (isWord(first) && TX_WORDS.has(first.u) && raw.length <= 3) {
        if (first.u === 'BEGIN' || first.u === 'START') return { kind: 'tx', action: 'begin', main: ['START TRANSACTION'], ret: null };
        return { kind: 'tx', action: first.u.toLowerCase(), main: [first.u], ret: null };
    }
    // SELECT pg_advisory_xact_lock(hashtext('name')): a lock that lasts until the transaction ends. MySQL has named locks (GET_LOCK), released by the client at COMMIT / ROLLBACK.
    if (isWord(first, 'SELECT') && isWord(raw[1], 'PG_ADVISORY_XACT_LOCK') && isOp(raw[2], '(') && isWord(raw[3], 'HASHTEXT') && isOp(raw[4], '(') && raw[5]?.t === 'string' && raw.length === 8) {
        return { kind: 'lock', name: stringValue(raw[5]), main: [], ret: null };
    }
    let S = raw;
    const verb = isWord(first, 'WITH') ? null : first.u;
    if (isWord(first, 'WITH')) checkWith(S, text);
    if (!['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'WITH'].includes(first.u)) {
        throw new UnsupportedSqlError(`${first.v} statements are not translated (schema changes belong in database/install and database/migrations)`, text);
    }
    S = rewriteExpressions(S, text);
    let result;
    const mainVerb = isWord(S[0], 'WITH') ? S[S.findIndex((token, i) => i > 0 && isWord(token, 'INSERT', 'UPDATE', 'DELETE', 'SELECT') && !isOp(S[i - 1], '(') && !isOp(S[i - 1], ',') && !isWord(S[i - 1], 'AS'))]?.u : S[0].u;
    if (verb === 'INSERT') result = compileInsert(S, text);
    else if (verb === 'UPDATE') result = compileUpdate(S, text);
    else if (verb === 'DELETE') result = compileDelete(S, text);
    else if (mainVerb === 'INSERT' || mainVerb === 'UPDATE' || mainVerb === 'DELETE') {
        // WITH ... INSERT: MySQL wants the WITH after "INSERT INTO t (columns)"
        const at = S.findIndex((token, i) => i > 0 && isWord(token, 'INSERT') && !isOp(S[i - 1], '('));
        if (mainVerb !== 'INSERT' || at === -1) throw new UnsupportedSqlError(`WITH ... ${mainVerb} needs a hand-written MySQL form`, text);
        const cte = S.slice(0, at);
        const insert = compileInsert(S.slice(at), text);
        const selectAt = findTopLevel(insert.mainTokens, token => isWord(token, 'SELECT', 'WITH'));
        insert.mainTokens = [...insert.mainTokens.slice(0, selectAt), ...cte, ...insert.mainTokens.slice(selectAt)];
        result = insert;
    } else result = { kind: 'select', mainTokens: S, ret: null };
    assertNothingLeft(result.mainTokens, text);
    const main = emit(withSpaces(result.mainTokens));
    // ARRAY_AGG and ARRAY[] come back as text starting with the control character U+0001 and are turned into arrays when the rows are read (engines/mysql.js)
    const arrays = main.some(part => typeof part === 'string' && part.includes('\u0001'));
    return { kind: result.kind, main, ret: result.ret, table: result.table || null, upsert: Boolean(result.upsert), ignore: Boolean(result.ignore), arrays };
}

/** MySQL text that only uses $1 placeholders: no translation, the text is kept as written. */
export function compileRawMysql(sql) {
    const parts = [];
    let text = '';
    for (const token of tokenize(String(sql))) {
        if (token.t === 'param') { if (text) { parts.push(text); text = ''; } parts.push({ p: Number(token.v.slice(1)) - 1 }); } else text += token.v;
    }
    if (text) parts.push(text);
    return { kind: 'raw', main: parts, ret: null };
}

/** Rewrites the expression-level syntax of a token list (used by the RETURNING planner for the select list and the WHERE it reuses). */
export function prepareTokens(tokens, sql = '') {
    return rewriteExpressions(tokens, sql);
}

export { simpleRewrites, findAllTopLevel };
