// Ratchet for the move to theme tokens: the number of raw hex colours in each stylesheet may go down, never up.
// A hex inside a token fallback, var(--t-x, #abc), does not count (it is the safe default for pages without tokens.css).
// When you migrate a file, lower its number in tests/css-colour-baseline.json (the test prints which ones can be lowered).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cssDir = path.join(root, 'pages/css');
const EXEMPT = new Set(['tokens.css', 'birthday.css']); // palettes and the festive card own their colours
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'tests/css-colour-baseline.json'), 'utf8'));

export function rawHexCount(css) {
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const noFallbacks = noComments.replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'var(--x)');
    return (noFallbacks.match(/#[0-9a-fA-F]{3,8}\b(?![\w-])/g) || []).length;
}

test('counting ignores comments and token fallbacks', () => {
    assert.equal(rawHexCount('a{color:#fff}/* #000 */ b{color:var(--t-text, #333)}'), 1);
    assert.equal(rawHexCount('a{background:#a1b2c3;border:1px solid #abc}'), 2);
});

test('no stylesheet has more raw hex colours than its baseline', () => {
    const files = fs.readdirSync(cssDir).filter((f) => f.endsWith('.css') && !EXEMPT.has(f));
    const over = [];
    const lowerable = [];
    for (const file of files) {
        const count = rawHexCount(fs.readFileSync(path.join(cssDir, file), 'utf8'));
        const limit = baseline[file];
        if (limit === undefined) over.push(`${file}: new stylesheet has ${count} raw hex colours, add it to the baseline (use tokens instead)`);
        else if (count > limit) over.push(`${file}: ${count} raw hex colours, baseline ${limit}`);
        else if (count < limit) lowerable.push(`${file} ${limit} -> ${count}`);
    }
    if (lowerable.length) console.log('# baseline can be lowered: ' + lowerable.join(', '));
    assert.deepEqual(over, []);
});

test('the migrated shell stylesheet keeps token pairs with safe fallbacks', () => {
    const css = fs.readFileSync(path.join(cssDir, 'global.css'), 'utf8');
    assert.match(css, /\.navbar \{[^}]*background: var\(--t-surface, #fff\)/);
    assert.match(css, /\.logo \{\s*color: var\(--t-text, #333\)/);
    assert.match(css, /\.content \{[^}]*background-color: var\(--t-surface, #fff\)/);
    assert.match(css, /aside ul li a:hover,\s*aside ul li a\.active \{[^}]*background-color: var\(--t-accent, #007bff\);\s*color: var\(--t-on-accent, #fff\)/);
});

test('content stylesheet pairs follow the tokens and no dark override fights them', () => {
    const css = fs.readFileSync(path.join(cssDir, 'content.css'), 'utf8');
    // a button on the accent colour always uses the matching on-accent text colour
    assert.match(css, /background: var\(--t-accent, #1d4ed8\);\s*color: var\(--t-on-accent, #fff\)/);
    assert.match(css, /color: var\(--t-text, #102a43\)/);
    assert.match(css, /color: var\(--t-muted, #627d98\)/);
    assert.match(css, /border: 1px solid var\(--t-border, #e2e8f0\)/);
    // the hero button (white pill on a gradient) keeps its own colours
    assert.match(css, /\.services-button \{[^}]*background: #fff;[^}]*color: #173f70/);
    // an old dark rule forced white text on the (now themed) accent button: it must stay gone
    const theme = fs.readFileSync(path.join(cssDir, 'theme.css'), 'utf8');
    assert.ok(!/data-theme="dark"\] \.services-cta \.services-button/.test(theme));
});

test('account stylesheet reads text, surface and border tokens, and fixed-background rules keep their colours', () => {
    const css = fs.readFileSync(path.join(cssDir, 'account.css'), 'utf8');
    assert.match(css, /color: var\(--t-text, #102a43\)/);
    assert.match(css, /color: var\(--t-muted, #627d98\)/);
    assert.match(css, /background: var\(--t-surface, #fff\)/);
    // text on a fixed light background must not follow the theme (it would turn light on light in Dark)
    assert.match(css, /\.student-auth-page \.site-footer \{[^}]*background: #f5f6ef;[^}]*color: #576176/);
});

test('chat widget base rules follow the tokens and keep the dark overrides', () => {
    const css = fs.readFileSync(path.join(cssDir, 'support-widget.css'), 'utf8');
    assert.match(css, /\.support-panel p \{[^}]*color: var\(--t-muted, #526579\)/);
    assert.match(css, /\.support-msg \{[^}]*background: var\(--t-surface-muted, #eef3f9\); color: var\(--t-text, #17324d\)/);
    // the student bubble keeps its green with white text (--sw-brand #15803d on --sw-on-brand #fff is 5:1); the dark overrides stay (they win by specificity)
    assert.match(css, /--sw-brand: #15803d;[^\n]*--sw-on-brand: #fff;/);
    assert.match(css, /\.support-msg\.from-student[^}]*background: var\(--sw-brand\); color: var\(--sw-on-brand\)/);
    assert.match(css, /html\[data-theme="dark"\] \.support-panel \{[^}]*background: #0f1b2d/);
});
