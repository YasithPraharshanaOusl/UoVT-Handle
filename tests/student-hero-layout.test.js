import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const account = read('pages/css/student-kit.css');
const nav = read('pages/css/public-shell.css');
const effects = read('pages/css/special-day-effects.css');
const runtime = read('pages/js/special-day-effects.js');

test('all three portal views reuse the common hero and its permanent decorative slot', () => {
    const views = read('pages/account.jsx');
    assert.match(views, /<section class="account-hero">\s*<p[^>]*>ULLMS STUDENT LEARNING PORTAL/);
    assert.match(views, /<section class="account-hero">\s*<p[^>]*>MY DASHBOARD/);
    assert.match(read('lib/public-resources.js'), /<section class="account-hero">/);
    assert.match(account, /\.portal-content > \.account-hero::before\s*\{[^}]*position: absolute;[^}]*pointer-events: none;[^}]*background-image: var\(--student-hero-art, none\)/);
    assert.doesNotMatch(effects, /account-hero|#dashName/);
});

test('all scheduled occasions select an existing artwork and change no layout properties', () => {
    const ids = [...read('lib/special-day-effects.js').matchAll(/\{ id: '([^']+)', label: [^\n]+?durationDays:/g)].map(x => x[1]);
    assert.equal(ids.length, 14);
    const artwork = [...effects.matchAll(/html\[data-student-hero-event="([^"]+)"\] \{ --student-hero-art: url\('\/images\/special-days\/([^']+)'\); \}/g)];
    assert.deepEqual(artwork.map(x => x[1]).sort(), ids.sort());
    for (const [, id, path] of artwork) assert.ok(existsSync(new URL('../public/images/special-days/' + path, import.meta.url)), id);
    assert.match(runtime, /root\.dataset\.studentHeroEvent = isChristmas \? 'christmas-day' : isAvurudu \? 'sinhala-tamil-new-year' : featured\.id;/);
    assert.match(runtime, /delete root\.dataset\.studentHeroEvent;/);
});

test('account button keeps the same geometry while the current route uses the existing outline', () => {
    assert.match(nav, /a\[aria-current\]:not\(\.public-account-link\)\s*\{\s*font-weight: 800;/);
    assert.match(nav, /a\.public-account-link \{ inline-size: max-content; flex-shrink: 0; \}/);
    assert.match(nav, /a\.public-account-link\[aria-current\] \{\s*background: var\(--pub-nav-surface\);\s*color: var\(--pub-nav-text\);\s*border-color: var\(--pub-nav-accent\);/);
});
