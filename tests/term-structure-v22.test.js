// v2.2: the term name and period count reach the representative forms, the admin users list, the link list,
// announcements and the student import (v2.1 did the degree form, sign-up, library and admin resource pages).
import test from 'node:test';
import assert from 'node:assert/strict';
import { termWord, termTitle, siteTermLabel, termLabelOfProfile } from '../lib/term-structure.js';
import { representativeTermScope } from '../lib/representative-form.js';
import { parseRepresentativeSubmissions, submissionView } from '../api/representative.js';
import { RepresentativeScreens } from '../component/rep-ui.js';
import { readStudentImport, planStudentImport } from '../lib/student-import.js';
import { renderLinksPage } from '../lib/admin-links-page.js';

const course = (id, label, years, perYear, extra = {}) => ({ id, department_id: 5, active: true, term_label: label, duration_years: years, semesters_per_year: perYear, ...extra });

test('words: a missing label is Semester, a mixed (null) label is period', () => {
    assert.equal(termWord('Trimester'), 'trimester');
    assert.equal(termWord(null), 'period');
    assert.equal(termTitle('Quarter'), 'Quarter');
    assert.equal(termTitle(null), 'Period');
    assert.equal(termTitle('Phase'), 'Phase');
});

test('siteTermLabel: one shared name, or null when the degrees differ; none -> Semester; inactive courses are ignored', () => {
    assert.equal(siteTermLabel([]), 'Semester');
    assert.equal(siteTermLabel(undefined), 'Semester');
    assert.equal(siteTermLabel([course(1, 'Trimester', 3, 3), course(2, 'Trimester', 4, 3)]), 'Trimester');
    assert.equal(siteTermLabel([course(1, 'Trimester', 3, 3), course(2, null, 4, 2)]), null);
    assert.equal(siteTermLabel([course(1, 'Trimester', 3, 3), course(2, 'Quarter', 4, 4, { active: false })]), 'Trimester');
});

test('a profile whose degree_custom came back as JSON text still gives its term label', () => {
    assert.equal(termLabelOfProfile({ degree_custom: '{"termLabel":"Quarter"}' }), 'Quarter');
    assert.equal(termLabelOfProfile({ degree_custom: 'not json' }), 'Semester');
    assert.equal(termLabelOfProfile({ degree_course_id: 3, term_label: 'Term', degree_custom: '{"termLabel":"Quarter"}' }), 'Term');
});

test('representative scope: own degree first, else the department; the most periods wins; no rows keep eight semesters', () => {
    const rows = [course(1, 'Trimester', 3, 3), course(2, 'Trimester', 4, 3), course(3, 'Quarter', 2, 4, { department_id: 9 })];
    assert.deepEqual(representativeTermScope(rows, 5, null), { termLabel: 'Trimester', periodCount: 12 });
    assert.deepEqual(representativeTermScope(rows, 5, 1), { termLabel: 'Trimester', periodCount: 9 });
    assert.deepEqual(representativeTermScope([...rows, course(4, 'Semester', 4, 2)], 5, null), { termLabel: null, periodCount: 12 });
    assert.deepEqual(representativeTermScope(rows, 77, null), { termLabel: 'Semester', periodCount: 8 });
    assert.deepEqual(representativeTermScope(undefined, 5, null), { termLabel: 'Semester', periodCount: 8 });
});

test('representative submissions: the last period follows the degree; the old limit of eight stays without a context', () => {
    const base = { title: 'Lecture', course: 'Maths', category: 'lectureVideo', linkType: 'yt', url: 'https://youtu.be/abc', audienceMode: 'own', batch: '', note: '' };
    const ninth = parseRepresentativeSubmissions({ ...base, semester: 'Trimester 9' }, { categories: ['lectureVideo'], courseIds: [], maxPeriods: 9, termLabel: 'Trimester' });
    assert.equal(ninth.error, undefined);
    const tenth = parseRepresentativeSubmissions({ ...base, semester: 'Trimester 10' }, { categories: ['lectureVideo'], courseIds: [], maxPeriods: 9, termLabel: 'Trimester' });
    assert.match(tenth.error, /Choose a trimester: COM, Pre-acd or 1 to 9\./);
    const mixed = parseRepresentativeSubmissions({ ...base, semester: 'Period 13' }, { categories: ['lectureVideo'], courseIds: [], maxPeriods: 12, termLabel: null });
    assert.match(mixed.error, /Choose a period: COM, Pre-acd or 1 to 12\./);
    const legacy = parseRepresentativeSubmissions({ ...base, semester: 'Semester 9' }, { categories: ['lectureVideo'], courseIds: [] });
    assert.match(legacy.error, /Choose a semester: COM, Pre-acd or 1 to 8\./);
});

test('submission list words use the degree term label', () => {
    const row = { id: 1, title: 't', course: 'c', semester: 4, status: 'pending', link_url: 'https://example.com' };
    assert.equal(submissionView(row, [], 'Trimester').semesterLabel, 'Trimester 4');
    assert.equal(submissionView(row, [], null).semesterLabel, 'Period 4');
    assert.equal(submissionView(row).semesterLabel, 'Semester 4');
});

test('representative form: names and number of periods follow the degree', () => {
    const request = { status: 'approved' };
    const trimester = RepresentativeScreens({ rep: { name: 'A' }, request, termLabel: 'Trimester', periodCount: 9, categories: [] });
    assert.match(trimester, /Trimester 9/);
    assert.doesNotMatch(trimester, /Trimester 10/);
    assert.match(trimester, /Select trimester/);
    assert.doesNotMatch(trimester, /Select semester/);
    const mixed = RepresentativeScreens({ rep: { name: 'A' }, request, termLabel: null, periodCount: 12, categories: [] });
    assert.match(mixed, /Period 12/);
    assert.match(mixed, /Select period/);
    const plain = RepresentativeScreens({ rep: { name: 'A' }, request, categories: [] });
    assert.match(plain, /Semester 8/);
    assert.doesNotMatch(plain, /Semester 9/);
});

test('student import: other column names work, and messages use the student\'s own term word', () => {
    const file = readStudentImport('username,trimester\nnimal,Trimester 4\nkamal,Pre-acd');
    assert.equal(file.error, '');
    assert.deepEqual(file.rows.map(row => [row.username, row.semester]), [['nimal', 4], ['kamal', 9]]);
    assert.match(readStudentImport('username,grade\nx,3').error, /"semester" column/);
    const found = { byUsername: new Map([['nimal', { username: 'nimal', current_semester: 3, max_semester: 9, term_label: 'Trimester' }]]), byIndex: new Map() };
    const plan = planStudentImport([{ line: 2, username: 'nimal', index: '', semester: 4 }], found);
    assert.deepEqual(plan.changes.map(change => [change.from, change.to]), [['Trimester 3', 'Trimester 4']]);
    const tooFar = planStudentImport([{ line: 2, username: 'nimal', index: '', semester: 11 }], found);
    assert.match(tooFar.problems[0].message, /trimester 10 is more than their degree has \(9\)/);
});

test('admin link list: the label follows the site term name, and a mixed site says Period', () => {
    const resource = { id: 1, title: 'x', category: 'lectureVideo', semester: 3, active: true, visible: true, link_url: 'https://example.com' };
    const render = termLabel => renderLinksPage({ categories: [], resources: [resource], departments: [], pickableCourses: [], universities: [], faculties: [], termLabel, filters: { search: '', visibility: 'all', status: 'all', sort: 'newest', category: '', batch: '', batchChoices: [], semester: '', pageSize: 20, total: 1, page: 1, pageCount: 1 }, base: '/team/admin/links' });
    assert.match(render('Trimester'), /Trimester 3/);
    assert.match(render(null), /Period 3/);
    assert.match(render(undefined), /Semester 3/);
});
