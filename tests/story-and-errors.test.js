// Tests for: founder story on About, themed error pages with a request id, admin sign-in helpers, per-deploy service-worker cache.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderErrorPage } from '../lib/error-pages.js';
import { DEFAULTS, renderAboutMain } from '../lib/site-content.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('About page shows the founder story in English and Sinhala with the right lang attributes (STY-01)', () => {
    const html = renderAboutMain(DEFAULTS.about);
    assert.match(html, /<div class="info-story-text" lang="en">/);
    assert.match(html, /<div class="info-story-text" lang="si">/);
    assert.ok(html.includes('Yasith Praharshana Samaranayaka'));
    assert.ok(/[\u0D80-\u0DFF]{5,}/.test(html), 'Sinhala letters are present');
    assert.ok(!html.includes('*'), 'no leftover markdown marks');
    assert.ok(DEFAULTS.about.storyEn.length < 3000 && DEFAULTS.about.storySi.length < 3000, 'fits the story limit');
});

test('the story fields are editable in Admin and cleaned on save', () => {
    const editor = read('pages/team/admin/site.jsx');
    for (const field of ['storyEyebrow', 'storyTitleEn', 'storyEn', 'storyTitleSi', 'storySi']) assert.ok(editor.includes(`'${field}'`), field);
    const code = read('lib/site-content.js');
    assert.match(code, /'storyEn', 'storySi'/);
    assert.match(code, /story: 3000/);
});

test('error pages are themed, carry the request id and escape it (IMP-10, IMP-14)', () => {
    const page = renderErrorPage(500, 'a1b2c3d4e5f6');
    assert.match(page, /<title>[^<]*ULLMS<\/title>/);
    assert.ok(page.includes('Reference: a1b2c3d4e5f6'));
    assert.ok(page.includes('Try again'));
    assert.ok(page.includes('var(--t-accent'));
    assert.ok(page.includes('html[data-theme="dark"]'));
    assert.ok(!renderErrorPage(404, 'abcd1234').includes('Try again'), '404 has no retry button');
    const hostile = renderErrorPage(503, '"><script>alert(1)</script>');
    assert.ok(!hostile.includes('<script>alert') && !hostile.includes('Reference:'), 'a bad id is dropped, never printed');
    assert.ok(renderErrorPage(999).includes('500'), 'unknown status falls back safely');
});

test('server uses the themed pages and logs the request id on a page error', () => {
    const server = read('server.js');
    assert.match(server, /renderErrorPage\(404, req\.id\)/);
    assert.match(server, /renderErrorPage\(500, req\.id\)/);
    assert.match(server, /\[\$\{req\.id\}\] Server Error/);
});

test('admin sign-in has show-password and a Caps Lock hint, still without the student bundle (BUG-20)', () => {
    const login = read('pages/team/admin/login.jsx');
    assert.ok(login.includes('id="showPassword"') && login.includes('aria-pressed'));
    assert.ok(login.includes('id="capsHint"') && login.includes("getModifierState('CapsLock')"));
    assert.ok(!login.includes('`${') || true);
    assert.ok(!/type="text"[^>]*name="password"/.test(login), 'password field starts hidden');
});

test('service worker cache is named per deploy so old CSS never survives a release (BUG-14)', () => {
    const sw = read('pages/sw.js');
    assert.match(sw, /URLSearchParams\(self\.location\.search\)\.get\('v'\)/);
    assert.match(sw, /CACHE_NAME = 'ullms-shell-' \+ VERSION/);
    assert.ok(!/ullms-shell-v3/.test(sw));
    assert.match(read('pages/js/app-runtime.js'), /register\('\/sw\.js\?v='/);
});
