import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlacements, savePlacements, placementsFor, applyPlacements } from '../lib/resource-placements.js';

const one = { departmentId: 1, studyYear: 1, semester: 2, subjectTitle: 'Maths' };
const resource = { id: 5, active: true, semester: 1, subject_title: 'Old' };
const row = { resource_id: 5, department_id: 1, degree_course_id: 3, study_year: 2, semester: 3, subject_title: 'New' };

test('validation refuses duplicates and departments outside the scope', () => {
    assert.equal(validatePlacements([one], null).rows.length, 1);
    assert.ok(validatePlacements([one, one], null).error);
    assert.ok(validatePlacements([one], new Set([2])).error);
    assert.ok(validatePlacements([one], undefined).error);
});
test('no scope means no write, even an empty one', async () => {
    assert.ok((await savePlacements({}, 5, [], undefined)).error);
});
test('a missing table gives no placements', async () => {
    const db = { query: async () => { throw Object.assign(new Error('no table'), { code: '42P01' }); } };
    assert.deepEqual(await placementsFor(db, { departmentId: 1 }), []);
});
test('placement sets semester and subject; unplaced stays the same', () => {
    assert.equal(applyPlacements([resource], [], [row])[0].semester, 3);
    assert.deepEqual(applyPlacements([resource], [], []), [resource]);
});
test('hidden, admin-only and other-batch resources are not granted', () => {
    for (const extra of [{ active: false }, { admin_only: true }, { batch: '2025' }]) {
        assert.deepEqual(applyPlacements([], [{ ...resource, ...extra }], [row], { batch: '2024' }), []);
    }
});

test('form rows without a department are left out', async () => {
    const { rowsFromBody } = await import('../lib/resource-access-page.js');
    const rows = rowsFromBody({ target: ['1:3', ''], year: ['2', ''], semester: ['3', ''], subject: ['New', ''], code: ['A1', ''] });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].degreeCourseId, '3');
});

test('the shared student rule reads placements only when switched on', async () => {
    const { visibleToStudentSql } = await import('../lib/resource-scope.js');
    delete process.env.RESOURCE_PLACEMENTS;
    assert.doesNotMatch(visibleToStudentSql('resource', '$1', '$2'), /placements/);
    process.env.RESOURCE_PLACEMENTS = 'on';
    assert.match(visibleToStudentSql('resource', '$1', '$2'), /portal_resource_placements/);
    delete process.env.RESOURCE_PLACEMENTS;
});

test('mapping uses the library period codes and a degree overrides department defaults', () => {
    const everyone = { ...row, degree_course_id: null, semester: 1 };
    const mapped = applyPlacements([resource], [], [everyone, { ...row, semester: 9 }, { ...row, semester: 24 }]);
    assert.deepEqual(mapped.map(r => r.semester), [10, 25]);
    assert.equal(applyPlacements([{ ...resource, semester: 9 }], [], [])[0].semester, 9);
});

test('a degree placement overrides a department-wide placement for the same resource', () => {
    const department = { ...row, degree_course_id: null, semester: 1, subject_title: 'Department title' };
    const degree = { ...row, semester: 3, subject_title: 'Degree title' };
    const mapped = applyPlacements([], [{ ...resource, active: true }], [department, degree]);
    assert.deepEqual(mapped.map(item => [item.subject_title, item.semester]), [['Degree title', 3]]);
});

test('malformed target fields cannot silently grant department-wide access', async () => {
    const { rowsFromBody } = await import('../lib/resource-access-page.js');
    for (const target of ['2', '2::4', '2:1e2', '2:0']) {
        const input = rowsFromBody({ target, year: '1', semester: '2', subject: 'Maths' });
        assert.ok(validatePlacements(input, null).error);
    }
    assert.ok(validatePlacements([{ ...one, degreeCourseId: false }], null).error);
});
