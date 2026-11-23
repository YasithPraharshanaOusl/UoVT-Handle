// Tests for: the admin error state (ADM-11) — same shell, a plain sentence, Try again, a way back, the reference number.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminErrorPage } from '../lib/admin-layout.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the error page uses the admin shell, one main area and the calm layer', () => {
    const html = adminErrorPage({ active: 'users', requestId: 'req-abc123', message: 'User management is unavailable.' });
    assert.match(html, /<a class="admin-skip-link" href="#admin-main">/);
    assert.equal((html.match(/<main /g) || []).length, 1);
    assert.match(html, /<main id="admin-main" tabindex="-1" class="admin-container admin-error-state">/);
    assert.match(html, /href="\/css\/admin-calm\.css"/);
    assert.match(html, /href="\/team\/admin\/users" class="active" aria-current="page"/);
    assert.match(html, /<title>[^<]*Something went wrong[^<]*ULLMS[^<]*<\/title>/);
});

test('it says what happened in plain words, offers Try again and a way back, and shows the reference', () => {
    const html = adminErrorPage({ requestId: 'req-abc123', message: 'User management is unavailable.' });
    assert.match(html, /<p class="admin-error-message" role="alert">User management is unavailable\.<\/p>/);
    assert.match(html, /Nothing you did caused this, and nothing was lost\./);
    assert.match(html, /<button class="admin-button" type="button" data-admin-retry>Try again<\/button>/);
    assert.match(html, /<a class="admin-secondary-button" href="\/team\/admin\/dashboard">Back to Overview<\/a>/);
    assert.match(html, /Reference: req-abc123/);
});

test('a bad reference or a long message cannot break the page', () => {
    const html = adminErrorPage({ requestId: '<script>alert(1)</script>', message: '<img src=x onerror=1>' + 'x'.repeat(500) });
    assert.ok(!html.includes('Reference:'), 'an unsafe id is dropped');
    assert.ok(!html.includes('<img'), 'the message is escaped');
    assert.ok(!html.includes('x'.repeat(301)), 'the message is cut');
    assert.ok(!adminErrorPage({}).includes('Reference:'), 'no id, no reference line');
});

test('the retry button reloads the page and is the only script the error page adds', () => {
    const html = adminErrorPage({ requestId: 'req-abc123' });
    assert.match(html, /addEventListener\('click', \(\) => location\.reload\(\)\)/);
    assert.ok(!/<script src="(?!\/js\/admin-shell\.js")/.test(html), 'only the shared admin shell script is loaded');
});

test('every admin page that used to send a bare sentence now sends this page, with its own menu entry', () => {
    const pages = [['pages/team/admin/dashboard.jsx', 'dashboard'], ['pages/team/admin/representatives.jsx', 'representatives'], ['pages/team/admin/settings.jsx', 'settings'], ['pages/team/admin/site.jsx', 'site'], ['pages/team/admin/storage.jsx', 'storage'], ['pages/team/admin/submit.jsx', 'submit'], ['pages/team/admin/translator.jsx', 'translator'], ['pages/team/admin/users.jsx', 'users'], ['pages/team/collaboration.jsx', 'collaboration']];
    for (const [file, active] of pages) {
        const src = read(file);
        assert.match(src, file.endsWith('/settings.jsx') ? /import \{ adminErrorPage \} from/ : /import \{ adminHead, adminTopbar, adminErrorPage \} from/, file);
        assert.ok(src.includes(`adminErrorPage({ active: '${active}', requestId: req.id,`), `${file} uses the page`);
    }
    assert.ok(!/status\(5\d\d\)\.send\('[A-Z][^']*(unavailable|disabled)[^']*'\)/.test(read('pages/team/admin/users.jsx')), 'no bare sentence left in users');
});

test('the status codes did not change (500 for a fault, 503 for a service that is down)', () => {
    assert.match(read('pages/team/admin/dashboard.jsx'), /res\.status\(500\)\.send\(adminErrorPage/);
    assert.match(read('pages/team/admin/representatives.jsx'), /res\.status\(503\)\.send\(adminErrorPage/);
    assert.match(read('pages/team/admin/storage.jsx'), /res\.status\(503\)\.send\(adminErrorPage/);
});

test('the error styles use tokens only', () => {
    const css = read('pages/css/admin-calm.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(css, /\.admin-error-message \{[^}]*color: var\(--t-text,/);
    assert.match(css, /\.admin-error-calm, \.admin-error-reference \{ color: var\(--t-muted,/);
});
