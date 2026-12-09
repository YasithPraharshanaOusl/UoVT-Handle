// Helpers shared by the dialect translators: small token builders and "where does this expression start / end" functions.
// They work on arrays of significant tokens (no whitespace, no comments) made by tokenize().
import { matchBrackets } from './tokenizer.js';

export class UnsupportedSqlError extends Error {
    constructor(message, sql = '') {
        super(`Unsupported SQL for this database: ${message}`);
        this.name = 'UnsupportedSqlError';
        this.code = 'DB_UNSUPPORTED_SQL';
        this.sql = String(sql).replace(/\s+/g, ' ').slice(0, 240);
    }
}

export const word = value => ({ t: 'word', v: value, u: value.toUpperCase() });
export const op = value => ({ t: 'op', v: value });
export const str = value => ({ t: 'string', v: `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`, mysql: true });
export const num = value => ({ t: 'number', v: String(value) });
export const ids = value => ({ t: 'qident', v: `\`${value}\``, name: value });

export const isOp = (token, ...values) => token?.t === 'op' && values.includes(token.v);
export const isWord = (token, ...values) => token?.t === 'word' && (values.length === 0 || values.includes(token.u));
export const isName = token => token?.t === 'word' || token?.t === 'qident';

// Words that can stand in front of a "(" without being a function name.
const NOT_FUNCTION = new Set(['IN', 'AND', 'OR', 'NOT', 'ON', 'WHEN', 'THEN', 'ELSE', 'WHERE', 'SELECT', 'AS', 'FROM', 'JOIN', 'USING', 'VALUES', 'SET', 'BY',
    'HAVING', 'LIKE', 'BETWEEN', 'UNION', 'ALL', 'ANY', 'WITH', 'INTO', 'RETURNING', 'DISTINCT', 'CASE', 'OVER', 'FILTER', 'LIMIT', 'OFFSET', 'INTERVAL', 'IS',
    'DO', 'UPDATE', 'DELETE', 'INSERT', 'TABLE', 'ONLY', 'RECURSIVE', 'EXCEPT', 'INTERSECT', 'WINDOW', 'FOR', 'BEGIN', 'END', 'XOR', 'ILIKE', 'REGEXP', 'DIV', 'MOD']);

export const pairs = tokens => matchBrackets(tokens);

/** Index where the primary expression that ends at `end` starts: a name chain (a.b.c), a call f(...), a bracket group, a CASE ... END, a literal or a parameter. */
export function primaryBefore(tokens, end, pair = pairs(tokens)) {
    const token = tokens[end];
    if (!token) throw new UnsupportedSqlError('an operand is missing');
    if (isOp(token, ')')) {
        let start = pair.get(end);
        if (isWord(tokens[start - 1]) && !NOT_FUNCTION.has(tokens[start - 1].u)) {
            start -= 1;
            while (isOp(tokens[start - 1], '.') && isName(tokens[start - 2])) start -= 2;
        }
        return start;
    }
    if (isOp(token, ']')) return primaryBefore(tokens, pair.get(end) - 1, pair);
    if (isWord(token, 'END')) {
        let depth = 0;
        for (let k = end; k >= 0; k--) {
            if (isWord(tokens[k], 'END')) depth++;
            else if (isWord(tokens[k], 'CASE') && --depth === 0) return k;
        }
        throw new UnsupportedSqlError('a CASE has no matching END');
    }
    if (['word', 'qident', 'param', 'number', 'string', 'expand'].includes(token.t)) {
        let start = end;
        while (isOp(tokens[start - 1], '.') && isName(tokens[start - 2])) start -= 2;
        return start;
    }
    throw new UnsupportedSqlError(`cannot find the start of the expression before "${token.v}"`);
}

/** Index where the primary expression that starts at `start` ends (inclusive). */
export function primaryAfter(tokens, start, pair = pairs(tokens)) {
    const token = tokens[start];
    if (!token) throw new UnsupportedSqlError('an operand is missing');
    if (isOp(token, '-', '+')) return primaryAfter(tokens, start + 1, pair);
    if (isOp(token, '(')) return pair.get(start);
    if (isWord(token, 'CASE')) {
        let depth = 0;
        for (let k = start; k < tokens.length; k++) {
            if (isWord(tokens[k], 'CASE')) depth++;
            else if (isWord(tokens[k], 'END') && --depth === 0) return k;
        }
        throw new UnsupportedSqlError('a CASE has no matching END');
    }
    if (isName(token)) {
        let end = start;
        if (isOp(tokens[end + 1], '(')) return pair.get(end + 1);
        while (isOp(tokens[end + 1], '.') && (isName(tokens[end + 2]) || isOp(tokens[end + 2], '*'))) end += 2;
        if (isOp(tokens[end + 1], '(')) return pair.get(end + 1);
        return end;
    }
    if (['param', 'number', 'string', 'expand'].includes(token.t)) return start;
    throw new UnsupportedSqlError(`cannot find the end of the expression after "${token.v}"`);
}

const ARITHMETIC = ['+', '-', '*', '/', '%', '||'];
/** Like primaryBefore, but also takes the arithmetic around it (a + b * c). */
export function expressionBefore(tokens, end, pair = pairs(tokens)) {
    let start = primaryBefore(tokens, end, pair);
    while (isOp(tokens[start - 1], ...ARITHMETIC) && start - 2 >= 0 && !isWord(tokens[start - 2], 'SELECT', 'WHERE', 'AND', 'OR', 'ON', 'THEN', 'WHEN', 'ELSE')) {
        start = primaryBefore(tokens, start - 2, pair);
    }
    return start;
}

export function expressionAfter(tokens, start, pair = pairs(tokens)) {
    let end = primaryAfter(tokens, start, pair);
    while (isOp(tokens[end + 1], ...ARITHMETIC) && tokens[end + 2]) end = primaryAfter(tokens, end + 2, pair);
    return end;
}

/** Splits tokens[from..to] (inclusive) at the commas that are not inside brackets. Returns arrays of tokens. */
export function splitTopLevel(tokens, from = 0, to = tokens.length - 1, separator = ',') {
    const out = [];
    let depth = 0; let current = [];
    for (let i = from; i <= to; i++) {
        const token = tokens[i];
        if (isOp(token, '(', '[')) depth++;
        else if (isOp(token, ')', ']')) depth--;
        if (depth === 0 && isOp(token, separator)) { out.push(current); current = []; continue; }
        current.push(token);
    }
    if (current.length || out.length) out.push(current);
    return out;
}

/** Index of the first token at bracket depth 0 (counted from `from`) that satisfies `test`, or -1. */
export function findTopLevel(tokens, test, from = 0, to = tokens.length - 1) {
    let depth = 0;
    for (let i = from; i <= to; i++) {
        const token = tokens[i];
        if (depth === 0 && test(token, i)) return i;
        if (isOp(token, '(', '[')) depth++;
        else if (isOp(token, ')', ']')) depth--;
    }
    return -1;
}

/** Same, but returns every match. */
export function findAllTopLevel(tokens, test, from = 0, to = tokens.length - 1) {
    const found = [];
    let depth = 0;
    for (let i = from; i <= to; i++) {
        const token = tokens[i];
        if (depth === 0 && test(token, i)) found.push(i);
        if (isOp(token, '(', '[')) depth++;
        else if (isOp(token, ')', ']')) depth--;
    }
    return found;
}

/** Tokens as text (for messages and for comparing a few shapes). */
export const textOf = tokens => tokens.map(token => token.v).join(' ');
