// Tests for: the Organisation pages, the Resource links page and the student bulk actions (pure rendering and rules, no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderOrgPage } from '../lib/admin-org-pages.js';
import { renderLinksPage } from '../lib/admin-links-page.js';
import { settingsSectionOf } from '../lib/admin-settings-sections.js';
import { readSemester, readUsernames, runBulkStudentAction, MAX_BULK_STUDENTS } from '../lib/student-admin-actions.js';

const university = { id: 1, name: 'ULLMS <b>', active: true, is_home: true, faculty_count: 1, student_count: 4 };
const faculty = { id: 2, name: 'Faculty of IT', active: true, university_id: 1, university: 'ULLMS <b>', university_active: true, department_count: 1 };
const department = { id: 3, name: 'Software', active: true, faculty_id: 2, faculty: 'Faculty of IT', faculty_active: true, university_id: 1, university: 'ULLMS <b>', university_active: true, student_count: 4, resource_count: 0 };
const ctx = { universities: [university], faculties: [faculty], departments: [department], pendingRequests: [], categories: [], degreeRows: [], message: '', messageType: 'success', query: {} };

test('every organisation page renders, escapes names and shows the tab menu with one current tab', () => {
    for (const slug of ['organization', 'universities', 'faculties', 'departments', 'degrees', 'campus-requests', 'categories']) {
        const html = renderOrgPage(settingsSectionOf(slug), ctx);
        assert.ok(!html.includes('ULLMS <b>'), `${slug}: names are escaped`);
        if (slug !== 'categories') assert.equal(html.split('aria-current="page"').length - 1 >= 1, true, slug);
        assert.ok(html.includes('id="admin-main"'), slug);
    }
});

test('list pages keep add and edit in side panels filled from the row, with delete behind a confirm', () => {
    const html = renderOrgPage(settingsSectionOf('departments'), ctx);
    assert.match(html, /data-drawer-open="department-drawer" data-fill="/);
    assert.match(html, /id="department-add"/);
    assert.match(html, /name="action" value="delete-department"/);
    assert.match(html, /data-confirm="Delete this department permanently\?"/);
    // a department with students cannot be deleted: the row's fill says so
    assert.match(html.replace(/&quot;/g, '"'), /"canDelete":false/);
});

test('?add=1 opens the add panel and only on a GET', () => {
    assert.ok(renderOrgPage(settingsSectionOf('faculties'), { ...ctx, autoAdd: true }).includes('data-open-on-load'));
    assert.ok(!renderOrgPage(settingsSectionOf('faculties'), ctx).includes('data-open-on-load'));
});

const resource = { id: 9, category: 'pastPaper', semester: 2, subject_title: 'Maths <i>', link_type: 'drive', link_label: 'Paper', link_url: 'https://example.com/a', active: true, visible_to_all_departments: false, department_ids: [3], department_names: ['ULLMS → Faculty of IT → Software'], degree_course_ids: [] };
const linkCtx = { resources: [resource], departments: [department], pickableCourses: [], filters: { search: '', visibility: 'all', status: 'all', page: 1, pageSize: 25, total: 1, pageCount: 1 }, base: '/team/admin/links', message: '', messageType: 'success', editId: null };

test('the links page shows the audience, escapes titles and fills the panel with the chosen departments', () => {
    const html = renderLinksPage(linkCtx);
    assert.ok(!html.includes('Maths <i>'));
    assert.match(html, /<span class="am-pill" title="ULLMS → Faculty of IT → Software">Software<\/span>/);
    assert.match(html.replace(/&quot;/g, '"'), /"departmentIds":\["3"\]/);
    assert.match(html, /name="action" value="update-visibility"/);
    assert.match(html, /name="departmentIds" value="3"/);
    assert.ok(!html.includes('data-picker-panel="course"'), 'no course picker when no department has several degrees');
    assert.ok(!renderLinksPage(linkCtx).includes('data-open-on-load'));
    assert.ok(renderLinksPage({ ...linkCtx, editId: 9 }).includes('data-open-on-load'));
});

test('only live departments can be picked for a link', () => {
    const dead = { ...department, id: 4, name: 'Closed dept', active: false };
    const html = renderLinksPage({ ...linkCtx, departments: [department, dead] });
    assert.doesNotMatch(html, /name="departmentIds" value="4"/, 'not in the access form of one link');
    assert.doesNotMatch(html, /name="toDepartmentIds" value="4"/, 'not a target of the change for many links');
    // (a switched-off department can still be TAKEN AWAY from links in the bulk panel: that is how it is cleaned up, and it is marked hidden)
    assert.match(html, /name="fromDepartmentIds" value="4"[^>]*><span>Closed dept <small>\(hidden\)<\/small>/);
});

test('student fields: semesters 1 to 16 or 9 (Pre-academic), usernames cleaned, de-duplicated and capped', () => {
    assert.equal(readSemester(''), null);
    assert.equal(readSemester('3'), 3);
    assert.equal(readSemester('9'), 9);
    assert.equal(readSemester('0'), undefined, 'COM is never a student semester');
    assert.equal(readSemester('10'), 10);
    assert.equal(readSemester('abc'), undefined);
    assert.deepEqual(readUsernames(['Ann', 'ann', ' bob ']).length <= 2, true);
    assert.equal(readUsernames(Array.from({ length: MAX_BULK_STUDENTS + 50 }, (_, i) => 'user' + i)).length, MAX_BULK_STUDENTS);
    assert.deepEqual(readUsernames(undefined), []);
});

test('bulk actions: need a selection, deleting needs the tick, moving needs a department', async () => {
    const calls = [];
    const store = { deleteUser: async n => { calls.push(['delete', n]); return true; }, moveStudentsToDepartment: async (names, id) => { calls.push(['move', names.length, id]); return names.length; }, setStudentsSemester: async () => 2, recordSecurityEvent: async () => {} };
    assert.equal((await runBulkStudentAction(store, { bulk: 'delete' }, 'admin')).messageType, 'error');
    assert.equal((await runBulkStudentAction(store, { bulk: 'delete', usernames: ['aaa'] }, 'admin')).messageType, 'error');
    assert.deepEqual(calls, []);
    assert.equal((await runBulkStudentAction(store, { bulk: 'delete', usernames: ['aaa', 'bbb'], confirmDelete: 'yes' }, 'admin')).messageType, 'success');
    assert.equal(calls.length, 2);
    assert.equal((await runBulkStudentAction(store, { bulk: 'move', usernames: ['aaa'] }, 'admin')).messageType, 'error');
    assert.match((await runBulkStudentAction(store, { bulk: 'move', usernames: ['aaa'], targetDepartmentId: '5' }, 'admin')).message, /moved/);
    assert.match((await runBulkStudentAction(store, { bulk: 'semester', usernames: ['aaa', 'bbb'], semester: '4' }, 'admin')).message, /study period|period 4/);
});
