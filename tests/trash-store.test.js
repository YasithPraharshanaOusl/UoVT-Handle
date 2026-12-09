// Tests for: the Recycle bin (lib/trash-sql.js, lib/trash-store.js and the delete statements that feed it). No database.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trashCopy, TRASH_DAYS } from '../lib/trash-sql.js';
import { createTrashStore, TRASH_KINDS, restoreNote } from '../lib/trash-store.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the copy step is part of the same statement and keeps the whole row', () => {
    const sql = trashCopy('faculty', 'gone.name');
    assert.match(sql, /saved AS \(INSERT INTO portal_trash \(kind, label, snapshot\)/);
    assert.match(sql, /'faculty', LEFT\(COALESCE\(gone\.name, ''\), 200\), to_jsonb\(gone\) FROM gone/);
    assert.match(trashCopy('resource', 'gone.x', "jsonb_build_object('a', 1)"), /to_jsonb\(gone\) \|\| jsonb_build_object\('a', 1\) FROM gone/);
    assert.equal(TRASH_DAYS, 30);
});

test('every delete that matters writes its copy in the same statement', () => {
    const cases = [
        ['lib/announcement-store.js', 'announcement'], ['lib/organization-admin-store.js', 'university'], ['lib/organization-admin-store.js', 'faculty'],
        ['lib/organization-admin-store.js', 'department'], ['lib/degree-course-store.js', 'degree_course'], ['lib/resource-meta-store.js', 'resource_category'],
        ['lib/resource-admin-store.js', 'resource']
    ];
    // a simple site names its kind for deleteIntoTrash (one statement on PostgreSQL, one transaction on MySQL); the two with extras write trashCopy / a MySQL form
    for (const [file, kind] of cases) assert.match(read(file), new RegExp(`(trashCopy\\('${kind}'|kind: '${kind}')`), `${kind} in ${file}`);
    const resource = read('lib/resource-admin-store.js');
    assert.match(resource, /'_departments'/);
    assert.match(resource, /'_scopes'/);
    for (const kind of Object.keys(TRASH_KINDS)) assert.ok(read('lib/trash-store.js').includes(kind), kind);
    assert.ok(!Object.keys(TRASH_KINDS).includes('student'), 'students (and their password hashes) are never copied');
});

function fakeStore(...answers) {
    const queries = [];
    const client = { async query(sql, params) { queries.push({ sql, params }); const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer || { rowCount: 0, rows: [] }; }, release() {} };
    const pool = { async query(sql, params) { return client.query(sql, params); }, async connect() { return client; } };
    return { store: createTrashStore({ getPool: () => pool, ensurePlatformSchema: async () => {} }), queries };
}

test('the list shows one kind or all, newest first, and clears what is older than 30 days (at most every 10 minutes)', async () => {
    const made = fakeStore({ rowCount: 0 }, { rows: [{ id: 1 }] });
    assert.deepEqual(await made.store.listTrash('faculty'), [{ id: 1 }]);
    assert.match(made.queries[0].sql, /DELETE FROM portal_trash WHERE deleted_at < NOW\(\)/);
    assert.deepEqual(made.queries[0].params, [30]);
    assert.deepEqual(made.queries[1].params, ['faculty', 30]);
    await made.store.listTrash('nonsense');
    assert.equal(made.queries.length, 3, 'no second clean-up within 10 minutes');
    assert.equal(made.queries[2].params[0], null, 'an unknown kind means all');
});

test('a restore puts the row back as it was, or is refused with a reason and leaves the item in the bin', async () => {
    const found = { rowCount: 1, rows: [{ kind: 'faculty', label: 'Science', snapshot: { id: 4, name: 'Science' } }] };
    const done = fakeStore({}, found, {}, {}, {}, {});
    assert.deepEqual(await done.store.restoreTrash(9), { ok: true, label: 'Science', kind: 'faculty' });
    assert.ok(done.queries.some(item => /INSERT INTO portal_faculties SELECT \(jsonb_populate_record\(NULL::portal_faculties/.test(item.sql)));
    assert.ok(done.queries.some(item => item.sql === 'COMMIT'));
    const noParent = fakeStore({}, found, {}, Object.assign(new Error('fk'), { code: '23503' }));
    assert.equal((await noParent.store.restoreTrash(9)).reason, 'parent');
    assert.ok(noParent.queries.some(item => item.sql === 'ROLLBACK'), 'the delete from the bin is undone too');
    const clash = fakeStore({}, found, {}, Object.assign(new Error('dup'), { code: '23505' }));
    assert.equal((await clash.store.restoreTrash(9)).reason, 'exists');
    assert.equal((await fakeStore({}, { rowCount: 0, rows: [] }).store.restoreTrash(9)).reason, 'missing');
});

test('the page restores, deletes for good and empties; the menu and the route know it; notes tell what is not restored', () => {
    const page = read('pages/team/admin/trash.jsx');
    for (const word of ["'restore'", "'delete-forever'", "'empty'", 'data-confirm']) assert.ok(page.includes(word), word);
    assert.match(read('lib/admin-ui.js'), /id: 'trash', group: 'system', href: '\/team\/admin\/trash', label: 'Recycle bin'/);
    assert.match(read('server.js'), /trash: 'team\/admin\/trash'/);
    assert.match(restoreNote('resource'), /Pins, ratings/);
    assert.match(restoreNote('announcement'), /hidden it/);
    assert.equal(restoreNote('faculty'), '');
});
