// RETURNING for MySQL / MariaDB (they have none for INSERT and UPDATE).
// The statement runs, then the affected rows are read back by their key, inside the same connection:
//   INSERT with an AUTO_INCREMENT key   -> the new ids (LAST_INSERT_ID, also for an upsert that updated the row) are read back
//   INSERT with the key in the values   -> the rows are read back by that key (a primary key, or the ON CONFLICT columns)
//   UPDATE that names its row by key    -> UPDATE, then SELECT by that key
//   any other UPDATE / DELETE           -> inside a transaction: SELECT ... FOR UPDATE first, then the change, then the read back
// A shape that cannot be read back by a key we know throws UnsupportedSqlError (hand-written MySQL needed), never a guess.
import { UnsupportedSqlError, word, op, ids, isOp, isWord, isName, splitTopLevel, findAllTopLevel } from './sql-tokens.js';
import { emit } from './mysql-translator.js';
import { bind } from './mysql-bind.js';

const CONSTANT_WORDS = new Set(['NULL', 'TRUE', 'FALSE', 'CAST', 'AS', 'SIGNED', 'CHAR', 'DATETIME', 'DATE', 'DOUBLE', 'DECIMAL', 'INTERVAL', 'SECOND', 'MINUTE', 'HOUR', 'DAY', 'WEEK', 'MONTH', 'YEAR',
    'CURRENT_TIMESTAMP', 'CURRENT_DATE', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'IS', 'NOT', 'AND', 'OR', 'IN', 'LIKE', 'DISTINCT']);

/** True when the tokens are a value that does not read any column (parameters, literals, functions of those). */
function isConstant(tokens) {
    if (tokens.length === 0) return false;
    return tokens.every((token, i) => {
        if (['param', 'string', 'number', 'expand'].includes(token.t)) return true;
        if (token.t === 'op') return true;
        if (token.t === 'word') return CONSTANT_WORDS.has(token.u) || isOp(tokens[i + 1], '(');
        return false;
    });
}

const q = name => `\`${String(name).replace(/`/g, '``')}\``;
const tableRef = ret => [ids(ret.table), ...(ret.alias ? [word('AS'), ids(ret.alias)] : [])];

function whereOf(conditions) {
    const out = [];
    conditions.forEach((condition, index) => { if (index) out.push(word('OR')); out.push(op('('), ...condition, op(')')); });
    return out;
}

/** a = X AND b = Y ...  ->  { a: [X], b: [Y] } for the columns named in `wanted`; only a top-level AND chain counts. */
function equalitiesOn(where, wanted, qualifiers) {
    const found = new Map();
    if (findAllTopLevel(where, token => isWord(token, 'OR')).length) return found;
    const conjuncts = [];
    let current = []; let depth = 0;
    for (const token of where) {
        if (isOp(token, '(')) depth++; else if (isOp(token, ')')) depth--;
        if (depth === 0 && isWord(token, 'AND')) { conjuncts.push(current); current = []; } else current.push(token);
    }
    conjuncts.push(current);
    for (const tokens of conjuncts) {
        const eq = tokens.findIndex(token => isOp(token, '='));
        if (eq === -1) continue;
        const sides = [tokens.slice(0, eq), tokens.slice(eq + 1)];
        for (const [left, right] of [sides, [...sides].reverse()]) {
            const name = left.length === 1 ? left[0] : (left.length === 3 && isOp(left[1], '.') && qualifiers.includes(String(left[0].name || left[0].v).replace(/`/g, '')) ? left[2] : null);
            if (!name || !isName(name)) continue;
            const column = String(name.name || name.v).replace(/`/g, '');
            if (wanted.includes(column) && !found.has(column) && isConstant(right)) found.set(column, right);
        }
    }
    return found;
}

function selectWithList(ret, whereTokens, extra = []) {
    return emit([word('SELECT'), ...ret.list, word('FROM'), ...tableRef(ret), ...extra, ...(whereTokens.length ? [word('WHERE'), ...whereTokens] : [])]);
}

function pkWhere(meta, valuesText) {
    // valuesText: SQL text of the key values, e.g. "'a', 'b'" for one column or "('a',1), ('b',2)" for several
    return meta.pk.length === 1 ? `${q(meta.pk[0])} IN (${valuesText})` : `(${meta.pk.map(q).join(', ')}) IN (${valuesText})`;
}

/** The read-back plan of an INSERT ... RETURNING, decided once per statement and table. */
function planInsert(ret, meta, sql) {
    const columns = ret.columns || [];
    const auto = meta.auto;
    if (auto && !columns.includes(auto) && (!ret.upsert || !ret.conflictTarget?.length || !ret.conflictTarget.includes(auto))) {
        return { mode: 'auto', select: selectWithList(ret, emitIdsWhere(auto)), auto };
    }
    const keyColumns = ret.upsert && ret.conflictTarget?.length ? ret.conflictTarget : (ret.ignore && ret.conflictTarget?.length ? ret.conflictTarget : meta.pk);
    if (!keyColumns.length) throw new UnsupportedSqlError(`${ret.table} has no key to read the inserted row back by`, sql);
    if (!ret.columns) throw new UnsupportedSqlError('INSERT ... RETURNING needs a column list', sql);
    const missing = keyColumns.filter(column => !columns.includes(column));
    if (missing.length) throw new UnsupportedSqlError(`the key column ${missing[0]} is not in the INSERT, so the row cannot be read back`, sql);
    const body = ret.body;
    let tuples;
    if (isWord(body[0], 'VALUES')) {
        tuples = splitTopLevel(body, 1).map(tuple => splitTopLevel(tuple, 1, tuple.length - 2));
    } else if (isWord(body[0], 'SELECT')) {
        const clauseAt = findAllTopLevel(body, (token, index) => index > 0 && isWord(token, 'FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'UNION', 'WINDOW'))[0];
        const listEnd = clauseAt === undefined ? body.length - 1 : clauseAt - 1;
        tuples = [splitTopLevel(body, isWord(body[1], 'DISTINCT') ? 2 : 1, listEnd)];
    } else throw new UnsupportedSqlError('the inserted rows cannot be read back for this form of INSERT', sql);
    const conditions = tuples.map(tuple => {
        const parts = [];
        keyColumns.forEach((column, index) => {
            const expression = tuple[columns.indexOf(column)];
            if (!expression || !isConstant(expression)) throw new UnsupportedSqlError(`the key ${column} is not a plain value, so the inserted row cannot be read back`, sql);
            if (index) parts.push(word('AND'));
            parts.push(ids(column), op('='), op('('), ...expression, op(')'));
        });
        return parts;
    });
    return { mode: 'key', select: selectWithList(ret, whereOf(conditions)) };
}

function emitIdsWhere(auto) { return [ids(auto), word('IN'), op('('), { t: 'rt', name: 'ids' }, op(')')]; }

function planUpdate(ret, meta, sql) {
    if (!meta.pk.length) throw new UnsupportedSqlError(`${ret.table} has no primary key to read the updated rows back by`, sql);
    if (ret.setColumns.some(column => meta.pk.includes(column))) throw new UnsupportedSqlError('an UPDATE that changes the primary key cannot be read back', sql);
    const keys = equalitiesOn(ret.where, meta.pk, [ret.table, ret.alias].filter(Boolean));
    if (keys.size === meta.pk.length && !ret.from.length) {
        const conditions = [meta.pk.flatMap((column, index) => [...(index ? [word('AND')] : []), ids(column), op('='), op('('), ...keys.get(column), op(')')])];
        return { mode: 'key', select: selectWithList(ret, whereOf(conditions)) };
    }
    const keyList = emit([word('SELECT'), ...meta.pk.flatMap((column, index) => [...(index ? [op(',')] : []), ...(ret.alias ? [ids(ret.alias), op('.')] : [ids(ret.table), op('.')]), ids(column)]),
        word('FROM'), ...tableRef(ret), ...(ret.from.length ? [op(','), ...ret.from] : []), ...(ret.where.length ? [word('WHERE'), ...ret.where] : []), word('FOR'), word('UPDATE')]);
    return { mode: 'scan', keyList, select: selectWithList(ret, [{ t: 'rt', name: 'pkWhere' }]) };
}

function planDelete(ret, sql) {
    return { mode: 'scan-delete', select: emit([word('SELECT'), ...ret.list, word('FROM'), ...tableRef(ret), ...(ret.using.length ? [op(','), ...ret.using] : []),
        ...(ret.where.length ? [word('WHERE'), ...ret.where] : []), word('FOR'), word('UPDATE')]) };
}

const keyText = (rows, meta, literal) => rows.map(row => (meta.pk.length === 1 ? literal(row[meta.pk[0]]) : `(${meta.pk.map(column => literal(row[column])).join(', ')})`)).join(', ');

/** The read-back plan of a compiled statement (memoised on it). Exported for the tests that check every statement against a real server. */
export function planFor(compiled, meta, sql) {
    const { ret } = compiled;
    if (!compiled.plan) compiled.plan = ret.type === 'insert' ? planInsert(ret, meta, sql) : ret.type === 'update' ? planUpdate(ret, meta, sql) : planDelete(ret, sql);
    return compiled.plan;
}

/**
 * Runs a statement that has RETURNING.
 * ctx = { meta(table), exec(text) -> { rows, rowCount, insertId }, literal(value), transaction(work) }
 */
export async function runReturning(ctx, compiled, params, sql) {
    const { ret } = compiled;
    const meta = await ctx.meta(ret.table);
    const plan = planFor(compiled, meta, sql);
    const autoAssign = ret.type === 'insert' && ret.upsert && meta.auto && !(ret.conflictTarget || []).includes(meta.auto) && plan.mode === 'auto'
        ? `, ${q(meta.auto)} = LAST_INSERT_ID(${q(meta.auto)})` : '';

    if (ret.type === 'insert') {
        const result = await ctx.exec(bind(compiled.main, params, { autoIdAssign: autoAssign }));
        if (compiled.ignore && result.rowCount === 0) return { rows: [], rowCount: 0, command: 'INSERT' };
        if (plan.mode === 'auto') {
            const first = Number(result.insertId);
            if (!first || !result.rowCount) return { rows: [], rowCount: 0, command: 'INSERT' };
            if (compiled.upsert && result.rowCount > 2) throw new UnsupportedSqlError('a multi-row upsert cannot be read back', sql);
            const count = compiled.upsert ? 1 : result.rowCount;
            const list = Array.from({ length: count }, (_, k) => String(first + k)).join(', ');
            const read = await ctx.exec(bind(plan.select, params, { ids: list }));
            return { rows: read.rows, rowCount: read.rows.length, command: 'INSERT' };
        }
        const read = await ctx.exec(bind(plan.select, params));
        return { rows: read.rows, rowCount: read.rows.length, command: 'INSERT' };
    }

    if (ret.type === 'update' && plan.mode === 'key') {
        const result = await ctx.exec(bind(compiled.main, params));
        if (!result.rowCount) return { rows: [], rowCount: 0, command: 'UPDATE' };
        const read = await ctx.exec(bind(plan.select, params));
        return { rows: read.rows, rowCount: read.rows.length, command: 'UPDATE' };
    }

    return ctx.transaction(async () => {
        if (ret.type === 'update') {
            const keys = await ctx.exec(bind(plan.keyList, params));
            if (!keys.rows.length) return { rows: [], rowCount: 0, command: 'UPDATE' };
            await ctx.exec(bind(compiled.main, params));
            const read = await ctx.exec(bind(plan.select, params, { pkWhere: pkWhere(meta, keyText(keys.rows, meta, ctx.literal)) }));
            return { rows: read.rows, rowCount: read.rows.length, command: 'UPDATE' };
        }
        const doomed = await ctx.exec(bind(plan.select, params));
        if (doomed.rows.length) await ctx.exec(bind(compiled.main, params));
        return { rows: doomed.rows, rowCount: doomed.rows.length, command: 'DELETE' };
    });
}
