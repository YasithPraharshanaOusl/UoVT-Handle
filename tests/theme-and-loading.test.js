// Tests for: no theme flash, eye-care palette, loader colours and delay, staff pages without the student bundle.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Runs theme-boot.js in a fake page with a fake localStorage and returns what ended up on <html>.
function boot(saved = {}, hour = 12, { storageThrows = false } = {}) {
    const dataset = {};
    const root_ = { dataset, style: {} };
    const RealDate = Date;
    const context = {
        document: { documentElement: root_ },
        localStorage: storageThrows ? { getItem() { throw new Error('blocked'); } } : { getItem: key => saved[key] ?? null },
        Date: class extends RealDate { constructor() { super(); } getHours() { return hour; } },
        window: {}
    };
    vm.runInNewContext(read('pages/js/theme-boot.js'), context);
    return { dataset, style: root_.style, api: context.window.ullmsTheme };
}

test('boot script applies saved theme, size and style on the first frame', () => {
    const { dataset, style } = boot({ 'ullms-theme': 'dark', 'ullms-text-size': 'large', 'ullms-style': 'modern' });
    assert.equal(dataset.theme, 'dark');
    assert.equal(dataset.textSize, 'large');
    assert.equal(dataset.style, 'modern');
    assert.equal(style.colorScheme, 'dark');
});

test('boot script survives blocked storage and unknown values', () => {
    const blocked = boot({}, 12, { storageThrows: true });
    assert.equal(blocked.dataset.theme, 'light');
    assert.equal(blocked.dataset.textSize, 'normal');
    assert.equal(blocked.dataset.style, undefined);
    const odd = boot({ 'ullms-theme': '<script>', 'ullms-style': 'x', 'ullms-text-size': 'huge' });
    assert.equal(odd.dataset.theme, 'light');
    assert.equal(odd.dataset.textSize, 'normal');
});

test('Eye care gets its own palette tone plus the separate warm layer (BUG-01)', () => {
    const eye = boot({ 'ullms-theme': 'eyecare' });
    assert.equal(eye.dataset.theme, 'light');
    assert.equal(eye.dataset.tone, 'eyecare');
    assert.equal(eye.dataset.warmth, 'warm');
    const night = boot({ 'ullms-theme': 'night' });
    assert.equal(night.dataset.theme, 'dark');
    assert.equal(night.dataset.warmth, 'warm');
    const rose = boot({ 'ullms-theme': 'rose' });
    assert.equal(rose.dataset.tone, 'rose');
    assert.equal(rose.dataset.warmth, undefined);
    const css = read('pages/css/theme.css');
    assert.ok(read('pages/css/tokens.css').includes('html[data-tone="eyecare"] {')); // palettes live in tokens.css
    assert.ok(css.includes('html[data-warmth="warm"] body::after'));
    assert.ok(!css.includes('html[data-tone="warm"] body::after'));
});

test('Auto theme follows the time of day', () => {
    assert.equal(boot({}, 10).dataset.tone, 'none');
    assert.equal(boot({}, 17).dataset.tone, 'eyecare');
    assert.equal(boot({}, 22).dataset.theme, 'dark');
    assert.equal(boot({}, 3).dataset.theme, 'dark');
});

test('every theme in the menu is known to the boot script', () => {
    const menu = [...read('pages/js/site-preferences.js').matchAll(/<option value="([a-z]+)">/g)].map(match => match[1]);
    const { api } = boot();
    for (const theme of ['auto', 'light', 'ocean', 'forest', 'sunset', 'rose', 'lavender', 'eyecare', 'sepia', 'dark', 'night']) {
        assert.ok(menu.includes(theme), `menu has ${theme}`);
        assert.ok(api.THEMES.includes(theme), `boot knows ${theme}`);
    }
});

test('display buttons are on the page before any language request, and no theme waits for the network (BUG-09, BUG-02)', () => {
    const js = read('pages/js/site-preferences.js');
    const appended = js.indexOf('document.body.append(controls)');
    assert.ok(appended > 0, 'controls are added');
    assert.ok(!js.includes('/api/site-languages') && !js.includes('/api/translations'), 'the language requests live in site-translator.js, not here');
    const themeCall = js.indexOf("renderTheme(getPreference(storage.theme, 'auto'))");
    const translatorStart = js.indexOf('applyLanguage(currentLocale)');
    assert.ok(themeCall > appended && translatorStart > themeCall, 'theme is applied before the translator is even asked for');
    assert.ok(!/\bawait\b/.test(js), 'nothing in the file waits');
});

test('loading screen uses theme colours and starts hidden (BUG-03)', () => {
    const css = read('pages/css/loading.css');
    assert.ok(!/#f8fafc/i.test(css.replace(/var\(--t-bg, #f8fafc\)/i, '')), 'no fixed light background outside the fallback');
    for (const token of ['--t-bg', '--t-text', '--t-accent', '--t-muted']) assert.ok(css.includes(token), token);
    assert.ok(css.includes('html[data-theme="dark"] .app-loading-screen'));
    assert.ok(!/body\.is-loading \.app-loading-screen/.test(read('pages/css/global.css')), 'the top bar no longer forces the overlay on');
    const server = read('server.js');
    assert.match(server, /class="app-loading-screen is-hidden"/);
});

test('loading overlay is shown only after a delay and stays long enough not to flicker (BUG-04, BUG-35)', () => {
    const js = read('pages/js/loading.js');
    assert.match(js, /SHOW_DELAY = 250/);
    assert.match(js, /MIN_VISIBLE = 400/);
    assert.ok(!/DOMContentLoaded/.test(js) && !/addEventListener\('load'/.test(js), 'first load shows no overlay');
});

test('staff pages carry the theme script but not the student bundle (BUG-17)', () => {
    const server = read('server.js');
    const match = server.match(/const STAFF_PAGE = (\/.*\/);/);
    assert.ok(match, 'STAFF_PAGE pattern exists');
    const staff = new RegExp(match[1].slice(1, -1));
    for (const url of ['/team', '/team/', '/team/admin/login', '/team/admin/users', '/team/develop/login', '/team/support/index', '/team/collaboration']) {
        assert.ok(staff.test(url), `${url} is a staff page`);
    }
    for (const url of ['/', '/account', '/about', '/team/representative', '/team/representative/login', '/teamwork']) {
        assert.ok(!staff.test(url), `${url} is not a staff page`);
    }
    assert.match(server, /staffPage \? staffScripts : scripts/);
    const staffScripts = server.match(/const staffScripts = `([^`]*)`/);
    assert.ok(staffScripts && !staffScripts[1].includes('site-preferences.js'));
});
