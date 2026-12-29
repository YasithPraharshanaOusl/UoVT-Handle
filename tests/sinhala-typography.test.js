import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../pages/css/theme.css', import.meta.url), 'utf8');
const font = readFileSync(new URL('../pages/fonts/noto-sans-sinhala-v36.woff2', import.meta.url));
const license = readFileSync(new URL('../pages/fonts/noto-sans-sinhala-OFL.txt', import.meta.url), 'utf8');

test('Sinhala font is locally hosted, variable and restricted to Sinhala glyphs', () => {
    assert.equal(font.subarray(0, 4).toString(), 'wOF2');
    assert.ok(font.length < 200 * 1024);
    const face = css.match(/@font-face\s*\{[^}]*"Noto Sans Sinhala"[^}]*\}/)?.[0];
    assert.ok(face);
    assert.match(face, /url\("\/fonts\/noto-sans-sinhala-v36\.woff2"\)/);
    assert.match(face, /font-weight:\s*100 900/);
    assert.match(face, /unicode-range:[^;]*U\+0D81-0DF4/);
    assert.doesNotMatch(face, /U\+0000-00FF/);
    assert.match(license, /SIL Open Font License/);
});

test('Sinhala spacing and line-height overrides are language-scoped', () => {
    const rules = css.slice(css.indexOf('/* Sinhala typography.'));
    assert.match(rules, /html:lang\(si\) body\s*\{\s*font-family:\s*"Noto Sans Sinhala"/);
    assert.match(rules, /letter-spacing: normal !important/);
    assert.match(rules, /line-height: 1\.35 !important/);
    assert.match(rules, /\[data-no-translate\]/);
    assert.match(rules, /html:lang\(si\)\[data-style\]/);
    assert.ok([...rules.matchAll(/(?:^|\})\s*([^{}]+)\{/g)].every(m => m[1].includes('html:lang(si)') || m[1].includes('@font-face')));
});
