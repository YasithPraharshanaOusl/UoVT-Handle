// Tests for: the friendlier "Add a learning resource" page (look and clarity only: the same fields, the same rules, the same POST).
// No database and no browser here; the behaviour of the script was also checked in a real Chromium (see the build log).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'pages/team/admin/submit.jsx'), 'utf8');

test('legacy Admin retains its wizard while Resource Studio uses a one-page authoring form', () => {
    for (const id of ['stepWhat', 'stepLink', 'stepWho', 'stepSave']) assert.match(page, new RegExp(`<h2 id="${id}">`));
    assert.match(page, /studioWorkspace \? '' : `<nav class="admin-resource-progress"/);
    assert.match(page, /studioWorkspace \? '' : ' hidden'/);
    assert.match(page, /data-resource-studio-workspace/);
    assert.match(page, /studioWorkspace \? '' : '<button class="admin-secondary-button" type="button" data-wizard-back hidden>/);
    assert.match(page, /data-wizard-next/);
    assert.match(page, /data-wizard-save/);
});

test('the single-link form keeps every field name and the POST address the server reads', () => {
    for (const name of ['pageClass', 'semNumber', 'title', 'linkType', 'label', 'url', 'visibilityMode', 'departmentIds']) assert.match(page, new RegExp(`name="${name}"`), name);
    assert.match(page, /<form method="POST" action="\$\{studioWorkspace \? '\/team\/resource-studio\/create' : '\/team\/admin\/submit'\}" id="resourceForm"/);
    assert.match(page, /name="action" value="bulk-import"/);
    assert.match(page, /enctype="multipart\/form-data"/);
    for (const [value, title, subtitle] of [
        ['semester', 'A semester', 'For a semester in the selected degree plan'],
        ['pre-academic', 'Pre-academic', 'For orientation &amp; pre-academic resources'],
        ['common', 'Common', 'For all semesters / general degree resources']
    ]) {
        assert.match(page, new RegExp(`name="periodKind" value="${value}"`));
        assert.ok(page.includes(`<strong>${title}</strong><small>${subtitle}</small>`), title);
    }
    assert.match(page, /<select id="semNumber" name="semNumber" aria-describedby="semesterCaption"/);
    assert.match(page, /common: false, pre: false/);
    assert.match(page, /data-fixed-semester value="\$\{keptScope === 'common' \? '0' : '9'\}"/);
    assert.match(page, /data-default-semester-caption/);
    const formScript = fs.readFileSync(path.join(root, 'pages/js/admin-resource-form.js'), 'utf8');
    assert.match(formScript, /Appears in the Common tab for resources that apply to all semesters\./);
    assert.match(formScript, /Appears in the Pre-academic tab for orientation and foundation resources\./);
    assert.match(page, /<select id="defaultSemester" name="defaultSemester" aria-describedby="defaultSemesterHelp"/);
    for (const value of ['semester', 'pre-academic', 'common']) assert.match(page, new RegExp(`name="defaultPeriodKind" value="${value}"`));
    const importScript = fs.readFileSync(path.join(root, 'pages/js/admin-resource-import.js'), 'utf8');
    assert.match(importScript, /scope === 'common' \? '0'/);
    assert.match(importScript, /scope === 'pre-academic' \? '9'/);
});

test('the three reads still start together and the https-only rule and message are unchanged', () => {
    assert.match(page, /Promise\.all\(\[\s*store\.getSystemSettings\(\),\s*store\.getActiveDepartments\(\),\s*store\.getResourceCategories\(\),[\s\S]*?\]\)/);
    assert.match(page, /protocol === 'https:'/);
    assert.match(page, /Please complete all fields with valid information\./);
    assert.match(page, /Only secure https:\/\/ links are accepted/);
});

test('nothing is ticked for the admin by default; a wrong save keeps what was typed', () => {
    assert.ok(!/index === 0 \? 'checked'/.test(page), 'the first department is no longer pre-ticked');
    assert.match(page, /preselected\.has\(String\(department\.id\)\) \? ' checked'/);
    assert.match(page, /const kept = req\.method === 'POST' && messageType === 'error' && req\.body\?\.action !== 'bulk-import'/);
    for (const field of ['kept.title', 'kept.url', 'kept.label', 'kept.pageClass', 'kept.semNumber', 'kept.linkType']) assert.ok(page.includes(field), field);
});

test('departments are grouped by faculty, can be searched, ticked or cleared per faculty, and every value is escaped', () => {
    assert.match(page, /data-dept-group/);
    assert.match(page, /data-pick="all"/);
    assert.match(page, /data-pick="none"/);
    assert.match(page, /data-dept-filter/);
    assert.match(page, /escapeHtml\(group\.faculty\)/);
    assert.match(page, /data-label="\$\{escapeHtml\(department\.name\)\}"/);
});

test('a plain-words sentence before saving, announced politely, written with textContent (never innerHTML)', () => {
    assert.match(page, /id="resourceSummary" role="status" aria-live="polite"/);
    const script = fs.readFileSync(path.join(root, 'pages/js/admin-resource-access.js'), 'utf8');
    assert.match(script, /Will appear under /);
    assert.match(script, /Choose at least one department, or make it public\./);
    assert.ok(!/innerHTML/.test(script));
});

test('the bulk import is its own page with its own tab, and it posts to its own address', () => {
    assert.match(page, /const importTab = req\.resourceTab === 'import'/);
    assert.match(page, /sectionTabs\('resources', importTab \? 'import' : 'single', \{\}, \{ noLoading: true \}\)/);
    assert.match(page, /<section class="admin-bulk-import" aria-labelledby="bulkTitle">/);
    assert.match(page, /action="\/team\/admin\/import" enctype="multipart\/form-data"/);
    assert.ok(!/<details class="admin-bulk-import"/.test(page));
    const sections = fs.readFileSync(path.join(root, 'lib/admin-sections.js'), 'utf8');
    assert.match(sections, /href: '\/team\/admin\/submit', label: 'Add one link'/);
    assert.match(sections, /href: '\/team\/admin\/import', label: 'Import a file'/);
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.match(server, /app\.post\(\['\/team\/admin\/submit', '\/team\/admin\/import', '\/team\/resource-studio\/create', '\/team\/resource-studio\/import'\]/);
    assert.match(server, /import: 'team\/admin\/submit'/);
});

test('the bulk panel uses theme colours only, so every theme and dark mode stay readable', () => {
    const polish = fs.readFileSync(path.join(root, 'pages/css/admin-polish.css'), 'utf8');
    const block = polish.slice(polish.indexOf('.admin-bulk-import {'), polish.indexOf('.admin-announcement-form {'));
    assert.match(block, /background: var\(--t-surface-muted\)/);
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(block), 'no fixed colours in the bulk panel');
});

test('the version label is not written into the page', () => {
    assert.ok(!/\bversion\s*\d+\b/i.test(page));
    assert.ok(!/\bversion\s*\d+\b/i.test(fs.readFileSync(path.join(root, 'lib/degree-course-admin.js'), 'utf8')));
});
