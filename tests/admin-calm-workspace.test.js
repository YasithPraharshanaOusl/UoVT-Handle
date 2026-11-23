// Tests for: the calm admin workspace (ADM-05 look, UXD design language) — token-only stylesheet, welcome block, size budget.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { adminHead } from '../lib/admin-layout.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('pages/css/admin-calm.css');
const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

test('the calm stylesheet comes before the modern one, which is the last stylesheet of every admin page', () => {
    const head = adminHead('Students');
    const links = [...head.matchAll(/href="\/css\/([a-z0-9-]+\.css)"/g)].map((m) => m[1]);
    assert.deepEqual(links, ['global.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css', 'admin-calm.css', 'admin-modern.css']);
});

test('it has no raw hex colour and no fixed colour function: every colour is a theme token', () => {
    const withoutFallbacks = noComments.replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'var(--x)');
    assert.equal((withoutFallbacks.match(/#[0-9a-fA-F]{3,8}\b(?![\w-])/g) || []).length, 0);
    assert.ok(!/\brgba?\(|\bhsla?\(/.test(noComments), 'use a token instead of rgb() / hsl()');
});

test('the old admin palette now follows the tokens (so tone and dark themes reach the admin pages)', () => {
    for (const [name, token] of [['bg', 'bg'], ['surface', 'surface'], ['border', 'border'], ['text', 'text'], ['muted', 'muted'], ['primary-soft', 'soft']]) {
        assert.match(noComments, new RegExp(`--admin-${name}: var\\(--t-${token},`), `--admin-${name}`);
    }
});

test('text only sits on surfaces that the contrast checker allows for it', () => {
    // allowed pairs come from scripts/check-theme-contrast.js: text, muted and accent-dark on bg, surface, surface-muted, soft
    const allowed = new Set(['bg', 'surface', 'surface-muted', 'soft']);
    for (const match of noComments.matchAll(/\{([^{}]*)\}/g)) {
        const body = match[1];
        const bg = /background:\s*var\(--t-([a-z-]+)/.exec(body);
        const fg = /(?:^|[;\s])color:\s*var\(--t-([a-z-]+)/.exec(body);
        if (!bg || !fg) continue;
        if (!['text', 'muted', 'accent-dark', 'on-accent', 'success-text', 'danger-text'].includes(fg[1])) continue;
        if (fg[1] === 'on-accent') assert.ok(['accent', 'accent-dark', 'grad'].includes(bg[1]) || bg[1] === 'accent', `${fg[1]} on ${bg[1]}`);
        else if (fg[1].endsWith('-text')) assert.equal(bg[1], fg[1].replace('-text', '-soft'));
        else assert.ok(allowed.has(bg[1]), `${fg[1]} on ${bg[1]}`);
    }
});

test('the button on the accent colour keeps the matching text colour', () => {
    assert.match(noComments, /\.admin-button \{[^}]*background: var\(--t-accent-dark, #1d4ed8\);[^}]*color: var\(--t-on-accent, #fff\)/);
});

test('motion uses the duration tokens, so reduced motion switches it off', () => {
    assert.match(noComments, /animation: admin-calm-in var\(--dur-slow\) var\(--ease\)/);
    assert.match(noComments, /transition: transform var\(--dur-base\) var\(--ease\)/);
    assert.ok(!/\b\d+(\.\d+)?m?s\b/.test(noComments.replace(/var\(--dur-[a-z]+\)/g, '')), 'no fixed duration');
});

test('focus rings use the focus token on every control', () => {
    assert.match(noComments, /outline: 3px solid var\(--t-focus, #1d4ed8\)/);
    for (const selector of ['.admin-topbar a:focus-visible', '.admin-container button:focus-visible', '.admin-container input:focus-visible']) {
        assert.ok(noComments.includes(selector), selector);
    }
});

test('the Overview opens with a welcome block that names the role and greets by the hour', () => {
    const page = read('pages/team/admin/dashboard.jsx');
    assert.match(page, /<section class="admin-welcome" aria-label="Welcome">/);
    assert.match(page, /Administrator · ULLMS/);
    assert.match(page, /data-admin-greeting/);
    assert.match(page, /Good morning.*Good afternoon.*Good evening/s);
    assert.ok(page.indexOf('admin-welcome') < page.indexOf('admin-dashboard-heading'), 'welcome comes first');
    assert.ok(/\.admin-welcome \{/.test(noComments) && /\.admin-welcome-role \{/.test(noComments));
});

test('admin CSS stays inside the 40 KB budget with the new file', () => {
    const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(root, 'pages/css', f))).length;
    const injected = ['tokens.css', 'theme.css', 'styles.css', 'loading.css'].reduce((n, f) => n + gz(f), 0);
    const admin = injected + ['global.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css', 'admin-calm.css'].reduce((n, f) => n + gz(f), 0);
    assert.ok(admin < 40 * 1024, `Admin CSS: ${(admin / 1024).toFixed(1)} KB`);
});

test('the version label is not written into the stylesheet, the page or the layout', () => {
    for (const file of ['pages/css/admin-calm.css', 'pages/team/admin/dashboard.jsx', 'lib/admin-layout.js']) {
        assert.ok(!/\bversion\s*\d+\b/i.test(read(file)), file);
    }
});
