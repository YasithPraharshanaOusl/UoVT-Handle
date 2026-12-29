// Tests for the theme token foundation (pages/css/tokens.css) and the contrast contract.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { checkTokens, contrastRatio, parseBlocks, resolveTheme, THEMES, TONES, PAIRS } from '../scripts/check-theme-contrast.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('contrast maths matches known values', () => {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
    assert.equal(contrastRatio('#777777', '#777777'), 1);
    assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.02); // the well-known "just passes AA" grey
    assert.equal(contrastRatio('#fff', '#000').toFixed(1), '21.0'); // short hex works
});

test('every theme passes the contrast contract', () => {
    const { rows, failures } = checkTokens();
    assert.deepEqual(failures, []);
    assert.equal(rows.length, THEMES.length * PAIRS.length);
});

test('the checker really fails a bad pair (it is not always green)', () => {
    const css = read('pages/css/tokens.css').replace('--t-muted: #a5b0c6', '--t-muted: #3a4560'); // dark grey text on the dark page
    const { failures } = checkTokens(css);
    assert.ok(failures.some((line) => line.startsWith('dark: --t-muted on --t-bg')), failures.join('\n'));
    const missing = checkTokens(read('pages/css/tokens.css').replace(/html\[data-tone="sepia"\] \{/, 'html[data-tone="sepia-x"] {'));
    assert.ok(missing.failures.some((line) => line.startsWith('sepia:')));
});

test('every theme defines its full colour set and Night sits on top of Dark', () => {
    const blocks = parseBlocks(read('pages/css/tokens.css'));
    const needed = ['accent', 'accent-dark', 'soft', 'border', 'bg', 'text', 'muted', 'surface', 'surface-muted', 'on-accent', 'grad', 'glow'];
    for (const theme of THEMES) {
        const tokens = resolveTheme(blocks, theme);
        assert.ok(tokens, theme);
        for (const name of needed) assert.ok(tokens[name], `${theme} has --t-${name}`);
    }
    assert.equal(resolveTheme(blocks, 'night').bg, '#15110d');
    assert.equal(resolveTheme(blocks, 'dark').bg, '#0f1420');
    assert.equal(resolveTheme(blocks, 'dark').focus, '#93c5fd');
    assert.equal(resolveTheme(blocks, 'rose').focus, resolveTheme(blocks, 'rose')['accent-dark']); // var(--t-focus) follows the theme
});

test('tone colours are defined only in tokens.css, never again in another stylesheet', () => {
    const css = fs.readdirSync(path.join(root, 'pages/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css');
    for (const file of css) {
        const text = read(`pages/css/${file}`);
        assert.ok(!/html\[data-tone="[a-z]+"\]\s*\{[^}]*--t-bg\s*:/.test(text), `${file} defines a palette`);
        assert.ok(!/(^|\n)\s*--t-(bg|text|muted|surface|accent)\s*:/.test(text), `${file} sets a theme token`);
    }
    for (const tone of TONES) assert.equal((read('pages/css/tokens.css').match(new RegExp(`html\\[data-tone="${tone}"\\] \\{`, 'g')) || []).length, 1, tone);
});

test('tokens.css is balanced, has no !important and keeps the 2 KB gzip size small', () => {
    const css = read('pages/css/tokens.css');
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
    assert.ok(!/!important/.test(css));
    assert.ok(zlib.gzipSync(css).length < 3000, `gzip ${zlib.gzipSync(css).length} bytes`);
});

test('the page head loads tokens.css before theme.css, and the service worker keeps it', () => {
    const server = read('server.js');
    const tokens = server.indexOf('/css/tokens.css');
    assert.ok(tokens > 0 && tokens < server.indexOf('/css/theme.css'));
    assert.ok(read('pages/sw.js').includes("'/css/tokens.css'"));
});

test('theme-boot page colours are the --t-bg of each tone in tokens.css', () => {
    const boot = read('pages/js/theme-boot.js');
    const blocks = parseBlocks(read('pages/css/tokens.css'));
    const map = /TONE_COLORS = (\{[^}]*\})/.exec(boot)[1];
    const colours = Object.fromEntries([...map.matchAll(/(\w+):\s*'(#[0-9a-f]{6})'/g)].map((m) => [m[1], m[2]]));
    for (const tone of TONES) assert.equal(colours[tone], resolveTheme(blocks, tone).bg, tone);
});

test('translator V2 scoped palettes meet the same contrast contract', () => {
    const blocks = parseBlocks(read('pages/css/tokens.css'));
    const find = selector => blocks.find(([name]) => name === selector)?.[1];
    const base = find('.trn-v2');
    assert.ok(base);
    for (const theme of ['light','dark','eyecare','contrast']) {
        const overrides = theme === 'light' ? {} : find(`.trn-v2[data-workspace-theme="${theme}"]`);
        assert.ok(overrides, theme);
        const tokens = {...resolveTheme(blocks,'light'), ...base, ...overrides};
        for (const pair of PAIRS) assert.ok(contrastRatio(tokens[pair.fg],tokens[pair.bg]) >= pair.min, `${theme}: ${pair.fg} on ${pair.bg}`);
    }
});
