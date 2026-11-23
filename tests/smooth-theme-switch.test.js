// Tests for smooth theme switching: a short-lived html.theme-changing class that fades colours only.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// theme-boot.js in a fake page with a fake clock; returns the page, the api and a way to move the clock.
function page({ reduce = false, saved = {}, noMatchMedia = false } = {}) {
    const classes = new Set();
    const html = { dataset: {}, style: {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } };
    const timers = new Map();
    let nextId = 1;
    const context = {
        document: { documentElement: html },
        localStorage: { getItem: (k) => saved[k] ?? null },
        window: noMatchMedia ? {} : { matchMedia: () => ({ matches: reduce }) },
        setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; },
        clearTimeout: (id) => timers.delete(id),
    };
    vm.runInNewContext(read('pages/js/theme-boot.js'), context);
    const finish = () => { for (const [id, t] of [...timers]) { timers.delete(id); t.fn(); } };
    return { html, classes, api: context.window.ullmsTheme, timers, finish };
}

test('page load never uses the fade (no flash on the first frame)', () => {
    const p = page({ saved: { 'ullms-theme': 'dark' } });
    assert.equal(p.html.dataset.theme, 'dark');
    assert.equal(p.classes.has('theme-changing'), false);
    assert.equal(p.timers.size, 0);
});

test('a chosen theme turns the class on, changes the theme and the class always ends', () => {
    const p = page();
    assert.equal(p.api.switchTheme('rose'), 'rose');
    assert.equal(p.html.dataset.tone, 'rose');
    assert.equal(p.classes.has('theme-changing'), true);
    assert.equal([...p.timers.values()][0].ms, 260);
    p.finish();
    assert.equal(p.classes.has('theme-changing'), false);
});

test('ten quick choices in a row leave one timer and no stuck class', () => {
    const p = page();
    for (const t of ['dark', 'night', 'sepia', 'rose', 'light', 'ocean', 'forest', 'sunset', 'lavender', 'eyecare']) p.api.switchTheme(t);
    assert.equal(p.html.dataset.tone, 'eyecare');
    assert.equal(p.timers.size, 1);
    p.finish();
    assert.equal(p.classes.has('theme-changing'), false);
});

test('reduced motion skips the class, an unknown theme is safe, missing matchMedia still works', () => {
    const reduced = page({ reduce: true });
    assert.equal(reduced.api.switchTheme('dark'), 'dark');
    assert.equal(reduced.html.dataset.theme, 'dark');
    assert.equal(reduced.classes.has('theme-changing'), false);
    const odd = page();
    assert.equal(odd.api.switchTheme('<script>'), 'auto');
    const bare = page({ noMatchMedia: true });
    assert.equal(bare.api.switchTheme('sepia'), 'sepia');
    bare.finish();
    assert.equal(bare.classes.has('theme-changing'), false);
});

test('only the display panel choice fades; the first render on load does not', () => {
    const js = read('pages/js/site-preferences.js');
    assert.match(js, /renderTheme\(themeSelect\.value, true\)/);
    assert.match(js, /renderTheme\(getPreference\(storage\.theme, 'auto'\)\);/);
    assert.match(js, /animate && boot\.switchTheme/);
});

test('the fade CSS touches colour properties only, uses one duration token and respects reduced motion', () => {
    const css = read('pages/css/theme.css');
    const start = css.indexOf('/* Smooth theme switching');
    const block = css.slice(start);
    assert.ok(start > 0);
    assert.match(block, /--t-fade: 220ms/);
    const props = [...block.slice(0, block.indexOf('@media')).matchAll(/(background-color|color|border-color|fill|stroke|box-shadow|transform|width|height|margin|padding|top|left|opacity|all) var\(--t-fade\)/g)].map((m) => m[1]);
    assert.deepEqual(props.sort(), ['background-color', 'border-color', 'box-shadow', 'color', 'fill', 'stroke']);
    assert.ok(!/\ball\b/.test(block.slice(0, block.indexOf('@media'))));
    assert.match(block, /prefers-reduced-motion: reduce\)[\s\S]*transition: none !important/);
    assert.equal((block.match(/\{/g) || []).length, (block.match(/\}/g) || []).length);
});
