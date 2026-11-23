// The design-system document must describe every token and every theme block of tokens.css.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const doc = fs.readFileSync(path.join(root, 'docs/DESIGN-SYSTEM.md'), 'utf8');
const tokens = fs.readFileSync(path.join(root, 'pages/css/tokens.css'), 'utf8');

test('every token of tokens.css is described in docs/DESIGN-SYSTEM.md', () => {
    const names = [...new Set(tokens.match(/--t-[a-z-]+(?=\s*:)/g))];
    assert.ok(names.length >= 20);
    const missing = names.filter((n) => !doc.includes('`' + n + '`'));
    assert.deepEqual(missing, []);
});

test('every theme block of tokens.css is named in the document', () => {
    const tones = [...tokens.matchAll(/html\[data-tone="([a-z]+)"\]\s*\{/g)].map((m) => m[1]);
    assert.ok(tones.length >= 7);
    const missing = tones.filter((t) => !doc.toLowerCase().includes(t === 'eyecare' ? 'eye care' : t));
    assert.deepEqual(missing, []);
});

test('the document uses the ULLMS spelling and carries no version label', () => {
    assert.ok(!/Ullms|ULLms|UlLMS|ULLMs/.test(doc));
    assert.ok(!/Version \d+/.test(doc));
});

test('every shape, space, motion and layer token of tokens.css is described in the document', () => {
    const names = [...new Set(tokens.match(/--(?:sp|r|elev|dur|z)-[a-z0-9]+(?=\s*:)|--ease(?=\s*:)/g))];
    assert.ok(names.length >= 20, names.join(' '));
    const missing = names.filter((n) => {
        const [, prefix, tail] = /^--([a-z]+)-?(.*)$/.exec(n);
        return !doc.includes('`' + n + '`') && !(tail && /^\d$/.test(tail) && doc.includes('`--' + prefix + '-1` \u2026 `--' + prefix + '-8`'));
    });
    assert.deepEqual(missing, []);
});

test('motion tokens switch off for reduced motion and are never colours', () => {
    assert.ok(/prefers-reduced-motion: reduce\)\s*\{\s*:root \{[^}]*--dur-base: 0\.01ms/.test(tokens));
    const shapeBlock = tokens.slice(tokens.indexOf('Shape, space, motion'));
    assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(shapeBlock.replace(/rgba\([^)]*\)/g, '')), 'no hex colour in the shape block');
});
