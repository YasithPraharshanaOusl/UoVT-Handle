// SQL tokenizer: splits a statement into tokens WITHOUT touching anything inside string literals, quoted names, dollar-quoted text or comments.
// The MySQL translator works on these tokens, so a "$1" or a word like "public." inside a string is never changed by mistake.
//
//   token = { t: type, v: text }     t: ws | comment | string | qident | dollar | param | number | word | op
//   words also carry u (upper case) for keyword checks.  tokenize(sql).map(t => t.v).join('') === sql  (nothing is lost)

const OPERATORS = ['#>>', '->>', '!~*', '::', '||', '->', '#>', '@>', '<@', '&&', '<=', '>=', '<>', '!=', '!~', '~*', '<=>', '=>', ':='];
const WORD_START = /[\p{L}_]/u;
const WORD_PART = /[\p{L}\p{N}_$]/u;

export function tokenize(sql) {
    const text = String(sql);
    const out = [];
    let i = 0;
    const n = text.length;
    const push = (t, start, end) => {
        const v = text.slice(start, end);
        out.push(t === 'word' ? { t, v, u: v.toUpperCase() } : { t, v });
    };
    while (i < n) {
        const ch = text[i];
        const next = text[i + 1];
        if (/\s/.test(ch)) {
            let j = i + 1;
            while (j < n && /\s/.test(text[j])) j++;
            push('ws', i, j); i = j; continue;
        }
        if (ch === '-' && next === '-') {
            let j = i + 2;
            while (j < n && text[j] !== '\n') j++;
            push('comment', i, j); i = j; continue;
        }
        if (ch === '/' && next === '*') {
            const end = text.indexOf('*/', i + 2);
            const j = end === -1 ? n : end + 2;
            push('comment', i, j); i = j; continue;
        }
        if (ch === "'") {
            let j = i + 1;
            while (j < n) {
                if (text[j] === "'" && text[j + 1] === "'") { j += 2; continue; }
                if (text[j] === "'") { j++; break; }
                j++;
            }
            push('string', i, j); i = j; continue;
        }
        if (ch === '"' || ch === '`') {
            let j = i + 1;
            while (j < n) {
                if (text[j] === ch && text[j + 1] === ch) { j += 2; continue; }
                if (text[j] === ch) { j++; break; }
                j++;
            }
            push('qident', i, j); i = j; continue;
        }
        if (ch === '$') {
            let j = i + 1;
            if (/\d/.test(text[j] || '')) {
                while (j < n && /\d/.test(text[j])) j++;
                push('param', i, j); i = j; continue;
            }
            // dollar-quoted text: $$ ... $$ or $tag$ ... $tag$
            const tag = /^\$[\p{L}_]*\$/u.exec(text.slice(i));
            if (tag) {
                const end = text.indexOf(tag[0], i + tag[0].length);
                const stop = end === -1 ? n : end + tag[0].length;
                push('dollar', i, stop); i = stop; continue;
            }
        }
        if (/\d/.test(ch) || (ch === '.' && /\d/.test(next || ''))) {
            let j = i;
            while (j < n && /[\d.]/.test(text[j])) j++;
            if (/[eE]/.test(text[j] || '') && /[\d+-]/.test(text[j + 1] || '')) { j += 2; while (j < n && /\d/.test(text[j])) j++; }
            push('number', i, j); i = j; continue;
        }
        if (WORD_START.test(ch)) {
            let j = i + 1;
            while (j < n && WORD_PART.test(text[j])) j++;
            // E'...' and U&'...' string prefixes belong to the string that follows
            const word = text.slice(i, j);
            if (/^[eE]$/.test(word) && text[j] === "'") {
                let k = j + 1;
                while (k < n) {
                    if (text[k] === '\\') { k += 2; continue; }
                    if (text[k] === "'" && text[k + 1] === "'") { k += 2; continue; }
                    if (text[k] === "'") { k++; break; }
                    k++;
                }
                push('string', i, k); i = k; continue;
            }
            if (/^[uU]$/.test(word) && text[j] === '&' && text[j + 1] === "'") {
                let k = j + 2;
                while (k < n) {
                    if (text[k] === "'" && text[k + 1] === "'") { k += 2; continue; }
                    if (text[k] === "'") { k++; break; }
                    k++;
                }
                push('string', i, k); i = k; continue;
            }
            push('word', i, j); i = j; continue;
        }
        const operator = OPERATORS.find(candidate => text.startsWith(candidate, i));
        if (operator) { push('op', i, i + operator.length); i += operator.length; continue; }
        push('op', i, i + 1); i++;
    }
    return out;
}

export const isSpace = token => token.t === 'ws' || token.t === 'comment';
export const isWord = (token, ...words) => token?.t === 'word' && (words.length === 0 || words.includes(token.u));
export const isOp = (token, ...ops) => token?.t === 'op' && ops.includes(token.v);

/** The tokens with whitespace and comments removed, each with its position in `tokens` (so a rewrite can still splice the original array). */
export function significant(tokens) {
    const result = [];
    tokens.forEach((token, index) => { if (!isSpace(token)) result.push({ ...token, index }); });
    return result;
}

/** For every "(" the index of its ")" (and the other way round), over a token array. Unbalanced brackets throw. */
export function matchBrackets(tokens) {
    const pair = new Map();
    const stack = [];
    tokens.forEach((token, index) => {
        if (token.t !== 'op') return;
        if (token.v === '(' || token.v === '[') stack.push(index);
        else if (token.v === ')' || token.v === ']') {
            const open = stack.pop();
            if (open === undefined) throw new Error('SQL has an unmatched closing bracket');
            pair.set(open, index); pair.set(index, open);
        }
    });
    if (stack.length) throw new Error('SQL has an unmatched opening bracket');
    return pair;
}

/** Decodes the body of a PostgreSQL U&'...' string (\XXXX and \+XXXXXX escapes) or returns the plain text of a '...' string. */
export function stringValue(token) {
    const raw = token.v;
    const unicode = /^[uU]&'/.test(raw);
    const body = raw.replace(/^[eEuU]?&?'/, '').replace(/'$/, '').replace(/''/g, "'");
    if (!unicode) return body;
    return body.replace(/\\\+([0-9a-fA-F]{6})|\\([0-9a-fA-F]{4})/g, (_, long, short) => String.fromCodePoint(parseInt(long || short, 16)));
}

/** A MySQL string literal for plain text (quotes and backslashes escaped). */
export const quoteString = value => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
