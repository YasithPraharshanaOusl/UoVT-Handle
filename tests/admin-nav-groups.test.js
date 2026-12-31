// Tests for: grouped admin navigation (ADM-05, look only) and the calm sign-in page.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_GROUPS, ADMIN_LINKS, navigation } from '../lib/admin-ui.js';
import { adminTopbar } from '../lib/admin-layout.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('five groups in a fixed order, and every link belongs to exactly one of them', () => {
    assert.deepEqual(ADMIN_GROUPS.map((g) => g.id), ['overview', 'people', 'content', 'communication', 'system']);
    const ids = new Set(ADMIN_GROUPS.map((g) => g.id));
    for (const link of ADMIN_LINKS) assert.ok(ids.has(link.group), `${link.id} has a known group`);
    assert.equal(new Set(ADMIN_LINKS.map((l) => l.id)).size, ADMIN_LINKS.length, 'no duplicate link');
});

test('workspace pages remain in the menu with a single scoped chat link', () => {
    const html = navigation('dashboard');
    for (const href of ['/team/admin/dashboard', '/team/admin/users', '/team/admin/representatives', '/team/admin/storage', '/team/admin/sessions', '/team/admin/account', '/team/resource-studio', '/team/admin/organization', '/team/admin/announcements', '/team/admin/categories', '/team/admin/links', '/team/admin/site', '/team/admin/translations', '/team/admin/chat-control', '/team/admin/handoffs', '/team/admin/chat']) {
        assert.equal(html.split(`href="${href}"`).length - 1, 1, href);
    }
    assert.ok(!html.includes('/team/support/room'));
    assert.ok(!html.includes('/team/admin/collaboration'));
});

test('links come out grouped: People, Content, Communication, System, in that order, with quiet labels', () => {
    const html = navigation('users');
    const labels = [...html.matchAll(/<p class="admin-nav-label">([^<]+)<\/p>/g)].map((m) => m[1]);
    assert.deepEqual(labels, ['People', 'Content', 'Communication', 'System']);
    assert.ok(html.indexOf('data-nav-group="overview"') < html.indexOf('data-nav-group="people"'));
    assert.ok(html.indexOf('/team/admin/users') < html.indexOf('/team/resource-studio'));
    assert.ok(html.indexOf('/team/resource-studio') < html.indexOf('/team/admin/chat-control'));
    assert.ok(html.indexOf('/team/admin/chat-control') < html.indexOf('/team/admin/storage'));
});

test('the open page is marked once, the badges and the menu landmark are kept', () => {
    const html = navigation('site');
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
    assert.match(html, /href="\/team\/admin\/site" class="active" aria-current="page"/);
    assert.equal((html.match(/data-nav-badge=/g) || []).length, 1);
    assert.match(adminTopbar('site'), /<nav class="admin-sidebar-nav" aria-label="Admin sections">/);
});

test('the group labels are styled with tokens only', () => {
    const css = read('pages/css/admin-calm.css');
    assert.match(css, /\.admin-nav-label \{[^}]*color: var\(--t-muted,/);
    assert.match(css, /\.admin-nav-group \+ \.admin-nav-group \{ margin-top: var\(--sp-4\)/);
});

test('the sign-in page loads the calm layer last and the card follows the tokens', () => {
    const page = read('pages/team/admin/login.jsx');
    const links = [...page.matchAll(/href="\/css\/([a-z0-9-]+\.css)"/g)].map((m) => m[1]);
    assert.deepEqual(links.slice(0, 5), ['global.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css', 'admin-calm.css']);
    const css = read('pages/css/admin-calm.css');
    assert.match(css, /\.admin-auth-card \{[^}]*background: var\(--t-surface,[^}]*color: var\(--t-text,/);
    assert.match(css, /body:has\(\.admin-auth-container\)/);
});
