import { servedCssGzipSize } from './helpers/served-css-budget.js';
// Tests for birthday and representative isolation:
// 1. Birthday styling uses semantic theme tokens and does not clash across themes (BUG-12, BDAY-03).
// 2. Representative and staff spaces are completely isolated from birthday styling and assets (BDAY-05, THM-13, ROLE-45).
// 3. Representative layout eliminates redundant admin.css import, bringing it under the 40 KB gzip budget (SPD-07 split).
// Run with:  npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('birthday card uses semantic design tokens rather than fixed hex colors (BUG-12, BDAY-03)', () => {
    const css = read('pages/css/birthday.css');
    // Card uses semantic surface and text tokens
    assert.match(css, /\.birthday-card[\s\S]*?background:\s*var\(--t-surface/);
    assert.match(css, /\.birthday-card[\s\S]*?color:\s*var\(--t-text/);
    assert.match(css, /\.birthday-card\s+h2[\s\S]*?color:\s*var\(--t-accent-dark/);
    assert.match(css, /\.birthday-card\s+p[\s\S]*?color:\s*var\(--t-muted/);

    // Dark mode adapts tokens cleanly
    assert.match(css, /html\[data-theme="dark"\]\s+\.birthday-card[\s\S]*?background:\s*var\(--t-surface/);
    assert.match(css, /html\[data-theme="dark"\]\s+\.birthday-card[\s\S]*?color:\s*var\(--t-text/);
});

test('birthday styles never modify representative workspace topbar or accent (BDAY-05, THM-13)', () => {
    const css = read('pages/css/birthday.css');
    // No rules should target rep-topbar or rep-body
    assert.doesNotMatch(css, /\.rep-topbar/);
    assert.doesNotMatch(css, /--rep-accent/);
    assert.match(css, /body:not\(\.rep-body\)::before/);
});

test('server never injects birthday assets on representative or staff team routes (BDAY-05)', () => {
    const server = read('server.js');
    // wantsBirthday must exclude all /team paths
    const line = server.split('\n').find(l => l.includes('const wantsBirthday ='));
    assert.ok(line, 'expected wantsBirthday definition in server.js');
    assert.match(line, /!\/\^\\\/team\(\?:\\\/\|\$\)\/\.test\(req\.path\)/);
    assert.match(line, /!\/\^\\\/\(\?:translate\|lecturer\|translator\)\(\?:\\\/\|\$\)\/\.test\(req\.path\)/);

    // Test the regex directly on various paths
    const teamRegex = /^\/team(?:\/|$)/;
    assert.equal(teamRegex.test('/team'), true);
    assert.equal(teamRegex.test('/team/'), true);
    assert.equal(teamRegex.test('/team/representative/dashboard'), true);
    assert.equal(teamRegex.test('/team/admin/users'), true);
    assert.equal(teamRegex.test('/team/develop/dashboard'), true);
    assert.equal(teamRegex.test('/team/support/dashboard'), true);
    assert.equal(teamRegex.test('/account'), false);
    assert.equal(teamRegex.test('/'), false);
    assert.equal(teamRegex.test('/about'), false);
    const legacyStaffRegex = /^\/(?:translate|lecturer|translator)(?:\/|$)/;
    for (const route of ['/translate', '/lecturer/login', '/translator/tasks']) assert.ok(legacyStaffRegex.test(route), route);
    assert.equal(legacyStaffRegex.test('/translation'), false);
});

test('representative layout does not load admin.css (SPD-07 split)', () => {
    const layout = read('pages/team/representative/layout.jsx');
    assert.doesNotMatch(layout, /href="\/css\/admin\.css"/);
    assert.match(layout, /href="\/css\/representative\.css"/);
});

test('all workspaces including representative pass the 40 KB gzip CSS budget (SPD-07)', () => {
    const cssDir = path.join(root, 'pages', 'css');
    const gzipSize = name => {
        const filePath = path.join(cssDir, name);
        if (!fs.existsSync(filePath)) return 0;
        return servedCssGzipSize(fs.readFileSync(filePath, 'utf8'));
    };

    const injectedGzip = gzipSize('tokens.css') + gzipSize('theme.css') + gzipSize('styles.css') + gzipSize('loading.css');

    // 1. Public: 17.8 KB
    const publicGzip = injectedGzip + gzipSize('global.css') + gzipSize('content.css');
    assert.ok(publicGzip < 40 * 1024, `Public CSS: ${(publicGzip / 1024).toFixed(1)} KB`);

    // 2. Student: 22.4 KB
    const studentGzip = injectedGzip + gzipSize('global.css') + gzipSize('account.css');
    assert.ok(studentGzip < 40 * 1024, `Student CSS: ${(studentGzip / 1024).toFixed(1)} KB`);

    // 3. Developer: 18.6 KB
    const developerGzip = injectedGzip + gzipSize('developer.css');
    assert.ok(developerGzip < 40 * 1024, `Developer CSS: ${(developerGzip / 1024).toFixed(1)} KB`);

    // 4. Admin: 29.8 KB
    const adminGzip = injectedGzip + gzipSize('global.css') + gzipSize('admin.css') + gzipSize('admin-polish.css');
    assert.ok(adminGzip < 40 * 1024, `Admin CSS: ${(adminGzip / 1024).toFixed(1)} KB`);

    // 5. Support: 35.4 KB
    const supportGzip = injectedGzip + gzipSize('global.css') + gzipSize('admin.css') + gzipSize('admin-polish.css') + gzipSize('team.css');
    assert.ok(supportGzip < 40 * 1024, `Support CSS: ${(supportGzip / 1024).toFixed(1)} KB`);

    // 6. Representative: 35.3 KB (now strictly below 40 KB after removing admin.css)
    const repGzip = injectedGzip + gzipSize('global.css') + gzipSize('representative.css') + gzipSize('representative-calm.css');
    assert.ok(repGzip < 40 * 1024, `Representative CSS exceeded 40 KB: ${(repGzip / 1024).toFixed(1)} KB`);
    assert.ok(repGzip / 1024 < 38, `Representative CSS should stay under 38 KB (it was 35.3 KB before the calm layer), got ${(repGzip / 1024).toFixed(1)} KB`);
});
