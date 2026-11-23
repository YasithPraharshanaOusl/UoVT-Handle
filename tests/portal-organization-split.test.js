import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveOrganization, getOrCreateOrganizationId, normalizeOrganizationName } from '../lib/portal-organization.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

// A fake database client: answers each query with the next prepared result and remembers what was asked.
function fakeClient(...results) {
    const calls = [];
    return {
        calls,
        async query(sql, params) {
            calls.push({ sql, params });
            const next = results.shift() || { rowCount: 0, rows: [] };
            return next;
        }
    };
}

test('names are trimmed, spaces collapsed, and bad names refused', () => {
    assert.equal(normalizeOrganizationName('  Faculty   of  Technology '), 'Faculty of Technology');
    assert.equal(normalizeOrganizationName('A'), null);
    assert.equal(normalizeOrganizationName('x'.repeat(101)), null);
    assert.equal(normalizeOrganizationName('Line\nBreak'), 'Line Break'); // line breaks become one space
    assert.equal(normalizeOrganizationName('<script>'), null);
    assert.equal(normalizeOrganizationName('Dept <b>'), null);
    assert.equal(normalizeOrganizationName(42), null);
});

test('a chosen active department is returned without creating a request', async () => {
    const client = fakeClient({ rowCount: 1, rows: [{ university_id: 1, university_name: 'ULLMS', faculty_id: 2, faculty_name: 'Technology', department_id: 3, department_name: 'ICT' }] });
    const result = await resolveOrganization(client, { universityId: 1, departmentId: 3 }, 'sam');
    assert.deepEqual(result, { universityId: 1, universityName: 'ULLMS', facultyName: 'Technology', departmentId: 3, departmentName: 'ICT', degreeCourseId: null, requestId: null });
    assert.equal(client.calls.length, 1);
    assert.deepEqual(client.calls[0].params, [1, 3]);
});

test('a chosen department that is no longer active is refused', async () => {
    await assert.rejects(() => resolveOrganization(fakeClient(), { universityId: 1, departmentId: 3 }, 'sam'), /no longer active/);
});

test('typed names that already exist are matched; unknown names become one pending request', async () => {
    const found = fakeClient({ rowCount: 1, rows: [{ university_id: 1, university_name: 'ULLMS', faculty_name: 'Technology', department_id: 3, department_name: 'ICT' }] });
    const matched = await resolveOrganization(found, { universityName: ' ULLMS ', facultyName: 'Technology', departmentName: 'ICT' }, 'sam');
    assert.equal(matched.departmentId, 3);
    assert.equal(matched.requestId, null);
    assert.deepEqual(found.calls[0].params, ['ULLMS', 'Technology', 'ICT']);

    const unknown = fakeClient({ rowCount: 0, rows: [] }, { rowCount: 1, rows: [{ id: 77 }] });
    const pending = await resolveOrganization(unknown, { universityName: 'New Uni', facultyName: 'New Faculty', departmentName: 'New Dept' }, 'sam');
    assert.deepEqual(pending, { universityId: null, universityName: 'New Uni', facultyName: 'New Faculty', departmentId: null, departmentName: 'New Dept', degreeCourseId: null, requestId: 77 });
    assert.deepEqual(unknown.calls[1].params, ['New Uni', 'New Faculty', 'New Dept', 'sam']);
});

test('a missing or invalid name is a TypeError, and nothing is asked of the database', async () => {
    const client = fakeClient();
    await assert.rejects(() => resolveOrganization(client, { universityName: 'ULLMS', facultyName: '', departmentName: 'ICT' }, 'sam'), TypeError);
    assert.equal(client.calls.length, 0);
});

test('approving creates the university, then re-activates and returns its id', async () => {
    const client = fakeClient({ rowCount: 1 }, { rowCount: 1, rows: [{ id: 5 }] }, { rowCount: 1 });
    const id = await getOrCreateOrganizationId(client, 'portal_universities', null, 'ULLMS');
    assert.equal(id, 5);
    assert.equal(client.calls.length, 3);
    assert.match(client.calls[2].sql, /SET active = TRUE/);
});

test('faculty and department use the right parent column', async () => {
    const faculty = fakeClient({ rowCount: 1 }, { rowCount: 1, rows: [{ id: 8 }] }, { rowCount: 1 });
    await getOrCreateOrganizationId(faculty, 'portal_faculties', 5, 'Technology');
    assert.match(faculty.calls[0].sql, /\(university_id, name\)/);
    const department = fakeClient({ rowCount: 1 }, { rowCount: 1, rows: [{ id: 9 }] }, { rowCount: 1 });
    await getOrCreateOrganizationId(department, 'portal_departments', 8, 'ICT');
    assert.match(department.calls[0].sql, /\(faculty_id, name\)/);
    await assert.rejects(() => getOrCreateOrganizationId(fakeClient(), 'portal_universities', null, '  '), TypeError);
});

test('the store imports these helpers and no longer defines them; the baseline follows the new length', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/portal-organization\.js'/);
    assert.doesNotMatch(store, /^(async )?function (resolveOrganization|getOrCreateOrganizationId|normalizeOrganizationName)/m);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    assert.ok((store.split('\n').length - (store.endsWith('\n') ? 1 : 0)) <= (baseline['lib/portal-store.js'] ?? 800), 'portal-store.js must not grow past its baseline');
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 4164, 'baseline was lowered after the split');
});
