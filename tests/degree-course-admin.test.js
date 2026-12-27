import { servedCssGzipSize } from './helpers/served-css-budget.js';
// Tests for: DEG-04 (the admin edits degree courses under a department) — the permission line, the three form actions, the block under a
// department, the one-query list, the page wiring and the styles. No database and no browser: a fake store records every call.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { can, rolesFor, CAPABILITIES } from '../lib/permissions.js';
import { createDegreeCourseStore } from '../lib/degree-course-store.js';
import {
    DEGREE_COURSE_ACTIONS, runDegreeCourseAction, renderDegreeCourses, groupCoursesByDepartment, courseSummary, durationLabel,
    detailsFromBody
} from '../lib/degree-course-admin.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function fakeStore(overrides = {}) {
    const calls = [];
    const record = (name, result) => async (...args) => { calls.push([name, ...args]); return typeof result === 'function' ? result(...args) : result; };
    return {
        calls,
        addDegreeCourse: record('add', { id: 5, department_id: 2, name: 'MAPT (Honours)' }),
        updateDegreeCourse: record('update', { id: 5, department_id: 2, name: 'MAPT (General)' }),
        setDegreeCourseActive: record('toggle', true),
        ...overrides
    };
}
const dept = { id: 2, name: 'MAPT', active: true, faculty_active: true, university_active: true };
const row = (over = {}) => ({ id: 10, department_id: 2, name: 'MAPT (General)', code: 'MAPT-G', duration_years: 3, sort_order: 10, active: true, ...over });

test('the permission line exists, is admin only and is asked by the settings page', () => {
    assert.ok(CAPABILITIES.includes('admin.handbooks.manage'));
    assert.deepEqual(rolesFor('admin.handbooks.manage'), ['admin']);
    for (const role of ['student', 'representative', 'support', 'developer']) assert.equal(can(role, 'admin.handbooks.manage'), false);
    const page = read('pages/team/admin/settings.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.handbooks\.manage'\)/);
    assert.ok(page.indexOf("adminMay(req, store, 'admin.handbooks.manage')") < page.indexOf('runDegreeCourseAction(store'), 'the guard comes before the action');
});

test('add: reads the form strictly and calls the store once', async () => {
    const store = fakeStore();
    const result = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: '  MAPT (Honours) ', code: 'mapt-h', durationYears: '4' });
    assert.equal(result.messageType, 'success');
    assert.equal(result.departmentId, 2);
    assert.deepEqual(store.calls, [['add', 2, '  MAPT (Honours) ', {
        code: 'mapt-h', durationYears: 4,
        details: { awardCode: null, awardName: null, studyMode: null, years: 4, semestersPerYear: 2, fieldCode: null, fieldName: null, isced: null, title: '' }
    }]]);
});

test('add: an empty length means the default 4 years; a length that is not 1-6 is refused before the store', async () => {
    const store = fakeStore();
    await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: 'Course', durationYears: '' });
    assert.equal(store.calls[0][3].durationYears, null);
    for (const bad of ['7', '0', '1e1', 'abc', ' 3 x']) {
        const refused = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: 'Course', durationYears: bad });
        assert.equal(refused.messageType, 'error', bad);
    }
    assert.equal(store.calls.length, 1, 'no further store call');
    const noDepartment = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: 'x', name: 'Course' });
    assert.equal(noDepartment.messageType, 'error');
    assert.equal(store.calls.length, 1);
});

test('add: the store answering "no" (taken name, inactive department) gives one plain sentence', async () => {
    const store = fakeStore({ addDegreeCourse: async () => null });
    const result = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: 'Course' });
    assert.equal(result.messageType, 'error');
    assert.match(result.message, /2 to 120 characters/);
    assert.match(result.message, /must be active/);
});

test('update: the focus is the department of the saved row; a taken name is a sentence, not an error', async () => {
    const store = fakeStore();
    const ok = await runDegreeCourseAction(store, { action: 'update-degree-course', id: '5', name: 'MAPT (General)', code: '', durationYears: '3' });
    assert.equal(ok.messageType, 'success');
    assert.equal(ok.departmentId, 2);
    assert.deepEqual(store.calls[0], ['update', 5, {
        name: 'MAPT (General)', code: '', durationYears: 3,
        details: { awardCode: null, awardName: null, studyMode: null, years: 3, semestersPerYear: 2, fieldCode: null, fieldName: null, isced: null, title: '' },
        previousNames: null
    }]);
    const taken = await runDegreeCourseAction(fakeStore({ updateDegreeCourse: async () => null }), { action: 'update-degree-course', id: '5', name: 'Same', departmentId: '2' });
    assert.equal(taken.messageType, 'error');
    assert.equal(taken.departmentId, 2, 'the department stays open after a failed save');
    assert.equal((await runDegreeCourseAction(store, { action: 'update-degree-course', id: 'five', name: 'x' })).messageType, 'error');
});

test('toggle: only "true" or "false" are accepted; turning off says nothing is deleted', async () => {
    const store = fakeStore();
    const off = await runDegreeCourseAction(store, { action: 'toggle-degree-course', id: '5', active: 'false', departmentId: '2' });
    assert.equal(off.messageType, 'success');
    assert.match(off.message, /Nothing was deleted/);
    assert.deepEqual(store.calls[0], ['toggle', 5, false]);
    assert.equal((await runDegreeCourseAction(store, { action: 'toggle-degree-course', id: '5', active: '1' })).messageType, 'error');
    assert.equal(store.calls.length, 1);
    const unchanged = await runDegreeCourseAction(fakeStore({ setDegreeCourseActive: async () => false }), { action: 'toggle-degree-course', id: '5', active: 'true' });
    assert.equal(unchanged.messageType, 'error');
});

test('a database error never reaches the page: one calm sentence, the error goes to the log', async () => {
    const original = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args);
    try {
        const store = fakeStore({ addDegreeCourse: async () => { throw new Error('password=secret host=db.internal'); } });
        const result = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: 'Course' });
        assert.equal(result.messageType, 'error');
        assert.ok(!/secret|internal/.test(result.message));
        assert.equal(logged.length, 1);
    } finally { console.error = original; }
    assert.equal((await runDegreeCourseAction(fakeStore(), { action: 'something-else' })).message, 'Unknown degree course action.');
    assert.deepEqual([...DEGREE_COURSE_ACTIONS], ['add-degree-course', 'update-degree-course', 'toggle-degree-course', 'delete-degree-course', 'load-starter-degrees']);
});

test('summary and labels: no list by default (students describe their own), counts, turned-off ones, years with their semesters', () => {
    assert.equal(courseSummary([]), 'No degree listed (students describe their own)');
    assert.equal(courseSummary([row()]), '1 degree course');
    assert.equal(courseSummary([row(), row({ id: 11 })]), '2 degree courses');
    assert.equal(courseSummary([row(), row({ id: 11, active: false })]), '1 degree course · 1 turned off');
    assert.equal(courseSummary([row({ active: false })]), 'No degree listed (students describe their own) · 1 turned off');
    assert.equal(durationLabel(null), '4 years · 8 semesters');
    assert.equal(durationLabel(3), '3 years · 6 semesters');
    assert.equal(durationLabel(1), '1 year · 2 semesters');
    const groups = groupCoursesByDepartment([row(), row({ id: 11 }), row({ id: 12, department_id: 3 })]);
    assert.equal(groups.get('2').length, 2);
    assert.equal(groups.get('3').length, 1);
});

test('the block: closed by default, open after a change, every value escaped, every form carries the action and the department', () => {
    const none = renderDegreeCourses(dept, []);
    assert.match(none, /No degree listed \(students describe their own\)/);
    assert.match(none, /Add degree courses/);
    assert.ok(!/ open>/.test(none.split('<summary>')[0]) && !/<details class="admin-degree-courses"[^>]* open/.test(none));
    assert.match(renderDegreeCourses(dept, [], { open: true }), /<details class="admin-degree-courses" id="degree-courses-2" open>/);
    const hostile = renderDegreeCourses(dept, [row({ name: '"><script>alert(1)</script>', code: '"x' })]);
    assert.ok(!hostile.includes('<script>'));
    assert.match(hostile, /&lt;script&gt;/);
    const one = renderDegreeCourses(dept, [row()]);
    assert.match(one, /name="action" value="update-degree-course"/);
    assert.match(one, /name="action" value="toggle-degree-course"/);
    assert.match(one, /name="action" value="add-degree-course"/);
    assert.equal((one.match(/name="departmentId" value="2"/g) || []).length, 3);
    assert.match(one, /Only one degree is on/, 'a single course gets the hint that it is chosen for the students');
    assert.ok(!/Only one degree is on/.test(renderDegreeCourses(dept, [row(), row({ id: 11, name: 'Other' })])));
});

test('the length list offers 1 to 6 years and 1 to 4 terms a year, and keeps the saved values', () => {
    const html = renderDegreeCourses(dept, [row({ duration_years: 2, semesters_per_year: 3 })]);
    for (const years of [6, 4, 3, 1]) assert.match(html, new RegExp(`<option value="${years}">${years} years?</option>`));
    assert.match(html, /<option value="2" selected>2 years<\/option>/);
    assert.match(html, /<option value="3" selected>3 a year<\/option>/);
    assert.match(renderDegreeCourses(dept, [row({ duration_years: null })]), /<option value="4" selected>4 years<\/option>/);
});
test('the course form carries the degree parts: award, kind, years, semesters, field, and fills them from the row', () => {
    const html = renderDegreeCourses(dept, [row({ award_code: 'BTECH', award_name: 'Bachelor of Technology', study_mode: 'honours', field_code: '0613', field_name: 'Software and applications development and analysis' })]);
    assert.match(html, /<option value="BTECH" selected>B\.Tech — Bachelor of Technology<\/option>/);
    assert.match(html, /<option value="honours" selected>Honours<\/option>/);
    assert.match(html, /<option value="0613" selected>Software and applications development and analysis \(0613\)<\/option>/);
    assert.match(html, /Bachelor of Technology \(Honours\) in Software and applications development and analysis/);
    assert.match(html, /ISCED-F 0613/);
    assert.match(html, /General \(3 years × 2 terms\)/);
    assert.match(html, /Honours \/ Accord \(4 years × 2 terms\)/);
    assert.match(html, /Medicine \(6 years × 2 terms\)/);
    assert.match(html, /Custom \(up to 24 periods\)/);
    const typed = renderDegreeCourses(dept, [row({ award_name: 'Bachelor of Pottery', study_mode: 'general', field_name: 'Clay <b>Craft</b>' })]);
    assert.match(typed, /<option value="__other__" selected>Other \(type it\)<\/option>/);
    assert.match(typed, /value="Bachelor of Pottery"/);
    assert.ok(!typed.includes('<b>Craft</b>'), 'a typed name is escaped');
});
test('the admin form reads the degree parts strictly: nothing set keeps the old form working, a bad part is one plain sentence', async () => {
    assert.deepEqual(detailsFromBody({ name: 'x' }), { details: null });
    assert.equal(detailsFromBody({ durationYears: '5', semestersPerYear: '2' }).details.semestersPerYear, 2,
        'the course plan is saved even when optional award/name details are unset');
    assert.match(detailsFromBody({ durationYears: '6', semestersPerYear: '5' }).error, /at most 24 periods/);
    const good = detailsFromBody({ award: 'BTECH', studyMode: 'honours', durationYears: '4', semestersPerYear: '2', field: '0613' });
    assert.equal(good.details.title, 'Bachelor of Technology (Honours) in Software and applications development and analysis');
    assert.equal(good.details.fieldCode, '0613');
    assert.match(detailsFromBody({ award: 'NOPE', studyMode: 'honours' }).error, /Choose your degree award/);
    assert.match(detailsFromBody({ award: 'BSC', studyMode: 'general', durationYears: '6', semestersPerYear: '5', field: '0511' }).error, /at most 24 periods/);
    const store = fakeStore();
    const added = await runDegreeCourseAction(store, { action: 'add-degree-course', departmentId: '2', name: '', award: 'BED', studyMode: 'honours', durationYears: '4', semestersPerYear: '2', field: '__other__', fieldOther: 'English Language Teaching' });
    assert.equal(added.messageType, 'success');
    assert.equal(store.calls[0][3].details.title, 'Bachelor of Education (Honours) in English Language Teaching');
    const bad = await runDegreeCourseAction(fakeStore(), { action: 'add-degree-course', departmentId: '2', name: 'x', award: 'BED', studyMode: 'honours', durationYears: '4', field: '' });
    assert.equal(bad.messageType, 'error');
});

test('a turned-off course offers Turn on; an unusable department cannot get new courses; an unreadable list says so', () => {
    const off = renderDegreeCourses(dept, [row({ active: false })]);
    assert.match(off, /Turned off/);
    assert.match(off, /Turn on<\/button>/);
    assert.match(off, /name="active" value="true"/);
    const blocked = renderDegreeCourses({ ...dept, active: false }, []);
    assert.ok(!/value="add-degree-course"/.test(blocked));
    assert.match(blocked, /Turn the department, its faculty and its university on/);
    const broken = renderDegreeCourses(dept, null);
    assert.match(broken, /could not be loaded/);
    assert.ok(!/One degree course/.test(broken), 'no false "one course" when the list was not read');
});

test('the store reads every course row of every department in ONE query', async () => {
    const queries = [];
    const store = createDegreeCourseStore({
        getPool: () => ({ query: async (sql) => { queries.push(sql.replace(/\s+/g, ' ')); return { rows: [row()] }; } }),
        ensurePlatformSchema: async () => {}, clearMemo: () => {}
    });
    const rows = await store.getAllDegreeCourseRows();
    assert.equal(rows.length, 1);
    assert.equal(queries.length, 1);
    assert.match(queries[0], /FROM portal_degree_courses AS course ORDER BY course\.department_id/);
    assert.ok(!/DELETE\s+FROM/i.test(read('lib/degree-course-admin.js')), 'courses are turned off, never deleted');
});

test('settings page: the course list is read with the other lists, a failed read does not break the page, the focused department opens', () => {
    const page = read('pages/team/admin/settings.jsx');
    assert.match(page, /store\.getAllDegreeCourseRows\(\)\)\.catch\(/);
    assert.match(page, /focusDepartmentId/);
    const pages = read('lib/admin-org-pages.js');
    assert.match(pages, /focus: ctx\.focusDepartmentId/);
    assert.match(read('pages/js/admin-shell.js'), /data-focus/);
    assert.match(pages, /How it fits together/);
    assert.match(pages, /Work from the top: each step needs the one before it\./);
    assert.ok(page.split('\n').length <= 800, 'the page stays under the 800-line limit');
    assert.match(read('tests/admin-capability-guards.test.js'), /admin\.handbooks\.manage/);
});

test('styles: tokens only, no raw hex, and the admin CSS stays inside the 40 KB budget', async () => {
    const css = read('pages/css/admin-calm.css').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of ['.admin-degree-courses {', '.admin-degree-item {', '.admin-degree-edit {', '.admin-step {', '.admin-summary {']) assert.ok(css.includes(rule), rule);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(css.replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, '')), 'no raw hex');
    const gz = (f) => servedCssGzipSize(fs.readFileSync(path.join(root, 'pages/css', f), 'utf8'));
    const total = ['tokens.css', 'theme.css', 'styles.css', 'loading.css', 'global.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css', 'admin-calm.css'].reduce((n, f) => n + gz(f), 0);
    assert.ok(total < 40 * 1024, `Admin CSS: ${(total / 1024).toFixed(1)} KB`);
});
