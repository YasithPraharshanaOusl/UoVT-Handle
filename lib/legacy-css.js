// Makes the site's CSS work on older Smart TV browsers (2020-2021 Samsung and LG sets run Chromium 68-79).
// A browser that does not know a selector or value throws that whole rule or declaration away. This file keeps the
// source CSS modern and adds what those browsers need when the file is served (lib/legacy-assets.js):
//   - esbuild lowers what it can, and `inset` lists it leaves are written out as top, right, bottom and left;
//   - `:is(a, b)` and `:not(a, b)` become plain selector lists (Chromium before 88 drops the whole rule);
//   - a declaration that uses min(), max() or clamp() gets a plain fallback line before it (Chromium before 79);
//   - a flex container that uses `gap` gets spacing rules under `html.no-flex-gap`, a class that
//     pages/js/tv-polyfills.js sets only in browsers that ignore flex `gap` (Chromium before 84).
// Modern browsers use the original lines (the fallbacks come first and are overridden) and never match `.no-flex-gap`.
import esbuild from 'esbuild';

export const LEGACY_TARGET = 'chrome68';
const MAX_EXPANSION = 200; // the tone rules of banners.css and theme.css expand to 126 selectors; gzip makes the repeats cheap
// A TV browser reports a 1920 x 1080 screen; this is only used to pick a fallback among vw / vh values.
const VIEWPORT = { vw: 19.2, vh: 10.8, vmin: 10.8, vmax: 19.2, rem: 16, px: 1 };
const NESTING_AT_RULES = new Set(['media', 'supports', 'layer', 'container', 'document']);

// ---------- reading ----------
function skipString(text, index) {
    const quote = text[index];
    let i = index + 1;
    while (i < text.length && text[i] !== quote) i += text[i] === '\\' ? 2 : 1;
    return i;
}

function stripComments(css) {
    let out = '';
    for (let i = 0; i < css.length; i += 1) {
        const ch = css[i];
        if (ch === '"' || ch === "'") { const end = skipString(css, i); out += css.slice(i, end + 1); i = end; continue; }
        if (ch === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 1; continue; }
        out += ch;
    }
    return out;
}

function matchBrace(css, open) {
    let depth = 0;
    for (let i = open; i < css.length; i += 1) {
        const ch = css[i];
        if (ch === '"' || ch === "'") { i = skipString(css, i); continue; }
        if (ch === '{') depth += 1;
        else if (ch === '}') { depth -= 1; if (depth === 0) return i; }
    }
    return css.length;
}

// Splits at `separator` where it is not inside (), [] or a string.
export function splitTopLevel(text, separator) {
    const parts = [];
    let depth = 0, start = 0;
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === '"' || ch === "'") { i = skipString(text, i); continue; }
        if (ch === '(' || ch === '[') depth += 1;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        else if (ch === separator && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
    }
    parts.push(text.slice(start));
    return parts;
}

function matchParen(text, open) {
    let depth = 0;
    for (let i = open; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === '"' || ch === "'") { i = skipString(text, i); continue; }
        if (ch === '(') depth += 1;
        else if (ch === ')') { depth -= 1; if (depth === 0) return i; }
    }
    return -1;
}

function readStatements(css) {
    const out = [];
    let start = 0, paren = 0;
    for (let i = 0; i < css.length; i += 1) {
        const ch = css[i];
        if (ch === '"' || ch === "'") { i = skipString(css, i); continue; }
        if (ch === '(') paren += 1;
        else if (ch === ')') paren = Math.max(0, paren - 1);
        else if (paren === 0 && ch === '{') {
            const end = matchBrace(css, i);
            out.push({ prelude: css.slice(start, i).trim(), body: css.slice(i + 1, end) });
            i = end; start = end + 1;
        } else if (paren === 0 && ch === ';') {
            out.push({ prelude: css.slice(start, i).trim(), body: null });
            start = i + 1;
        }
    }
    const rest = css.slice(start).trim();
    if (rest) out.push({ prelude: rest, body: null });
    return out;
}

function hasNestedBlock(body) {
    for (let i = 0; i < body.length; i += 1) {
        if (body[i] === '"' || body[i] === "'") { i = skipString(body, i); continue; }
        if (body[i] === '{') return true;
    }
    return false;
}

function readDeclarations(body) {
    return splitTopLevel(body, ';').map(text => text.trim()).filter(Boolean).map(text => {
        const colon = text.indexOf(':');
        if (colon < 1) return { text, name: '', value: '' };
        return { text, name: text.slice(0, colon).trim().toLowerCase(), value: text.slice(colon + 1).trim() };
    });
}

// ---------- selectors ----------
// :is(a, b) -> a, b ; :not(a, b) -> :not(a):not(b). Returns the list of plain selectors.
function expandOne(selector) {
    const re = /:(is|where|not)\(/g;
    let m;
    while ((m = re.exec(selector))) {
        const open = m.index + m[0].length - 1;
        const close = matchParen(selector, open);
        if (close < 0) return [selector];
        const args = splitTopLevel(selector.slice(open + 1, close), ',').map(a => a.trim()).filter(Boolean);
        const before = selector.slice(0, m.index), after = selector.slice(close + 1);
        if (m[1] === 'not') {
            const expanded = args.flatMap(arg => expandOne(arg));
            const simple = args.length === 1 && expanded.length === 1 && expanded[0] === args[0];
            if (simple) continue;
            return expandOne(before + expanded.map(arg => ':not(' + arg + ')').join('') + after);
        }
        return args.flatMap(arg => expandOne(before + arg + after));
    }
    return [selector];
}

export function expandSelectorList(selectorText) {
    const parts = splitTopLevel(selectorText, ',').map(s => s.trim()).filter(Boolean);
    const out = parts.flatMap(expandOne);
    if (out.length > MAX_EXPANSION) throw new Error('selector list too long');
    return [...new Set(out)];
}

// ---------- min() / max() / clamp() fallbacks ----------
function readLength(text) {
    const m = /^(-?\d*\.?\d+)(px|rem|vw|vh|vmin|vmax)$/i.exec(text.trim());
    if (!m) return null;
    return { px: parseFloat(m[1]) * VIEWPORT[m[2].toLowerCase()], text: text.trim() };
}

// A plain length, or a sum like "0.8rem + 1vw". Returns { px, text } or null.
function readTerm(text) {
    const single = readLength(text);
    if (single) return single;
    const tokens = text.trim().split(/\s+([+-])\s+/);
    if (tokens.length < 3) return null;
    let px = 0, sign = 1;
    for (let i = 0; i < tokens.length; i += 1) {
        if (i % 2 === 1) { sign = tokens[i] === '-' ? -1 : 1; continue; }
        const length = readLength(tokens[i]);
        if (!length) return null;
        px += (i === 0 ? 1 : sign) * length.px;
    }
    return { px, text: 'calc(' + text.trim() + ')' };
}

function resolveCall(name, args) {
    const isPercent = arg => /%$/.test(arg.trim());
    if (name === 'clamp') {
        if (args.length !== 3) return null;
        const [low, preferred, high] = args.map(readTerm);
        if (!low || !preferred || !high) return null;
        if (preferred.px < low.px) return low.text;
        if (preferred.px > high.px) return high.text;
        return preferred.text;
    }
    // min(100%, 20rem) on a TV: the percentage is the container, so the fixed length is the one that limits it.
    const terms = args.filter(arg => !isPercent(arg)).map(readTerm);
    if (!terms.length || terms.some(term => !term)) return null;
    if (name === 'max' && terms.length !== args.length) return null;
    const pick = terms.reduce((best, term) => (name === 'min' ? term.px < best.px : term.px > best.px) ? term : best);
    return pick.text;
}

export function mathFallback(value) {
    if (/var\(|env\(|attr\(/.test(value)) return null;
    let text = value, changed = false;
    for (let guard = 0; guard < 12; guard += 1) {
        // innermost call first: a min/max/clamp whose arguments hold no further call
        const re = /(?<![\w-])(min|max|clamp)\(/g;
        let m, replaced = false;
        while ((m = re.exec(text))) {
            const open = m.index + m[0].length - 1;
            const close = matchParen(text, open);
            if (close < 0) return null;
            const inner = text.slice(open + 1, close);
            if (/(?<![\w-])(?:min|max|clamp)\(/.test(inner)) continue;
            const result = resolveCall(m[1], splitTopLevel(inner, ',').map(a => a.trim()));
            if (!result) return null;
            text = text.slice(0, m.index) + result + text.slice(close + 1);
            replaced = changed = true;
            break;
        }
        if (!replaced) break;
    }
    if (!changed || /(?<![\w-])(?:min|max|clamp)\(/.test(text)) return null;
    return text;
}

// ---------- flex gap ----------
const stripImportant = value => value.replace(/\s*!important$/i, '');

function flowOf(get) {
    return ((get('flex-flow') || { value: '' }).value + ' ' + (get('flex-direction') || { value: '' }).value + ' ' + (get('flex-wrap') || { value: '' }).value).toLowerCase();
}

function flexGapRules(selectors, declarations, flexFlows) {
    const get = name => declarations.find(d => d.name === name);
    const display = get('display');
    const isFlex = display && /^(?:inline-)?flex$/i.test(stripImportant(display.value));
    if (isFlex) for (const selector of selectors) flexFlows.set(selector, flowOf(get));
    const gap = get('gap') || get('grid-gap');
    if (!gap && !get('row-gap') && !get('column-gap')) return '';
    // a rule that only changes the gap (inside @media, say) uses the flow of the earlier rule for the same selector
    const remembered = !isFlex && !display && selectors.length && selectors.every(s => flexFlows.has(s)) ? flexFlows.get(selectors[0]) : null;
    if (!isFlex && remembered === null) return '';
    let rowGap = '0', columnGap = '0';
    if (gap) {
        const values = stripImportant(gap.value).split(/\s+(?![^(]*\))/).filter(Boolean);
        rowGap = values[0]; columnGap = values[1] || values[0];
    }
    if (get('row-gap')) rowGap = stripImportant(get('row-gap').value);
    if (get('column-gap')) columnGap = stripImportant(get('column-gap').value);
    const flow = isFlex ? flowOf(get) : remembered;
    const column = /\bcolumn/.test(flow);
    const reverse = /\brow-reverse\b/.test(flow);
    const wrap = /\bwrap(?:-reverse)?\b/.test(flow);
    const targets = selectors.filter(s => !s.includes('::') && !/:(?:before|after)\b/.test(s));
    if (!targets.length) return '';
    const withTail = tail => targets.map(s => 'html.no-flex-gap ' + s + tail).join(',');
    let out = '';
    if (column) {
        if (rowGap !== '0') out += withTail(' > * + *') + '{margin-top:' + rowGap + '}';
    } else {
        if (columnGap !== '0') out += withTail(' > * + *') + '{margin-' + (reverse ? 'right' : 'left') + ':' + columnGap + '}';
        if (wrap && rowGap !== '0') out += withTail(' > *') + '{margin-bottom:' + rowGap + '}';
    }
    return out;
}

// Sides on which a rule sets `auto` margins (they push an item to the far edge). The gap fallback above would
// otherwise win over them, so these rules are repeated under html.no-flex-gap after the fallbacks.
function autoMarginSides(declarations) {
    const sides = new Set();
    for (const { name, value } of declarations) {
        const v = stripImportant(value).trim().toLowerCase();
        if (name === 'margin-left' && v === 'auto') sides.add('left');
        else if (name === 'margin-right' && v === 'auto') sides.add('right');
        else if (name === 'margin-top' && v === 'auto') sides.add('top');
        else if (name === 'margin') {
            const t = v.split(/\s+(?![^(]*\))/);
            const [top, right, , left] = t.length === 1 ? [t[0], t[0], t[0], t[0]] : t.length === 2 ? [t[0], t[1], t[0], t[1]] : t.length === 3 ? [t[0], t[1], t[2], t[1]] : t;
            if (top === 'auto') sides.add('top');
            if (right === 'auto') sides.add('right');
            if (left === 'auto') sides.add('left');
        }
    }
    return [...sides];
}

// ---------- inset ----------
// esbuild lowers `inset: 0`, but leaves a list with `auto` or a variable. Chromium before 87 does not know `inset` at all, so the four
// sides are written out first; the original line stays after them and wins where it is understood.
function insetSides(value) {
    const important = /\s*!important$/i.test(value) ? ' !important' : '';
    const parts = splitTopLevel(stripImportant(value).trim().replace(/\s+/g, ' '), ' ').filter(Boolean);
    if (!parts.length || parts.length > 4) return null;
    const [top, right = top, bottom = top, left = right] = parts;
    return ['top:' + top + important, 'right:' + right + important, 'bottom:' + bottom + important, 'left:' + left + important];
}

// ---------- rewriting ----------
function rewriteRule(prelude, body, state) {
    if (hasNestedBlock(body)) return prelude + '{' + body + '}';
    const declarations = readDeclarations(body);
    let selectorText = prelude;
    try {
        if (/:(?:is|where|not)\(/.test(prelude)) selectorText = expandSelectorList(prelude).join(',');
    } catch { selectorText = prelude; }
    const lines = [];
    for (const declaration of declarations) {
        if (declaration.name === 'inset') lines.push(...(insetSides(declaration.value) || []));
        if (declaration.name && !declaration.name.startsWith('--') && /(?<![\w-])(?:min|max|clamp)\(/.test(declaration.value)) {
            const fallback = mathFallback(declaration.value);
            if (fallback) lines.push(declaration.name + ':' + fallback);
        }
        lines.push(declaration.text);
    }
    const selectors = splitTopLevel(selectorText, ',').map(s => s.trim()).filter(Boolean);
    const gapRules = flexGapRules(selectors, declarations, state.flexFlows);
    const sides = autoMarginSides(declarations);
    const plain = selectors.filter(s => !s.includes('::') && !/:(?:before|after)\b/.test(s));
    if (sides.length && plain.length) state.autoMargins.push(plain.map(s => 'html.no-flex-gap ' + s).join(',') + '{' + sides.map(side => 'margin-' + side + ':auto').join(';') + '}');
    return selectorText + '{' + lines.join(';') + '}' + gapRules;
}

function rewriteStatements(statements, flexFlows) {
    const state = { autoMargins: [], flexFlows: flexFlows || new Map() };
    const out = statements.map(({ prelude, body }) => {
        if (body === null) return prelude + ';';
        if (prelude.startsWith('@')) {
            const name = (/^@([\w-]+)/.exec(prelude) || [])[1] || '';
            if (!NESTING_AT_RULES.has(name.toLowerCase())) return prelude + '{' + body + '}';
            return prelude + '{' + rewriteStatements(readStatements(body), state.flexFlows) + '}';
        }
        return rewriteRule(prelude, body, state);
    }).join('');
    // repeated after the fallbacks of the same block, so an equal-strength rule that comes later wins
    return out + state.autoMargins.join('');
}

export function lowerCss(css) {
    const lowered = esbuild.transformSync(css, { loader: 'css', target: LEGACY_TARGET, legalComments: 'none', charset: 'utf8' }).code;
    return rewriteStatements(readStatements(stripComments(lowered))) + '\n';
}
