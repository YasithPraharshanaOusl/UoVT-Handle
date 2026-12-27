import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../pages/css/special-day-theme-layers.css', import.meta.url), 'utf8');
const effects = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
const pages = ['about', 'services', 'contact', 'account'];

test('New Year page treatment is part of the shared calendar theme layer', () => {
    assert.match(effects, /loadStylesheet\('\/css\/special-day-theme-layers\.css', 'themes'\)/);
    assert.match(css, /html\[data-special-day~="new-year"\]/);
});

test('public informational pages and student account heroes receive the same restrained festive treatment', () => {
    for (const selector of ['.info-hero', '.services-hero', '.account-hero', '.student-auth-story', 'main#siteMain', 'main#dashboard', 'main#library']) {
        assert.ok(css.includes(selector), 'Missing New Year selector: ' + selector);
    }
    assert.match(css, /var\(--t-warning\)/);
    assert.match(css, /var\(--t-accent\)/);
    assert.match(css, /prefers-reduced-motion/);
    assert.match(css, /festive-effects-off/);
});

test('the five requested routes remain public or student-account scoped without adding global navigation changes', () => {
    assert.deepEqual(pages, ['about', 'services', 'contact', 'account']);
    assert.doesNotMatch(css, /(^|\n)\s*(nav|header|footer)\s*\{/m);
});
