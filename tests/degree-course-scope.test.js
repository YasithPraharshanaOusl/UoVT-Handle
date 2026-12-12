// Tests for: degree courses on students, resources and representatives (who sees a resource, the sign-up question, one
// representative per degree course). Run with:  npm test      (no database needed; the real-database check is in
// tests/postgres-degree-scope.test.js and runs only when ULLMS_TEST_DATABASE_URL is set)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanIdList, scopeIdsOf, hasScopes, libraryKey, visibleToStudentSql, assertScopesUsable, replaceScopes } from '../lib/resource-scope.js';
import { pickableDegreeCourses, chosenCourseIds, renderCoursePicker } from '../lib/resource-audience.js';
import { validateStudentProfile } from '../lib/student-profile.js';
import { createRepresentativeStore } from '../lib/representative-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const flat = text => text.replace(/\s+/g, ' ');

// ------------------------------------------------------------ the one visibility rule

test('scope ids are strict whole numbers, unique, and empty for a public resource', () => {
    assert.deepEqual(cleanIdList(['3', 3, ' 4 ', '1e1', 0, true, [5], null, 'x']), [3]);
    assert.deepEqual(cleanIdList('7'), [7]);
    assert.deepEqual(cleanIdList(undefined), []);
    assert.deepEqual(scopeIdsOf({ all: false, degreeCourseIds: ['2', '2', '5'], facultyIds: ['9'] }), { universityIds: [], facultyIds: [9], degreeCourseIds: [2, 5] });
    assert.deepEqual(scopeIdsOf({ all: true, degreeCourseIds: [2] }), { universityIds: [], facultyIds: [], degreeCourseIds: [] });
    assert.equal(hasScopes(scopeIdsOf({ all: false, departmentIds: [1] })), false);
    assert.equal(hasScopes(scopeIdsOf({ all: false, universityIds: [1] })), true);
});

test('the library key is the department and the degree course, and 0 when there is none', () => {
    assert.equal(libraryKey(7, null), '7:0');
    assert.equal(libraryKey(7, 12), '7:12');
    assert.equal(libraryKey(null, null), 'all:0');
});

test('the visibility SQL lets in public, the department, and a course / faculty / university scope, with the placeholders handed in', () => {
    const sql = flat(visibleToStudentSql('resource', '$1', '$2'));
    assert.match(sql, /resource\.visible_to_all_departments = TRUE/);
    assert.match(sql, /access\.resource_id = resource\.id AND access\.department_id = \$1::BIGINT/);
    assert.match(sql, /scope\.degree_course_id = \$2::BIGINT/);
    assert.match(sql, /scope\.faculty_id = \(SELECT own_department\.faculty_id FROM portal_departments AS own_department WHERE own_department\.id = \$1::BIGINT\)/);
    assert.match(sql, /scope\.university_id = /);
});

test('the library, the Pin Board and the representative numbers all use that one rule (no private copy is left)', () => {
    for (const file of ['lib/resource-store.js', 'lib/announcement-store.js', 'lib/representative-store.js']) {
        const text = read(file);
        assert.match(text, /visibleToStudentSql\(/, file);
        assert.doesNotMatch(text, /visible_to_all_departments = TRUE OR EXISTS/, file + ' still has its own copy of the rule');
    }
});

function fakeClient(rowsFor = () => []) {
    const calls = [];
    return { calls, async query(sql, params) { calls.push({ sql: flat(sql), params }); const rows = rowsFor(sql, params); return { rows, rowCount: rows.length }; } };
}

test('a scope that is not active is refused with one sentence, an empty scope asks nothing', async () => {
    const none = fakeClient();
    await assertScopesUsable(none, { universityIds: [], facultyIds: [], degreeCourseIds: [] });
    assert.equal(none.calls.length, 0);
    await assert.rejects(() => assertScopesUsable(fakeClient(() => []), { universityIds: [], facultyIds: [], degreeCourseIds: [4] }), /degree courses are not active/);
    await assert.rejects(() => assertScopesUsable(fakeClient(() => []), { universityIds: [], facultyIds: [4], degreeCourseIds: [] }), /faculties are not active/);
    await assert.rejects(() => assertScopesUsable(fakeClient(() => []), { universityIds: [4], facultyIds: [], degreeCourseIds: [] }), /universities are not active/);
    const ok = fakeClient(() => [{ id: 4 }]);
    await assertScopesUsable(ok, { universityIds: [], facultyIds: [], degreeCourseIds: [4] });
    assert.match(ok.calls[0].sql, /course\.active = TRUE AND department\.active = TRUE AND faculty\.active = TRUE AND university\.active = TRUE/);
});

test('saving an audience replaces every scope row of the resource: delete first, then one insert per id', async () => {
    const client = fakeClient();
    await replaceScopes(client, 9, { universityIds: [], facultyIds: [3], degreeCourseIds: [5, 6] });
    assert.deepEqual(client.calls.map(call => call.sql.split(' (')[0]), [
        'DELETE FROM portal_resource_scopes WHERE resource_id = $1',
        'INSERT INTO portal_resource_scopes', 'INSERT INTO portal_resource_scopes', 'INSERT INTO portal_resource_scopes'
    ]);
    assert.deepEqual(client.calls.slice(1).map(call => call.params), [[9, 3], [9, 5], [9, 6]]);
    const publicSave = fakeClient();
    await replaceScopes(publicSave, 9, scopeIdsOf({ all: true }));
    assert.equal(publicSave.calls.length, 1, 'public: old scopes are removed, none added');
});

// ------------------------------------------------------------ the admin picker

const departments = [
    { id: 1, name: 'BST', faculty: 'Technology', university: 'ULLMS' },
    { id: 2, name: 'ICT', faculty: 'Technology', university: 'ULLMS' },
    { id: 3, name: 'Old', faculty: 'Technology', university: 'ULLMS', active: false }
];
const courseRows = [
    { id: 11, department_id: 1, name: 'Food Tech', code: 'FT', sort_order: 2, active: true },
    { id: 10, department_id: 1, name: 'Bio Systems', code: null, sort_order: 1, active: true },
    { id: 12, department_id: 1, name: 'Closed', active: false },
    { id: 20, department_id: 2, name: 'Only one', active: true },
    { id: 30, department_id: 3, name: 'A', active: true }, { id: 31, department_id: 3, name: 'B', active: true }
];

test('a degree course is offered only for an active department with two or more active courses, in the course order', () => {
    const picked = pickableDegreeCourses(departments, courseRows);
    assert.deepEqual(picked.map(course => course.id), [10, 11]);
    assert.equal(picked[0].departmentName, 'BST');
    assert.deepEqual(pickableDegreeCourses(departments, null), []);
});

test('only picked courses come back from a form; anything else makes the whole answer null', () => {
    const picked = pickableDegreeCourses(departments, courseRows);
    assert.deepEqual(chosenCourseIds(['10', '11'], picked), [10, 11]);
    assert.deepEqual(chosenCourseIds('10', picked), [10]);
    assert.deepEqual(chosenCourseIds(undefined, picked), []);
    for (const bad of [['10', '20'], ['10', 'x'], ['10', '1e1'], ['12'], ['999']]) assert.equal(chosenCourseIds(bad, picked), null, JSON.stringify(bad));
});

test('the course picker is grouped by department, escapes every name and ticks what was chosen', () => {
    const picked = pickableDegreeCourses([{ id: 1, name: 'B<S>T', faculty: 'F"', university: 'U' }], [
        { id: 10, department_id: 1, name: '<b>One</b>', code: 'A&B', sort_order: 1, active: true }, { id: 11, department_id: 1, name: 'Two', sort_order: 2, active: true }
    ]);
    const html = renderCoursePicker(picked, new Set(['11']));
    assert.match(html, /^<div class="admin-course-choices" hidden>/);
    assert.ok(!html.includes('<b>One</b>') && !html.includes('B<S>T'));
    assert.match(html, /value="11" data-label="B&lt;S&gt;T → Two" data-chip-label="Two" checked/);
    assert.equal((html.match(/<fieldset/g) || []).length, 1);
    assert.match(renderCoursePicker(picked, new Set(), { hidden: false }), /^<div class="admin-course-choices">/);
});

// ------------------------------------------------------------ the sign-up question

const options = {
    universities: [{ id: 1, name: 'ULLMS' }],
    faculties: [{ id: 10, university_id: 1, name: 'Technology' }],
    departments: [{ id: 100, faculty_id: 10, name: 'BST' }, { id: 101, faculty_id: 10, name: 'ICT' }],
    degreeCourses: [{ id: 5, name: 'Bio Systems', department_id: 100 }, { id: 6, name: 'Food Tech', department_id: 100 }]
};
const good = {
    degreeAward: 'BTECH', degreeMode: 'honours', degreeYears: '4', degreeSemesters: '2', degreeField: '0613', universityIndexNo: 'bst/21/001', universityId: '1', facultyId: '10', departmentId: '100', currentSemester: '3',
    gender: 'female', dateOfBirth: '2002-05-17', telephone: '+94 77 123 4567', universityEmail: 'kasun@university.example', termsAccepted: 'yes'
};

test('a department with several degree courses needs one of its own, or a described degree; the choice is kept as a number', () => {
    const noDegree = { ...good };
    for (const key of ['degreeAward', 'degreeMode', 'degreeYears', 'degreeSemesters', 'degreeField']) delete noDegree[key];
    assert.match(validateStudentProfile(noDegree, options).error, /Choose your degree from the list/);
    assert.match(validateStudentProfile({ ...noDegree, degreeCourseId: '99' }, options).error, /Choose your degree from the list/);
    assert.match(validateStudentProfile({ ...noDegree, degreeCourseId: 5 }, options).error, /Choose your degree from the list/, 'only the text a form sends is accepted');
    assert.equal(validateStudentProfile({ ...noDegree, degreeCourseId: '6' }, options).profile.degreeCourseId, 6);
    const typed = validateStudentProfile({ ...good, degreeCourseId: '__other__' }, options);
    assert.equal(typed.profile.degreeCourseId, null);
    assert.equal(typed.profile.degreeCustom.awardCode, 'BTECH');
});
test('one listed degree is chosen for the student; a department with none asks the student to describe it', () => {
    const one = { ...options, degreeCourses: [{ id: 5, name: 'Only', department_id: 100 }] };
    const noDegree = { ...good };
    for (const key of ['degreeAward', 'degreeMode', 'degreeYears', 'degreeSemesters', 'degreeField']) delete noDegree[key];
    assert.equal(validateStudentProfile(noDegree, one).profile.degreeCourseId, 5);
    const none = validateStudentProfile({ ...good, departmentId: '101', degreeCourseId: '5' }, options);
    assert.equal(none.error, undefined);
    assert.equal(none.profile.degreeCourseId, null, 'a course of another department is ignored');
    assert.equal(none.profile.degreeCustom.studyMode, 'honours');
    assert.match(validateStudentProfile({ ...noDegree, departmentId: '101' }, options).error, /degree award/);
    assert.match(validateStudentProfile({ ...good, departmentId: '101', degreeYears: '6', degreeSemesters: '3' }, options).error, /at most 16 semesters/);
    assert.match(validateStudentProfile({ ...good, departmentId: '101', degreeMode: 'general', degreeYears: '3', currentSemester: '7' }, options).error, /1 to 6/);
});
test('the three sign-up pages carry the degree block, the options give every active course and the catalogue', () => {
    assert.match(read('component/signup.comp.jsx'), /data-degree-course-group/, 'a component cannot import, so the sign-up carries the markup itself');
    assert.equal((read('pages/account.jsx').match(/\$\{degreeCourseField\(\)\}/g) || []).length, 2, 'profile completion and settings');
    assert.match(read('lib/degree-course-field.js'), /data-degree-custom-group/);
    assert.match(read('pages/account.jsx'), /data-degree-course=\"/, 'the settings page preselects the saved course');
    assert.match(read('pages/account.jsx'), /data-degree-custom=\"/, 'and the saved described degree');
    assert.match(read('pages/js/organization-selector.js'), /data\.degreeCourses/);
    assert.match(flat(read('lib/organization-review-store.js')), /degreeCatalogue: catalogueForClient\(\)/);
    assert.doesNotMatch(flat(read('lib/organization-review-store.js')), /HAVING COUNT\(\*\) >= 2/);
    const strip = text => text.replace(/\s+/g, ' ').replace(/> </g, '><');
    const inline = read('component/signup.comp.jsx');
    assert.ok(strip(inline).includes(strip(read('lib/degree-course-field.js').split('return `')[1].split('`;')[0])), 'the sign-up markup equals the shared one');
});

// ------------------------------------------------------------ representatives

function repStore(rowsFor, visibilityLog = []) {
    const client = {
        queries: [],
        async query(sql, params) { client.queries.push({ sql: flat(sql), params }); const rows = rowsFor(flat(sql), params) || []; return { rows, rowCount: rows.length }; },
        release() {}
    };
    const pool = { query: client.query, connect: async () => client };
    return { client, store: createRepresentativeStore({
        getPool: () => pool, ensurePlatformSchema: async () => {}, clearMemo: () => {},
        saveResourceInTransaction: async (c, category, semester, resource, visibility) => { visibilityLog.push(visibility); return { id: 55 }; }
    }) };
}

test('a student of a department with several degree courses must choose one before applying to be its representative', async () => {
    const { store, client } = repStore(sql => /FROM portal_users AS student/.test(sql) ? [{ department_id: 100, degree_course_id: null, asks_degree_course: true }] : []);
    assert.deepEqual(await store.requestRepresentativeAccess('sam'), { status: 'needs_degree_course' });
    assert.ok(client.queries.some(query => query.sql === 'ROLLBACK'));
    assert.ok(!client.queries.some(query => /INSERT INTO portal_representative_requests/.test(query.sql)), 'nothing was requested');
});

test('the request copies the student\'s degree course, so there can be one representative per course', async () => {
    const { store, client } = repStore(sql => /FROM portal_users AS student/.test(sql) ? [{ department_id: 100, degree_course_id: 6, asks_degree_course: true }]
        : /INSERT INTO portal_representative_requests/.test(sql) ? [{ status: 'pending' }] : []);
    assert.equal((await store.requestRepresentativeAccess('sam')).status, 'pending');
    const insert = client.queries.find(query => /INSERT INTO portal_representative_requests/.test(query.sql));
    assert.deepEqual(insert.params, ['sam', 100, 6]);
    assert.match(insert.sql, /degree_course_id = EXCLUDED\.degree_course_id/);
});

test('an approved video of a degree-course representative is set for that course only; a department representative\'s stays department-wide', async () => {
    const log = [];
    const withCourse = repStore(sql => /FROM portal_representative_submissions AS submission/.test(sql)
        ? [{ id: 1, username: 'sam', department_id: 100, degree_course_id: 6, semester: 2, course: 'Maths', title: 'L1', link_url: 'https://youtu.be/x' }] : [], log);
    assert.equal(await withCourse.store.reviewRepresentativeSubmission(1, true, 'admin'), true);
    assert.deepEqual(log[0], { all: false, departmentIds: [], degreeCourseIds: [6] });
    assert.ok(withCourse.client.queries.find(query => /INSERT INTO portal_representative_messages/.test(query.sql)).params[1].includes('degree course learning library'));
    const departmentWide = repStore(sql => /FROM portal_representative_submissions AS submission/.test(sql)
        ? [{ id: 2, username: 'ann', department_id: 100, degree_course_id: null, semester: 2, course: 'Maths', title: 'L2', link_url: 'https://x.lk/y' }] : [], log);
    await departmentWide.store.reviewRepresentativeSubmission(2, true, 'admin');
    assert.deepEqual(log[1], { all: false, departmentIds: [100] });
});

test('a representative\'s submission is stored with the degree course of the approved request', async () => {
    const { store, client } = repStore(sql => /FROM portal_representative_requests AS request/.test(sql) ? [{ department_id: 100, degree_course_id: 6 }]
        : /INSERT INTO portal_representative_submissions/.test(sql) ? [{ id: 1, title: 'L1' }] : []);
    await store.createRepresentativeSubmissions('sam', [{ title: 'L1', course: 'Maths', semester: 1, url: 'https://youtu.be/x' }]);
    const insert = client.queries.find(query => /INSERT INTO portal_representative_submissions/.test(query.sql));
    assert.deepEqual(insert.params.slice(0, 3), ['sam', 100, 6]);
});

test('the dashboard counts the students and videos of the representative\'s own degree course, or of the whole department when there is none', async () => {
    const seen = [];
    const { store } = repStore((sql, params) => {
        seen.push({ sql, params });
        return /FROM portal_representative_requests AS request/.test(sql) && !/student_count/.test(sql) ? [{ status: 'approved', department_id: 100, degree_course_id: 6, department: 'BST' }] : [{ student_count: 3, video_count: 1 }];
    });
    await store.getRepresentativeDashboard('sam');
    const counts = seen.find(query => /student_count/.test(query.sql));
    assert.deepEqual(counts.params, [100, 'sam', 6]);
    assert.match(counts.sql, /\$3::BIGINT IS NULL OR student\.degree_course_id = \$3/);
    assert.match(counts.sql, /scope\.degree_course_id = \$3::BIGINT/);
});

test('the representative pages and the admin page show the degree course', () => {
    assert.match(read('component/rep-ui.js'), /rep-degree-course/);
    assert.match(read('pages/team/representative/layout.jsx'), /YOUR DEGREE COURSE/);
    assert.match(read('pages/team/admin/representatives.jsx'), /assigned_degree_course/);
    assert.match(read('api/representative.js'), /needs_degree_course/);
});
