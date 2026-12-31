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
