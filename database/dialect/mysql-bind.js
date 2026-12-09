// Fills a compiled statement ("parts") with the parameter values and returns the text MySQL runs.
// Values are escaped by the driver's own escaping (utf8mb4 connection, backslash escapes on), exactly what `mysql2` does for query(sql, values),
// but done here so that a "?" inside a string literal of the statement is never mistaken for a placeholder.
import mysql from 'mysql2';

/** JS value -> a value the escaper understands: undefined -> null, arrays and plain objects -> JSON text, bigint -> text. */
export function coerce(value) {
    if (value === undefined) return null;
    if (value === null || typeof value !== 'object') return typeof value === 'bigint' ? value.toString() : value;
    if (value instanceof Date || Buffer.isBuffer(value)) return value;
    return JSON.stringify(value);
}

export const literal = value => mysql.escape(coerce(value), false, 'Z');

function intLiteral(value) {
    const number = Math.trunc(Number(value));
    if (!Number.isFinite(number) || number < 0) throw new RangeError('LIMIT and OFFSET need a whole number of 0 or more');
    return String(number);
}

/** parts: strings, { p } parameter, { expand } array as a list, { rt } text decided at run time. */
export function bind(parts, params = [], runtime = {}) {
    let text = '';
    for (const part of parts) {
        if (typeof part === 'string') { text += part; continue; }
        if (part.p !== undefined) { text += part.int ? intLiteral(params[part.p]) : literal(params[part.p]); continue; }
        if (part.expand !== undefined) {
            const value = params[part.expand];
            const list = Array.isArray(value) ? value : (value === null || value === undefined ? [] : [value]);
            text += list.length ? list.map(literal).join(', ') : (part.negative ? 'SELECT 1 FROM DUAL WHERE FALSE' : 'NULL');
            continue;
        }
        if (part.rt !== undefined) text += runtime[part.rt] ?? '';
    }
    return text;
}
