import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLecturerLinkItems, validateLecturerLinkSet } from '../lib/lecturer-validators.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('Link Set parser keeps the lecturer-provided order and identifies common providers', () => {
    const result = parseLecturerLinkItems([
        'Lecture recording | https://youtu.be/example123',
        'Lecture notes | https://drive.google.com/file/d/example/view',
        'Reading list | https://library.example.edu/reading'
    ].join('\n'));

    assert.equal(result.error, undefined);
    assert.deepEqual(result.items.map(item => item.label), ['Lecture recording', 'Lecture notes', 'Reading list']);
    assert.deepEqual(result.items.map(item => item.linkType), ['yt', 'drive', 'default']);
});

test('Link Set parser rejects unsafe, incomplete and credential-bearing links', () => {
    assert.match(parseLecturerLinkItems('Lecture | javascript:alert(1)').error, /HTTPS/i);
    assert.match(parseLecturerLinkItems('Lecture | http://example.com').error, /HTTPS/i);
    assert.match(parseLecturerLinkItems('Lecture | https://user:pass@example.com').error, /credentials/i);
    assert.match(parseLecturerLinkItems('Missing separator').error, /Link title/i);
});

test('Link Set parser enforces between 1 and 50 labelled links', () => {
    assert.match(parseLecturerLinkItems('').error, /at least one/i);
    const fifty = Array.from({ length: 50 }, (_, i) => 'Link ' + (i + 1) + ' | https://example.com/' + (i + 1)).join('\n');
    assert.equal(parseLecturerLinkItems(fifty).items.length, 50);
    const fiftyOne = fifty + '\nLink 51 | https://example.com/51';
    assert.match(parseLecturerLinkItems(fiftyOne).error, /up to 50/i);
});

test('Link Set metadata must refer to an active Resource category and academic assignment', () => {
    const categories = [{ slug: 'notes' }, { slug: 'lectureVideo' }];
    const base = {
        title: 'Programming Fundamentals',
        subjectTitle: 'Programming Fundamentals',
        category: 'notes',
        assignmentId: '12',
        semester: '1',
        links: 'Lecture 01 | https://example.com/lecture'
    };
    const parsed = validateLecturerLinkSet(base, categories);
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.value.assignmentId, 12);
    assert.equal(parsed.items.length, 1);
    assert.match(validateLecturerLinkSet({ ...base, category: 'hidden-category' }, categories).error, /category/i);
    assert.match(validateLecturerLinkSet({ ...base, assignmentId: '0' }, categories).error, /assignment/i);
});

test('Lecturer workspace uses separate credentials and the student resource visibility rule', () => {
    const team = read('lib/lecturer-team.js');
    const store = read('lib/lecturer-store.js');
    assert.match(team, /store\.createSession\(token, row\.username, 'lecturer'/);
    assert.match(team, /store\.getPublishedLinkSetForStudent/);
    assert.match(store, /visibleToStudentSql\('resource', '\$2', '\$3'\)/);
    assert.match(store, /resource\.active = TRUE/);
});

test('Lecturer approval creates one Resources entry and keeps review revisions', () => {
    const store = read('lib/lecturer-store.js');
    assert.match(store, /saveResourceInTransaction\(\s*client/);
    assert.match(store, /revision\.status === 'draft'/);
    assert.match(store, /status = 'changes_requested'/);
    assert.match(store, /published_revision_id = \$2/);
});

test('PostgreSQL and MySQL schemas include protected Lecturer tables and session support', () => {
    const pg = read('lib/platform-schema.js');
    const mysql = read('database/install/mysql/002-schema.sql');
    for (const table of ['portal_lecturers', 'portal_lecturer_assignments', 'portal_lecturer_link_sets', 'portal_lecturer_link_set_revisions', 'portal_lecturer_link_set_items']) {
        assert.ok(pg.includes(table), 'PostgreSQL missing ' + table);
        assert.ok(mysql.includes(table), 'MySQL missing ' + table);
    }
    assert.ok(Number(pg.match(/PLATFORM_SCHEMA_VERSION = 'platform-schema-v(\d+)'/)?.[1]) >= 42, 'lecturer schema support has not regressed');
    assert.ok(pg.includes("'lecturer', 'translator')"));
    assert.ok(mysql.includes("'lecturer', 'translator')"));
});

test('Admin, Manager and Moderator have their own guarded Lecturer controls', () => {
    const permissions = read('lib/permissions.js');
    const admin = read('pages/team/admin/lecturers.jsx');
    const manager = read('pages/team/management/lecturer-resources.jsx');
    const moderator = read('pages/team/moderator/tasks.jsx');
    assert.match(permissions, /'admin\.lecturers\.manage': \['admin'\]/);
    assert.match(permissions, /'management\.lecturers\.review': \['manager', 'admin'\]/);
    assert.match(admin, /adminMay\(req, store, 'admin\.lecturers\.manage'\)/);
    assert.match(manager, /managementCan\(manager, 'management\.lecturers\.review'\)/);
    assert.match(moderator, /review_lecturer_resource/);
    assert.match(moderator, /within\(summary,scope\)/);
});

test('every session CHECK definition preserves all eight roles, including historical upgrades', () => {
    for (const path of [
        'lib/platform-schema.js', 'lib/support-schema.js', 'supabase/schema.sql',
        'database/install/postgres/002-schema.sql', 'database/install/postgres/003-moderator-workspace.sql',
        'database/install/postgres/010-session-types.sql', 'database/install/mysql/002-schema.sql',
        'database/install/mysql/005-management-workspace.sql', 'database/install/mysql/006-moderator-workspace.sql',
        'database/install/mysql/007-lecturer-workspace.sql', 'database/install/mysql/008-translator-workspace.sql'
    ]) {
        const matches = [...read(path).matchAll(/CHECK\s*\(\s*\(?session_type IN \(([^)]+)\)/gi)];
        assert.ok(matches.length, path);
        for (const match of matches) assert.deepEqual([...match[1].matchAll(/'([^']+)'/g)].map(x => x[1]), ['student','admin','developer','staff','manager','moderator','lecturer','translator'], path);
    }
});

test('pending collections are viewable, locked, and show an empty optional batch', async () => {
    const { createPageRenderer } = await import('../lib/page-renderer.js');
    const { fileURLToPath } = await import('node:url');
    const renderer = createPageRenderer({ rootDir: fileURLToPath(new URL('..', import.meta.url)) });
    const user = { name: 'QA Lecturer', username: 'qa' };
    const row = { id: 42, status: 'pending', revision_status: 'pending', batch: null, title: 'Example', subject_title: 'Course', assignment_id: 1, semester: 1, category: 'notes' };
    const req = { lecturer: { user, sets: [row], linkSet: row, assignments: [{ id: 1, department: 'Engineering' }], categories: [{ slug: 'notes', label: 'Lecture notes' }], editorItemsText: 'Example | https://example.com' } };
    let html;
    const res = { send(body) { html = body; } };
    await (await renderer.load('team/lecturer/link-sets'))(req, res);
    assert.match(html, /View details/);
    assert.match(html, /Lecture notes/);
    assert.match(html, /Semester 1/);
    await (await renderer.load('team/lecturer/link-set-editor'))(req, res);
    assert.match(html, /name="batch" value=""[^>]*readonly/);
    for (const name of ['title','subjectTitle','semester']) assert.match(html, new RegExp('name="' + name + '"[^>]*readonly'));
    assert.doesNotMatch(html, /value="submit"/);
    assert.match(html, /Back to Link Sets/);
    assert.match(html, /Account security/);
    req.lecturer.linkSet = null;
    await (await renderer.load('team/lecturer/link-set-editor'))(req, res);
    assert.match(html, /lecturer-link-rows\.js/);
    assert.match(html, /name="links"/);
});
