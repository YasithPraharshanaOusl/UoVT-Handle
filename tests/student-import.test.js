// Students > Import CSV: update the current semester of students that already exist. Reading, planning, the store and the pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, readStudentSemester, readStudentImport, planStudentImport, MAX_IMPORT_ROWS, MAX_IMPORT_CHARS } from '../lib/student-import.js';
import { createStudentImportStore, maxSemesterOf } from '../lib/student-import-store.js';
import { renderImportForm, renderImportPreview } from '../lib/admin-student-import-page.js';
import { STUDENT_EXPORT_COLUMNS, studentExportRows } from '../lib/student-export.js';
import { toCsv } from '../api/helpers.js';
import { AREAS } from '../lib/admin-sections.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

test('the CSV reader: quotes, doubled quotes, commas and line breaks inside quotes, a BOM, CRLF, blank lines', () => {
    assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseCsv('﻿a,b\n\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
    assert.deepEqual(parseCsv('a,b\n"line\nbreak",2'), [['a', 'b'], ['line\nbreak', '2']]);
    assert.deepEqual(parseCsv('a\rb'), [['a'], ['b']], 'a lone CR ends a row');
    assert.deepEqual(parseCsv(''), []);
    assert.deepEqual(parseCsv(',\n'), [], 'a row of empty cells is dropped');
});

test('what the export writes is read back exactly (a round trip)', () => {
    const students = [{ username: 'a', department: 'Arts, "Media"', current_semester: 3, account_active: true }, { username: 'b', department: 'ICT', current_semester: 9 }];
    const table = parseCsv(toCsv(STUDENT_EXPORT_COLUMNS, studentExportRows(students)));
    assert.deepEqual(table[0], [...STUDENT_EXPORT_COLUMNS]);
    assert.equal(table[1][5], 'Arts, "Media"');
    const file = readStudentImport(toCsv(STUDENT_EXPORT_COLUMNS, studentExportRows(students)));
    assert.deepEqual(file.rows.map(r => [r.username, r.semester]), [['a', 3], ['b', 9]]);
});

test('semester words and numbers cover semesters 1-24; Common is refused and plain 9 remains Pre-academic', () => {
    for (const [text, value] of [
        ['3', 3], [' 8 ', 8], ['Sem 3', 3], ['sem3', 3], ['Semester 2', 2],
        ['Semester 9', 10], ['Sem 10', 11], ['16', 17], ['Pre-acd', 9],
        ['pre-academic', 9], ['9', 9]
    ]) assert.equal(readStudentSemester(text), value, text);
    for (const text of ['COM', 'common', '0', '25', '3.5', 'three', '', '  ', null, undefined, 'Sem']) assert.equal(readStudentSemester(text), null, String(text));
});

test('the file needs a key column and a semester column, rows and a sensible size', () => {
    assert.match(readStudentImport('').error, /Choose a CSV file/);
    assert.match(readStudentImport('name,semester\nx,3').error, /"username" or an "index_number"/);
    assert.match(readStudentImport('username,grade\nx,3').error, /"semester" column/);
    assert.match(readStudentImport('username,semester\n').error, /no student rows/);
    assert.match(readStudentImport('x'.repeat(MAX_IMPORT_CHARS + 1)).error, /too large/);
    const many = 'username,semester\n' + Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `u${i},3`).join('\n');
    assert.match(readStudentImport(many).error, /At most 5000/);
    // header spelling: spaces, capitals, other names
    const read1 = readStudentImport('Index Number,Current Semester\nICT/21/001,Sem 4');
    assert.deepEqual(read1.rows, [{ line: 2, username: '', index: 'ICT/21/001', semester: 4 }]);
    assert.deepEqual(readStudentImport('USERNAME,Semester\nNimal ,2').rows, [{ line: 2, username: 'nimal', index: '', semester: 2 }], 'usernames are matched in lower case');
});

test('rows: an empty semester is skipped quietly; a bad one or no key is a problem with its line number', () => {
    const file = readStudentImport('username,semester\na,3\nb,\nc,COM\n,4\nd,Sem 9\ne,2');
    assert.deepEqual(file.rows.map(r => [r.line, r.username, r.semester]), [[2, 'a', 3], [6, 'd', 10], [7, 'e', 2]]);
    assert.deepEqual(file.problems.map(p => p.line), [4, 5]);
    assert.match(file.problems[0].message, /"COM" is not a study period/);
    assert.match(file.problems[1].message, /No username or index number/);
});

const student = (username, semester, max = 8) => ({ username, current_semester: semester, max_semester: max });
const found = (...list) => ({ byUsername: new Map(list.map(s => [s.username, s])), byIndex: new Map() });

test('the plan: changes, already-correct, unknown, too-high for the degree, repeated student', () => {
    const lookup = found(student('a', 2), student('b', 3), student('c', 1, 6));
    const rows = [{ line: 2, username: 'a', index: '', semester: 3 }, { line: 3, username: 'b', index: '', semester: 3 }, { line: 4, username: 'zzz', index: '', semester: 3 },
        { line: 5, username: 'c', index: '', semester: 10 }, { line: 6, username: 'a', index: '', semester: 4 }, { line: 7, username: 'c', index: '', semester: 9 }];
    const plan = planStudentImport(rows, lookup);
    assert.deepEqual(plan.changes, [{ line: 2, username: 'a', from: 'Sem 2', to: 'Sem 3', semester: 3 }, { line: 7, username: 'c', from: 'Sem 1', to: 'Pre-acd', semester: 9 }]);
    assert.equal(plan.same, 1);
    assert.deepEqual(plan.problems.map(p => p.line), [4, 5, 6]);
    assert.match(plan.problems[1].message, /more than their degree has \(6\)/);
    assert.match(plan.problems[2].message, /already on line 2/);
});

test('an index number that two students share is not guessed; one match works', () => {
    const lookup = { byUsername: new Map(), byIndex: new Map([['ict/21/001', [student('a', 1)]], ['dup', [student('x', 1), student('y', 1)]]]) };
    const plan = planStudentImport([{ line: 2, username: '', index: 'ICT/21/001', semester: 2 }, { line: 3, username: '', index: 'DUP', semester: 2 }, { line: 4, username: '', index: 'none', semester: 2 }], lookup);
    assert.deepEqual(plan.changes.map(c => c.username), ['a']);
    assert.match(plan.problems[0].message, /belongs to 2 students/);
    assert.match(plan.problems[1].message, /No student found for none/);
});

test('the degree length of a student: the course on the list, the degree the student described, else 8', () => {
    assert.equal(maxSemesterOf({ degree_course_id: 1, duration_years: 3, semesters_per_year: 2 }), 6);
    assert.equal(maxSemesterOf({ degree_course_id: 1, duration_years: null, semesters_per_year: null }), 8);
    assert.equal(maxSemesterOf({ degree_course_id: null, degree_custom: { years: 3, semestersPerYear: 2 } }), 6);
    assert.equal(maxSemesterOf({ degree_course_id: null, degree_custom: { years: 'x' } }), 8);
    assert.equal(maxSemesterOf({}), 8);
});

function fakeStore(...answers) {
    const queries = []; const events = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return answers.shift() || { rowCount: 0, rows: [] }; } };
    return { store: createStudentImportStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, recordSecurityEvent: async event => { events.push(event); } }), queries, events };
}

test('the store finds students by username or index in lower case and builds the lookup', async () => {
    const made = fakeStore({ rows: [{ username: 'nimal', university_index_no: 'ICT/21/001', current_semester: 2, degree_course_id: 4, duration_years: 3, semesters_per_year: 2 }] });
    const lookup = await made.store.findStudentsForImport([{ line: 2, username: 'nimal', index: '', semester: 3 }, { line: 3, username: '', index: 'ICT/21/001', semester: 3 }]);
    assert.deepEqual(made.queries[0].params, [['nimal'], ['ict/21/001']]);
    assert.match(made.queries[0].sql, /LOWER\(student\.username\) = ANY\(\$1::TEXT\[\]\) OR LOWER\(student\.university_index_no\) = ANY\(\$2::TEXT\[\]\)/);
    assert.deepEqual(lookup.byUsername.get('nimal'), { username: 'nimal', current_semester: 2, max_semester: 6, term_label: 'Semester' });
    assert.equal(lookup.byIndex.get('ict/21/001').length, 1);
    const none = fakeStore();
    await none.store.findStudentsForImport([]);
    assert.deepEqual(none.queries, [], 'an empty file asks nothing');
});

test('applying changes only the semester column of changed students, in one statement, and writes the audit line', async () => {
    const made = fakeStore({ rowCount: 2 });
    assert.deepEqual(await made.store.applyStudentSemesters([{ username: 'a', semester: 3 }, { username: 'b', semester: 9 }], 'amal', 7), { applied: 2 });
    assert.deepEqual(made.queries[0].params, [['a', 'b'], [3, 9]]);
    assert.match(made.queries[0].sql, /UPDATE portal_users AS student SET current_semester = change\.semester/);
    assert.match(made.queries[0].sql, /current_semester IS DISTINCT FROM change\.semester/);
    assert.doesNotMatch(made.queries[0].sql.replace(/current_semester/g, ''), /password|email|department|degree|university/i, 'nothing else is touched');
    assert.deepEqual(made.events, [{ eventType: 'students_imported', actor: 'amal', detail: '2 students moved to a new study period from a CSV file (7 rows in the file).' }]);
    const empty = fakeStore();
    assert.deepEqual(await empty.store.applyStudentSemesters([], 'amal', 0), { applied: 0 });
    assert.deepEqual(empty.queries, []);
    const none = fakeStore({ rowCount: 0 });
    await none.store.applyStudentSemesters([{ username: 'a', semester: 3 }], 'amal', 1);
    assert.deepEqual(none.events, [], 'nothing changed: nothing audited');
});

test('the form needs no inline script and keeps the pasted text; the preview shows counts, changes, problems and an Update button', () => {
    const form = renderImportForm({ text: 'username,semester\n<b>', error: 'Bad "file"' });
    assert.match(form, /&lt;b&gt;/);
    assert.match(form, /Bad &quot;file&quot;/);
    assert.match(form, /<script src="\/js\/student-import\.js" defer><\/script>/);
    assert.doesNotMatch(form, / on[a-z]+=/);
    const plan = { changes: [{ line: 2, username: 'a<x>', from: 'Sem 2', to: 'Sem 3', semester: 3 }], same: 4, problems: [{ line: 5, message: 'No student found for zed.' }] };
    const html = renderImportPreview({ plan, text: 'username,semester\na,3', fileRows: 6, readProblems: [{ line: 3, message: '"COM" is not a semester' }] });
    assert.match(html, /1 will change/); assert.match(html, /4 already correct/); assert.match(html, /2 problems/); assert.match(html, /6 rows with a semester/);
    assert.match(html, /a&lt;x&gt;/);
    assert.ok(html.indexOf('Line 3') < html.indexOf('Line 5'), 'problems are in file order');
    assert.match(html, /name="action" value="apply"/);
    assert.match(html, /<textarea name="csv" hidden>username,semester\na,3<\/textarea>/);
    assert.match(html, /Update 1 student<\/button>/);
    const nothing = renderImportPreview({ plan: { changes: [], same: 2, problems: [] }, text: 'x', fileRows: 2 });
    assert.doesNotMatch(nothing, /value="apply"/);
    assert.match(nothing, /Nothing to change/);
});

test('the page: its tab, route, permission, the two-step rule, the larger body limit for this path only', () => {
    assert.deepEqual(AREAS.students.tabs.map(tab => tab.id), ['students', 'student-import', 'student-settings']);
    assert.match(read('server.js'), /'student-import': 'team\/admin\/student-import'/);
    assert.match(read('server.js'), /app\.use\('\/team\/admin\/student-import', express\.urlencoded\(\{ extended: true, limit: '3mb' \}\)\);\napp\.use\(express\.urlencoded\(\{ extended: true, limit: '100kb' \}\)\);/);
    const page = read('pages/team/admin/student-import.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.students\.manage'\)/);
    assert.match(page, /action !== 'preview' && action !== 'apply'/);
    assert.match(page, /planStudentImport\(read\.rows, await store\.findStudentsForImport\(read\.rows\)\)/, 'apply plans again against the database as it is now');
    assert.match(page, /res\.redirect\(303, `\$\{HERE\}\?done=\$\{result\.applied\}`\)/);
    assert.match(read('lib/admin-audit.js'), /students_imported: \['Students semesters updated from CSV', 'Students'\]/);
    const script = read('pages/js/student-import.js');
    assert.doesNotMatch(script, /innerHTML|eval\(|new Function/);
});
