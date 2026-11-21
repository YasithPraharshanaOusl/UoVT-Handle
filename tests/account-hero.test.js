// UX-14 / UX-15: the student pages' hero is short, and in every colour tone it is drawn from the theme tokens (readable text).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const TONES = ['rose', 'lavender', 'eyecare', 'sepia', 'ocean', 'forest', 'sunset'];

test('the hero is compact and the long line below the title is hidden on a phone', () => {
    const css = read('pages/css/account.css');
    const hero = css.match(/\.account-hero \{[^}]*\}/)[0];
    const padding = hero.match(/padding: clamp\((\d+)px/);
    assert.ok(padding && Number(padding[1]) <= 16, 'vertical padding starts at 16px or less');
    assert.match(css, /margin-bottom: 18px/);
    assert.match(css, /@media \(max-width: 640px\) \{\s*\.account-hero > p:last-child \{\s*display: none;/);
});

test('every colour tone draws the student hero from its tokens, with no fixed colour left', () => {
    const css = read('pages/css/theme.css');
    for (const tone of TONES) assert.ok(css.includes(`[data-tone="${tone}"]`));
    const rule = css.match(/html:is\(\[data-tone="rose"\][^{]*\) \.account-hero \{[^}]*\}/)[0];
    for (const tone of TONES) assert.ok(rule.includes(`[data-tone="${tone}"]`), tone);
    assert.match(rule, /var\(--t-accent-dark\), var\(--t-accent\)/);
    assert.match(rule, /color: var\(--t-on-accent\)/);
    assert.match(css, /\.account-hero :is\(h1, h2, p, \.account-eyebrow\) \{\s*color: var\(--t-on-accent\)/);
    assert.ok(!/\.account-hero[^{]*\{[^}]*(#ffe3ee|var\(--t-grad\))/.test(css), 'the old fixed-colour hero rules are gone');
});
