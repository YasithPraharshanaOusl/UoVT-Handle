// Tests for: admin accessibility pass (ADM-13) — skip link, landmarks, table captions.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminHead, adminTopbar } from '../lib/admin-layout.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// raw hex colours outside comments and outside a var(--token, #fallback) — same rule as css-colour-ratchet.test.js
const rawHexCount = (css) => (css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'var(--x)').match(/#[0-9a-fA-F]{3,8}\b(?![\w-])/g) || []).length;

// Every page that draws the admin shell (the pages call adminTopbar).
// login.jsx is left out on purpose: it draws the shell only for its Log out confirm page and also holds the sign-in page
// (a second <main>, without the shell), so it has its own check in signin-behaviour-and-staff-isolation.test.js.
const shellPages = ['pages/team/collaboration.jsx', ...fs.readdirSync(path.join(root, 'pages/team/admin')).map((f) => `pages/team/admin/${f}`)]
    .filter((file) => file.endsWith('.jsx') && file !== 'pages/team/admin/login.jsx' && read(file).includes('adminTopbar('));

test('the admin shell covers the expected pages, including Reviewer messages', () => {
    assert.ok(shellPages.includes('pages/team/admin/translator-messages.jsx'));
    assert.equal(shellPages.length, 26, shellPages.join(', '));
});

test('the skip link is the first thing in the shell and points at the main area', () => {
    const html = adminTopbar('dashboard');
    assert.ok(html.trimStart().startsWith('<a class="admin-skip-link" href="#admin-main">Skip to main content</a>'));
    assert.ok(html.indexOf('admin-skip-link') < html.indexOf('<header'));
});

test('every page with the admin shell has one <main id="admin-main"> that can take focus', () => {
    for (const file of shellPages) {
        const source = read(file);
        assert.equal(source.match(/<main\b/g).length, 1, `${file}: exactly one <main>`);
        assert.match(source, /<main id="admin-main" tabindex="-1" class="admin-container/, `${file}: main is the skip target`);
    }
});

test('landmarks: header, labelled sidebar, labelled navigation; paging is a labelled nav, not a bare div', () => {
    const html = adminTopbar('users');
    assert.match(html, /<header class="admin-topbar">/);
    assert.match(html, /<aside class="admin-sidebar" id="admin-sidebar" aria-label="Admin pages">/);
    assert.match(html, /<nav class="admin-sidebar-nav" aria-label="Admin sections">/);
    for (const file of shellPages) {
        for (const tag of read(file).match(/<[a-z]+ [^>]*class="admin-pagination"[^>]*>/g) || []) {
            if (tag.includes('aria-label')) assert.ok(tag.startsWith('<nav '), `${file}: ${tag}`);
        }
    }
    // the open and close tags of the two paging bars were changed together
    for (const file of ['pages/team/admin/users.jsx', 'lib/admin-links-page.js']) {
        const source = read(file);
        assert.equal((source.match(/<nav class="am-pager" aria-label="[^"]+"/g) || []).length, 1, file);
        assert.match(source, /<\/nav>\s*(`\s*)?(\$\{[^}]*\}\s*)?(<\/main>|`;)/, file);
    }
});

test('every admin table has a caption and column headers with scope', () => {
    let tables = 0;
    for (const file of shellPages) {
        const source = read(file);
        for (const match of source.matchAll(/<table\b[^>]*>(.*?)<\/thead>/gs)) {
            tables += 1;
            assert.match(match[1], /^\s*<caption class="admin-sr-only">[^<]+<\/caption>/, `${file}: table without a caption`);
            const heads = match[1].match(/<th\b[^>]*>/g) || [];
            assert.ok(heads.length > 0);
            for (const th of heads) assert.match(th, /scope="col"/, `${file}: ${th}`);
        }
    }
    assert.equal(tables, 6); // students, languages, retention, database, resource import, and saved holidays
});

test('the stylesheet is linked from the admin head and holds the skip link, the screen-reader class and tokens only', () => {
    assert.match(adminHead('Students'), /<link href="\/css\/admin-a11y\.css" rel="stylesheet">/);
    const css = read('pages/css/admin-a11y.css');
    assert.match(css, /body a\.admin-skip-link \{[^}]*top: -80px/);
    assert.match(css, /body a\.admin-skip-link:focus,\s*body a\.admin-skip-link:focus-visible \{[^}]*top: 8px/);
    assert.match(css, /background: var\(--t-accent, #[0-9a-f]{3,6}\);\s*color: var\(--t-on-accent, #[0-9a-f]{3,6}\)/);
    assert.match(css, /\.admin-sr-only \{[^}]*clip: rect\(0, 0, 0, 0\)/);
    assert.match(css, /#admin-main:focus \{ outline: none; \}/);
    assert.equal(rawHexCount(css), 0);
});
