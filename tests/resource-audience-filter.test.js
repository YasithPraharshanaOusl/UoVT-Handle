// Admin Resource links: filter by where the link is set (University → Faculty → Department → Degree) and by semester.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAudienceFilter, audienceClause, readSemesterFilter } from '../lib/resource-audience-filter.js';
import { createResourceAdminStore } from '../lib/resource-admin-store.js';
import { renderLinksPage } from '../lib/admin-links-page.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const organisation = {
    universities: [{ id: 1, name: 'Home University', active: true }, { id: 2, name: 'Other University', active: true }],
    faculties: [
        { id: 10, name: 'Technology', university_id: 1, university: 'Home University', active: true },
        { id: 11, name: 'Business', university_id: 1, university: 'Home University', active: true },
        { id: 20, name: 'Science', university_id: 2, university: 'Other University', active: true }
    ],
    departments: [
        { id: 100, name: 'Software', faculty_id: 10, faculty: 'Technology', university_id: 1, university: 'Home University', active: true },
        { id: 101, name: 'Networks', faculty_id: 10, faculty: 'Technology', university_id: 1, university: 'Home University', active: true },
        { id: 110, name: 'Marketing', faculty_id: 11, faculty: 'Business', university_id: 1, university: 'Home University', active: true },
        { id: 200, name: 'Physics', faculty_id: 20, faculty: 'Science', university_id: 2, university: 'Other University', active: true }
    ],
    courses: [{ id: 1000, name: 'BSc Software', departmentId: 100 }, { id: 1001, name: 'BSc Games', departmentId: 100 }]
};

test('nothing asked: no level, every choice listed', () => {
    const answer = resolveAudienceFilter(organisation, {});
    assert.equal(answer.level, '');
    assert.equal(answer.facultyOptions.length, 3);
    assert.equal(answer.departmentOptions.length, 4);
    assert.deepEqual(answer.courseOptions, []);
    assert.equal(answer.manyUniversities, true);
});

test('each choice narrows the next one: faculty → its departments only', () => {
    const answer = resolveAudienceFilter(organisation, { university: '1', faculty: '10' });
    assert.equal(answer.level, 'faculty');
    assert.deepEqual(answer.departmentOptions.map(item => item.name), ['Networks', 'Software']);
    assert.deepEqual(answer.facultyOptions.map(item => item.name), ['Business', 'Technology'], 'only the faculties of that university');
    const dept = resolveAudienceFilter(organisation, { faculty: '10', department: '100' });
    assert.equal(dept.level, 'department');
    assert.deepEqual(dept.courseOptions.map(item => item.name), ['BSc Software', 'BSc Games'], 'the degree box appears for a department with several degrees');
    assert.equal(resolveAudienceFilter(organisation, { department: '101' }).courseOptions.length, 0);
});

test('a lower choice fills in the ones above it, and a wrong one is dropped', () => {
    const filled = resolveAudienceFilter(organisation, { course: '1001' });
    assert.deepEqual([filled.university, filled.faculty, filled.department, filled.course, filled.level, filled.id], ['1', '10', '100', '1001', 'course', '1001']);
    const wrong = resolveAudienceFilter(organisation, { university: '99', faculty: '10' });
    assert.equal(wrong.university, '1', 'the university comes from the faculty');
    assert.equal(resolveAudienceFilter(organisation, { university: '99' }).level, '', 'an unknown university is ignored');
    assert.equal(resolveAudienceFilter(organisation, { faculty: '10', department: '200' }).faculty, '20', 'a department of another faculty wins and its faculty follows');
    for (const bad of ['abc', '0', '-1', '1; DROP TABLE x', '', '1'.repeat(30)]) assert.equal(resolveAudienceFilter(organisation, { department: bad }).department, '', bad);
    assert.equal(resolveAudienceFilter(organisation, { course: '5555', department: '101' }).level, 'department', 'an unknown degree falls back to the department');
});

test('one university only: the University box is not needed', () => {
    const single = resolveAudienceFilter({ ...organisation, universities: [organisation.universities[0]] }, {});
    assert.equal(single.manyUniversities, false);
});

test('the SQL says "set for this place or anything inside it" with one placeholder', () => {
    assert.equal(audienceClause('nonsense', 1), '');
    for (const level of ['course', 'department', 'faculty', 'university']) {
        const clause = audienceClause(level, 4);
        assert.match(clause, /\$4/, level);
        assert.doesNotMatch(clause, /\$[1-35-9]/, level);
        assert.match(clause, /portal_resource_(scopes|departments)/);
    }
    assert.match(audienceClause('department', 1), /portal_resource_departments[\s\S]*portal_degree_courses/, 'a department includes the degrees inside it');
    assert.match(audienceClause('university', 1), /portal_faculties[\s\S]*portal_departments/, 'a university includes faculties, departments and degrees');
    assert.doesNotMatch(audienceClause('department', 1), /visible_to_all_departments/, 'public links are not "set for" a place');
});

test('the semester filter accepts Common, Pre-academic, and codes through Semester 16', () => {
    assert.equal(readSemesterFilter('0'), 0);
    assert.equal(readSemesterFilter('9'), 9);
    assert.equal(readSemesterFilter('3'), 3);
    assert.equal(readSemesterFilter('10'), 10);
    assert.equal(readSemesterFilter('17'), 17);
    for (const bad of ['', undefined, null, '18', '-1', 'a', '1;', ' ']) assert.equal(readSemesterFilter(bad), null, JSON.stringify(bad));
});

function storeWith(rows = []) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount: rows.length }; } };
    return { queries, store: createResourceAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, validateVisibility: () => [] }) };
}

test('the admin list applies the place and the semester, together with the other filters', async () => {
    const made = storeWith();
    await made.store.getAdminResources({ category: 'lectureVideo', batch: '24', audience: { level: 'faculty', id: '10' }, semester: '3' });
    const { sql, params } = made.queries[0];
    assert.deepEqual(params, ['lectureVideo', '24', '10', 3]);
    assert.match(sql, /resource\.category = \$1/);
    assert.match(sql, /resource\.batch = \$2/);
    assert.match(sql, /audience_department\.faculty_id = \$3/);
    assert.match(sql, /resource\.semester = \$4/);

    const none = storeWith();
    await none.store.getAdminResources({ audience: { level: 'department', id: 'x; DROP' }, semester: 'x' });
    assert.deepEqual(none.queries[0].params, [], 'an id that is not plain digits is never sent to the database');
    assert.doesNotMatch(none.queries[0].sql, /audience/);

    const semesterZero = storeWith();
    await semesterZero.store.getAdminResources({ semester: '0' });
    assert.deepEqual(semesterZero.queries[0].params, [0], 'Common (0) is a real semester choice');
});

const page = (filters, extra = {}) => renderLinksPage({
    categories: [{ slug: 'lectureVideo', label: 'Lecture videos' }],
    resources: [], departments: organisation.departments.map(item => ({ ...item, faculty_active: true, university_active: true })), pickableCourses: [],
    universities: organisation.universities, faculties: organisation.faculties, base: '/team/admin/links',
    filters: { search: '', visibility: 'all', status: 'all', category: '', batch: '', batchChoices: { batches: [], withoutBatch: 0 }, semester: '', page: 1, pageSize: 25, total: 0, pageCount: 1,
        audience: resolveAudienceFilter(organisation, {}), ...filters }, ...extra
});

test('the page: place boxes under the toolbar, closed until one is used, each clearing the ones below', () => {
    const closed = page({});
    assert.match(closed, /<details class="am-more-filters">/);
    assert.match(closed, /name="resourceUniversity"/);
    assert.match(closed, /name="resourceFaculty"/);
    assert.match(closed, /name="resourceDepartment"/);
    assert.match(closed, /name="resourceSemester"/);
    assert.doesNotMatch(closed, /name="resourceCourse" data-filter-place/, 'no degree box until a department with several degrees is chosen');
    assert.match(closed, /<optgroup label="Home University › Technology">/, 'departments are grouped by faculty (with the university when several exist)');
    assert.match(page({ audience: resolveAudienceFilter(organisation, { university: '1' }) }), /<optgroup label="Technology">/, 'inside one university the group is just the faculty');
    assert.match(closed, /name="resourceFaculty"[^>]*onchange="if \(this\.form\.elements\.resourceDepartment\)[^"]*resourceCourse/, 'choosing a faculty clears the department and degree');

    const open = page({ audience: resolveAudienceFilter(organisation, { department: '100' }), semester: '3' });
    assert.match(open, /<details class="am-more-filters" open>/);
    assert.match(open, /<span class="am-more-count">2<\/span>/);
    assert.match(open, /name="resourceCourse" data-filter-place/);
    assert.match(open, /value="1000">BSc Software/);
    assert.match(open, /<option value="100" selected>Software/);
    assert.match(open, /<option value="3" selected>/);
    assert.match(open, /href="\/team\/admin\/links">Clear/, 'Clear shows while a place or semester is chosen');
    assert.doesNotMatch(page({ audience: resolveAudienceFilter({ ...organisation, universities: [organisation.universities[0]] }, {}) }), /name="resourceUniversity" data-filter-place/, 'one university: no University box');
});

test('the place and semester are kept in the drawer forms, the status chips and the pager', () => {
    const html = page({ audience: resolveAudienceFilter(organisation, { department: '100' }), semester: '3', total: 80, pageCount: 4 });
    assert.match(html, /name="resourceDepartment" value="100"/);
    assert.match(html, /name="resourceFaculty" value="10"/);
    assert.match(html, /name="resourceSemester" value="3"/);
    assert.match(html, /resourceDepartment=100/);
    assert.match(html, /resourceSemester=3/);
});

test('the admin route reads the place and the semester', () => {
    const source = read('pages/team/admin/settings.jsx');
    assert.match(source, /resolveAudienceFilter\(\{ universities, faculties, departments, courses: pickableCourses \}/);
    assert.match(source, /filters\?\.resourceUniversity/);
    assert.match(source, /readSemesterFilter\(filters\?\.resourceSemester\)/);
});
