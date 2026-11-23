// Tests for: brand spelling lint (IMP-05, part) and the theme lists in the documents (BUG-16).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { findBrandProblems } from '../scripts/check-brand.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('ULLMS is spelled right and the old name is gone everywhere in the project', () => {
    assert.deepEqual(findBrandProblems(), []);
});

test('the lint catches wrong spellings and the old name, and lets code names and the authorship line through', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'brand-'));
    mkdirSync(path.join(dir, 'pages'));
    writeFileSync(path.join(dir, 'pages', 'a.jsx'), 'Welcome to Ullms\nULLMS Handle ok\nULLms\nullms.example ullmsTheme is_home ullms_support\nOld name: UoVT Handle\nBuilt by a UoVT student, for fellow students\nis_uovt\n');
    const found = findBrandProblems(dir).map(item => `${item.line}:${item.found}`);
    assert.deepEqual(found, ['1:Ullms', '3:ULLms', '5:UoVT', '7:uovt']);
});

const tones = [...read('pages/css/tokens.css').matchAll(/data-tone="([a-z]+)"/g)].map(m => m[1]);

test('tokens.css has the tones this test expects (so the checks below are not empty)', () => {
    for (const tone of ['rose', 'lavender', 'eyecare', 'sepia', 'ocean', 'forest', 'sunset', 'warm']) assert.ok(tones.includes(tone), tone);
});

test('ARCHITECTURE.md names every tone and every data- switch', () => {
    const arch = read('ARCHITECTURE.md');
    for (const tone of tones) assert.ok(arch.includes(tone), `ARCHITECTURE.md misses tone "${tone}"`);
    for (const attr of ['data-theme', 'data-tone', 'data-warmth', 'data-style']) assert.ok(arch.includes(attr), `ARCHITECTURE.md misses ${attr}`);
});

test('README.md names every theme the visitor can choose (Night is the warm tone on Dark)', () => {
    const readme = read('README.md').toLowerCase();
    for (const theme of ['light', 'dark', 'night', 'eye-care', 'sepia', 'rose', 'lavender', 'ocean', 'forest', 'sunset']) {
        assert.ok(readme.includes(theme), `README.md misses "${theme}"`);
    }
    assert.match(readme, /style|template/, 'README.md should mention the style (template) choice');
});

test('DESIGN-SYSTEM.md, the boot script and the docs agree on the theme names', () => {
    const boot = read('pages/js/theme-boot.js');
    const names = boot.match(/var THEMES = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map(x => x.slice(1, -1)).filter(x => x !== 'auto');
    assert.equal(names.length, 10);
    const doc = read('docs/DESIGN-SYSTEM.md').toLowerCase();
    for (const name of names) assert.ok(doc.includes(name === 'eyecare' ? 'eye care' : name), `DESIGN-SYSTEM.md misses "${name}"`);
});
