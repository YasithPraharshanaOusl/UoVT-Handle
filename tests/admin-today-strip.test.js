// Tests for: the "Today" strip on the admin Overview (ADM-06, first part) — three numbers the page already loads, quick actions, calm text.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('pages/team/admin/dashboard.jsx');
const css = read('pages/css/admin-calm.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('the strip comes after the welcome block and before the page heading', () => {
    assert.ok(page.indexOf('<section class="admin-welcome"') < page.indexOf('${todaySection}'));
    assert.ok(page.indexOf('${todaySection}') < page.indexOf('<header class="admin-dashboard-heading">'));
    assert.match(page, /<section class="admin-today" aria-labelledby="adminTodayHeading">/);
    assert.match(page, /<h2 id="adminTodayHeading">Today<\/h2>/);
});

test('it shows only numbers the page already loads (no new query), each one a link', () => {
    assert.match(page, /lockedCount/);
    assert.match(page, /\$\{unreadCount\}/);
    assert.match(page, /capacity\.total/);
    assert.equal((page.match(/class="admin-today-item/g) || []).length, 3);
    assert.match(page, /href="\/team\/admin\/users\?scope=locked"/);
    const promiseAll = page.slice(page.indexOf('Promise.all(['), page.indexOf(']);', page.indexOf('Promise.all([')));
    assert.equal((promiseAll.match(/store\./g) || []).length, 3, 'three small queries: capacity, unread alerts, one page of locked accounts');
});

test('every link target exists on the page or is a known admin address', () => {
    // alerts live in the bell and announcements on their own page, so the strip opens the bell and links to the page
    for (const target of ['data-open-bell', 'href="/team/admin/announcements"', 'href="/team/admin/student-settings"', 'href="/team/admin/submit"', 'href="/team/admin/representatives#representative-requests"']) {
        assert.ok(page.includes(target), target);
    }
    assert.ok(page.includes('id="representative-requests"') || read('pages/team/admin/representatives.jsx').includes('representative-requests'));
});

test('when nothing is waiting the strip says so in a calm sentence; otherwise it says one at a time', () => {
    assert.match(page, /All caught up\. Nothing needs your attention\./);
    assert.match(page, /These items are waiting for your review\./);
    assert.match(page, /allClear = lockedCount === 0 && unreadCount === 0/);
});

test('singular and plural are right (1 locked account, 2 locked accounts)', () => {
    assert.match(page, /Locked account\$\{lockedCount === 1 \? '' : 's'\}/);
    assert.match(page, /New alert\$\{unreadCount === 1 \? '' : 's'\}/);
});

test('styles use tokens only, motion uses the duration tokens, a waiting item gets the warning border', () => {
    for (const rule of ['.admin-today-item {', '.admin-today-item strong {', '.admin-today-item.needs-you {', '.admin-today-grid {']) assert.ok(css.includes(rule), rule);
    assert.match(css, /\.admin-today-item\.needs-you \{ border-color: var\(--t-warning,/);
    assert.match(css, /\.admin-today-item \{[^}]*background: var\(--t-surface-muted,[^}]*color: var\(--t-text,/);
    assert.match(css, /\.admin-today-item strong \{ color: var\(--t-accent-dark,/);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(css.replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, '')), 'no raw hex');
});

test('UX-07: admin Overview shows one action row and folds detailed totals, charts and structure away', () => {
    assert.match(page, /<section class="admin-stat-grid admin-action-row" aria-label="Items needing action">/);
    assert.equal((page.match(/<details class="admin-fold">/g) || []).length, 3);
    for (const id of ['pendingOrganizationUsers', 'pendingRepresentativeRequests', 'pendingRepresentativeVideos', 'unreadRepresentativeMessages', 'totalUsers', 'approvedRepresentatives', 'universityDonut', 'activeUniversities']) {
        assert.ok(page.includes(`id="${id}"`), id);
    }
    assert.ok(css.includes('.admin-fold {') && css.includes('.admin-fold > summary {'));
});

test('UX-11: developer and admin overviews surface degree course counts per department', () => {
    const store = read('lib/admin-dashboard-store.js');
    assert.match(store, /portal_degree_courses[\s\S]*AS degree_count/);
    const devDash = read('pages/team/develop/dashboard.jsx');
    assert.match(devDash, /id="departmentDegreesBody"/);
    assert.match(devDash, /Degree courses/);
    assert.match(page, /row\.degree_count/);
});
