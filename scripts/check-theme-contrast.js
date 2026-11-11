// Theme contrast contract: reads pages/css/tokens.css and checks every colour pair that is used together.
// Run:  node scripts/check-theme-contrast.js        (also runs inside `npm test` through tests/theme-contrast.test.js)
// Limits: body text 4.5:1 minimum (7:1 is the target and is only reported), large text / icons / borders 3:1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TOKENS_FILE = path.join(root, 'pages/css/tokens.css');
export const TONES = ['rose', 'lavender', 'eyecare', 'sepia', 'ocean', 'forest', 'sunset'];
export const THEMES = ['light', 'dark', 'night', ...TONES];
export const MIN_TEXT = 4.5;
export const TARGET_TEXT = 7;
export const MIN_LARGE = 3;

// text colour token -> surfaces it is allowed to sit on
const SURFACES = ['bg', 'surface', 'surface-muted', 'soft'];
export const PAIRS = [
    ...['text', 'muted', 'accent-dark'].flatMap((fg) => SURFACES.map((bg) => ({ fg, bg, min: MIN_TEXT, kind: 'text' }))),
    { fg: 'on-accent', bg: 'accent', min: MIN_TEXT, kind: 'text' },
    { fg: 'accent', bg: 'bg', min: MIN_LARGE, kind: 'large' },
    { fg: 'accent', bg: 'surface', min: MIN_LARGE, kind: 'large' },
    { fg: 'focus', bg: 'bg', min: MIN_LARGE, kind: 'large' },
    { fg: 'focus', bg: 'surface', min: MIN_LARGE, kind: 'large' },
    ...['success', 'warning', 'danger'].map((name) => ({ fg: `${name}-text`, bg: `${name}-soft`, min: MIN_TEXT, kind: 'text' })),
];

/** Every `selector { --a: b; }` block in the file, as [selector, {name: value}]. */
export function parseBlocks(css) {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = [];
    for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const vars = {};
        for (const decl of match[2].matchAll(/--t-([a-z-]+)\s*:\s*([^;]+);/g)) vars[decl[1]] = decl[2].trim();
        blocks.push([match[1].replace(/\s+/g, ' ').trim(), vars]);
    }
    return blocks;
}

/** The finished token set of one theme: Light base, then the theme's own block (Night sits on top of Dark). */
export function resolveTheme(blocks, name) {
    const find = (selector) => (blocks.find(([s]) => s === selector) || [null, null])[1];
    const layers = [find(':root')];
    if (name === 'dark' || name === 'night') layers.push(find('html[data-theme="dark"]'));
    if (name === 'night') layers.push(find('html[data-theme="dark"][data-tone="warm"]'));
    if (TONES.includes(name)) layers.push(find(`html[data-tone="${name}"]`));
    if (layers.some((layer) => !layer)) return null;
    const tokens = Object.assign({}, ...layers);
    // `var(--t-x)` inside a token (for example --t-focus) resolves against the same theme
    for (const key of Object.keys(tokens)) {
        const ref = /^var\(--t-([a-z-]+)\)$/.exec(tokens[key]);
        if (ref && tokens[ref[1]]) tokens[key] = tokens[ref[1]];
    }
    return tokens;
}

export function parseHex(value) {
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
    if (!match) return null;
    let hex = match[1];
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

export function luminance([r, g, b]) {
    const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a, b) {
    const [hi, lo] = [luminance(parseHex(a)), luminance(parseHex(b))].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** Returns { rows, failures }: one row per theme and pair. A missing or non-hex token is a failure too. */
export function checkTokens(css = fs.readFileSync(TOKENS_FILE, 'utf8')) {
    const blocks = parseBlocks(css);
    const rows = [];
    const failures = [];
    for (const theme of THEMES) {
        const tokens = resolveTheme(blocks, theme);
        if (!tokens) { failures.push(`${theme}: no token block in tokens.css`); continue; }
        for (const pair of PAIRS) {
            const fg = tokens[pair.fg];
            const bg = tokens[pair.bg];
            if (!parseHex(fg) || !parseHex(bg)) { failures.push(`${theme}: --t-${pair.fg} or --t-${pair.bg} is missing or not a hex colour`); continue; }
            const ratio = contrastRatio(fg, bg);
            const row = { theme, fg: pair.fg, bg: pair.bg, ratio, min: pair.min, kind: pair.kind, meetsTarget: pair.kind !== 'text' || ratio >= TARGET_TEXT };
            rows.push(row);
            if (ratio < pair.min) failures.push(`${theme}: --t-${pair.fg} on --t-${pair.bg} is ${ratio.toFixed(2)}:1, needs ${pair.min}:1`);
        }
    }
    return { rows, failures };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { rows, failures } = checkTokens();
    const lowest = {};
    for (const row of rows) if (!lowest[row.theme] || row.ratio / row.min < lowest[row.theme].ratio / lowest[row.theme].min) lowest[row.theme] = row;
    for (const theme of THEMES) {
        const row = lowest[theme];
        if (row) console.log(`${theme.padEnd(9)} tightest pair: --t-${row.fg} on --t-${row.bg} = ${row.ratio.toFixed(2)}:1 (limit ${row.min}:1)`);
    }
    const underTarget = rows.filter((r) => !r.meetsTarget).length;
    console.log(`${rows.length} pairs checked, ${underTarget} below the 7:1 target (reported only).`);
    if (failures.length) { console.error('\nFAIL\n' + failures.join('\n')); process.exit(1); }
    console.log('PASS');
}
