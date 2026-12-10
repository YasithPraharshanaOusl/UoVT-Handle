// Tests for: texts that scripts and pages add themselves are in the translator's phrase list, the admin
// "keep me signed in" wording (ADM-03 part), and the support widget stylesheet on the shared tokens (UXD-01).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_PHRASES } from '../lib/site-phrases.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// Each text, and the file that writes it. The test fails if a text is dropped from the list or changed in the code only.
const SELF_ADDED = [
    ['Loading your workspace…', 'server.js'], ['Retry', 'server.js'], ['Cancel', 'server.js'],
    ['This is taking longer than usual. Retry or cancel.', 'pages/js/loading.js'],
    ['This is taking longer than usual. Wait or cancel.', 'pages/js/loading.js'],
    ['You seem to be offline. Check your connection, then retry.', 'pages/js/loading.js'],
    ['Loaded:', 'pages/js/loading.js'],
    ['Working', 'lib/status-page.js'], ['Slow', 'lib/status-page.js'], ['Not working', 'lib/status-page.js'], ['Not available', 'lib/status-page.js'],
    ['Everything is working.', 'lib/status-page.js'], ['Some features are slow or limited right now.', 'lib/status-page.js'],
    ['Some things are not working right now. We are looking at it.', 'lib/status-page.js'],
    ['The site is in maintenance. It will be back soon.', 'lib/status-page.js'],
    ['Website', 'lib/status-page.js'], ['Pages and sign-in screens', 'lib/status-page.js'],
    ['Accounts and learning resources', 'lib/status-page.js'], ['Sign-in, your library and your settings', 'lib/status-page.js'],
    ['Support chat', 'lib/status-page.js'], ['Messages with the support team', 'lib/status-page.js'],
    ['SYSTEM STATUS', 'pages/status.jsx'], ['Is everything working?', 'pages/status.jsx'],
    ['A quick check of the parts students use every day.', 'pages/status.jsx'], ['Status', 'component/footer.comp.jsx'], ['Team', 'component/footer.comp.jsx']
];

test('every text the loading screen, the arrival line and the status page add is in the translator phrase list', () => {
    for (const [phrase, file] of SELF_ADDED) {
        assert.ok(SITE_PHRASES.includes(phrase), `missing from the phrase list: ${phrase}`);
        assert.ok(read(file).includes(phrase), `${file} no longer contains: ${phrase}`);
    }
});

test('the phrase list has no duplicates and no empty entries', () => {
    assert.equal(new Set(SITE_PHRASES).size, SITE_PHRASES.length);
    assert.ok(SITE_PHRASES.every((p) => typeof p === 'string' && p.trim() === p && p.length > 0));
});

test('the arrival line writes the fixed word and the page title as two separate parts', () => {
    const js = read('pages/js/loading.js');
    assert.match(js, /label\.textContent = 'Loaded:'/);
    assert.match(js, /name\.textContent = ' ' \+ \(document\.title/);
});

// ---------- admin: keep me signed in ----------
test('the admin sign-in says "Keep me signed in on this device (30 days)" with a one-line explanation', () => {
    const jsx = read('pages/team/admin/login.jsx');
    assert.match(jsx, /name="trustDevice" value="yes" aria-describedby="trustNote"> Keep me signed in on this device \(30 days\)/);
    assert.match(jsx, /<p class="admin-trust-note" id="trustNote">[^<]*own device[^<]*8 hours[^<]*Active sessions/);
    assert.doesNotMatch(jsx, /Trust this device/);
    assert.match(jsx, /req\.body\?\.trustDevice === 'yes'/, 'the form field the server reads did not change');
});

test('the "8 hours" in the explanation is the real length of an ordinary admin session', () => {
    assert.match(read('pages/team/admin/login.jsx'), /SESSION_TTL_SECONDS = 28800/);
    assert.equal(28800 / 3600, 8);
});

test('the explanation line has a style next to the option', () => {
    assert.match(read('pages/css/admin.css'), /\.admin-trust-note\s*\{[^}]*font-size:\s*12px/);
});

// ---------- UXD-01: support widget on tokens ----------
test('support-widget.css uses the spacing, radius and shadow tokens; nothing that is on the 4 px scale stays in pixels', () => {
    const css = read('pages/css/support-widget.css');
    const tokens = read('pages/css/tokens.css');
    const used = [...new Set([...css.matchAll(/var\((--(?:sp-\d|r-[a-z]+|elev-\d))\b/g)].map((m) => m[1]))];
    assert.ok(used.length >= 6, `uses ${used.join(', ')}`);
    for (const name of used) assert.match(tokens, new RegExp(`${name}\\s*:`), `${name} is defined in tokens.css`);
    const onScale = /(?:^|[\s;{])(?:gap|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?):\s*(?:(?:0|auto|\d+px)\s*)*\b(?:4|6|8|12|16)px\b/;
    const bad = css.split(/\r?\n/).flatMap((line) => line.split(';')).filter((d) => {
        const m = d.match(/(?:^|[\s{])(gap|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?):\s*([^;}]+)/);
        if (!m) return false;
        const values = m[2].trim().split(/\s+/);
        return values.every((v) => /^(0|auto|(4|6|8|12|16)px)$/.test(v)) && values.some((v) => /px$/.test(v));
    });
    assert.deepEqual(bad, [], 'these still use pixels for a value the scale has');
    assert.doesNotMatch(css, /border-radius:\s*(?:10|16|999)px/);
    assert.doesNotMatch(css, /box-shadow:[^;]*rgba\(15, 23, 42/);
    assert.ok(onScale instanceof RegExp);
});
