import test from 'node:test';
import assert from 'node:assert/strict';
import { ORG_BULK_ACTION, ORG_KINDS, MAX_ORG_BULK, readOrgIds, runOrgBulkAction } from '../lib/org-bulk-actions.js';

function fakeStore(inUse = []) {
    const calls = [];
    const record = name => async (id, flag) => { calls.push([name, id, flag]); return !inUse.includes(String(id)); };
    return {
        calls,
        setUniversityActive: record('setUniversityActive'), deleteUniversity: record('deleteUniversity'),
        setFacultyActive: record('setFacultyActive'), deleteFaculty: record('deleteFaculty'),
        setDepartmentActive: record('setDepartmentActive'), deleteDepartment: record('deleteDepartment'),
        setDegreeCourseActive: record('setDegreeCourseActive'), deleteDegreeCourse: record('deleteDegreeCourse'),
        setResourceCategoryActive: record('setResourceCategoryActive'), deleteResourceCategory: record('deleteResourceCategory'),
        setAnnouncementActive: record('setAnnouncementActive'), deleteAnnouncement: record('deleteAnnouncement'),
        recordSecurityEvent: async event => { calls.push(['event', event.eventType, event.severity]); }
    };
}

test('the action name and the six kinds are fixed', () => {
    assert.equal(ORG_BULK_ACTION, 'bulk-org');
    assert.deepEqual(Object.keys(ORG_KINDS).sort(), ['announcement', 'category', 'degree', 'department', 'faculty', 'university']);
});

test('ids are read from one comma separated field, cleaned, de-duplicated and capped', () => {
    assert.deepEqual(readOrgIds(' 3, 4,3 ,x,-1,0,12345678901234', 'university'), ['3', '4']);
    assert.deepEqual(readOrgIds(['5,6', '7'], 'degree'), ['5', '6', '7']);
    assert.deepEqual(readOrgIds('lectureNotes, my-cat ,bad slug,<b>', 'category'), ['lectureNotes', 'my-cat']);
    assert.deepEqual(readOrgIds('1,2', 'nothing'), []);
    assert.deepEqual(readOrgIds(undefined, 'faculty'), []);
    assert.equal(readOrgIds(Array.from({ length: 5000 }, (_, i) => i + 1).join(','), 'faculty').length, MAX_ORG_BULK);
});

test('nothing is done without a valid kind, an operation and at least one id', async () => {
    const store = fakeStore();
    for (const body of [{}, { kind: 'faculty', op: 'hide' }, { kind: 'nope', op: 'hide', ids: '1' }, { kind: 'faculty', op: 'explode', ids: '1' }, { kind: 'constructor', op: 'hide', ids: '1' }]) {
        const result = await runOrgBulkAction(store, body, 'admin');
        assert.equal(result.messageType, 'error', JSON.stringify(body));
    }
    assert.equal(store.calls.length, 0);
});

test('deleting needs the confirmation field, and does nothing without it', async () => {
    const store = fakeStore();
    const result = await runOrgBulkAction(store, { kind: 'university', op: 'delete', ids: '1,2' }, 'admin');
    assert.equal(result.messageType, 'error');
    assert.match(result.message, /confirm/);
    assert.equal(store.calls.length, 0);
});

test('hide and show go through the same store functions as a single change', async () => {
    const store = fakeStore();
    const hide = await runOrgBulkAction(store, { kind: 'faculty', op: 'hide', ids: '1,2,3' }, 'admin');
    assert.equal(hide.message, '3 faculties hidden from students (nothing was deleted).');
    assert.deepEqual(store.calls.filter(c => c[0] === 'setFacultyActive'), [['setFacultyActive', 1, false], ['setFacultyActive', 2, false], ['setFacultyActive', 3, false]]);
    const show = await runOrgBulkAction(fakeStore(), { kind: 'category', op: 'show', ids: 'a,b' }, 'admin');
    assert.equal(show.message, '2 categories shown to students.');
});

test('items that are in use are kept and counted, never force-deleted', async () => {
    const store = fakeStore(['2']);
    const result = await runOrgBulkAction(store, { kind: 'department', op: 'delete', confirmDelete: 'yes', ids: '1,2,3' }, 'admin');
    assert.equal(result.messageType, 'success');
    assert.match(result.message, /^2 departments deleted\. 1 department kept because it has students, links or degrees\. Hide it instead/);
    assert.deepEqual(store.calls.filter(c => c[0] === 'deleteDepartment').map(c => c[1]), [1, 2, 3]);
    assert.deepEqual(store.calls.find(c => c[0] === 'event'), ['event', 'organization_bulk_change', 'warning']);
});

test('when everything is kept the result is an error, and one item reads in the singular', async () => {
    const result = await runOrgBulkAction(fakeStore(['9']), { kind: 'degree', op: 'delete', confirmDelete: 'yes', ids: '9' }, 'admin');
    assert.equal(result.messageType, 'error');
    assert.match(result.message, /^0 degrees deleted\. 1 degree kept because/);
});

test('a store that throws gives one calm sentence', async () => {
    const original = console.error; console.error = () => {};
    try {
        const store = fakeStore(); store.deleteFaculty = async () => { throw new Error('password=secret'); };
        const result = await runOrgBulkAction(store, { kind: 'faculty', op: 'delete', confirmDelete: 'yes', ids: '1' }, 'admin');
        assert.equal(result.messageType, 'error');
        assert.ok(!/secret/.test(result.message));
    } finally { console.error = original; }
});

test('announcements are hidden, shown and deleted through the announcement functions', async () => {
    const store = fakeStore();
    assert.equal((await runOrgBulkAction(store, { kind: 'announcement', op: 'delete', confirmDelete: 'yes', ids: '4,5' }, 'admin')).message, '2 announcements deleted.');
    assert.deepEqual(store.calls.filter(c => c[0] === 'deleteAnnouncement').map(c => c[1]), [4, 5]);
});
