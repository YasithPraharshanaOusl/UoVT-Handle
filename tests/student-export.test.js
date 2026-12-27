// The Students page "Export CSV": the rows, the status words, the file name, the audit line, and how the page is wired.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STUDENT_EXPORT_COLUMNS, MAX_EXPORT_ROWS, exportStatus, studentExportRows, studentExportName, studentExportDetail } from '../lib/student-export.js';
import { toCsv } from '../api/helpers.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const student = patch => ({ username: 'nimal', university_index_no: 'ICT/21/001', university_email: 'nimal@uovt.ac.lk', university: 'UoVT', faculty: 'Technology', department: 'ICT',
    current_semester: 3, account_active: true, account_approved: true, email_verified: true, created_at: '2026-10-05T08:00:00Z', ...patch });

test('one row per student with the columns the page shows, and nothing private', () => {
    const [row] = studentExportRows([student()]);
    assert.deepEqual(Object.keys(row), [...STUDENT_EXPORT_COLUMNS]);
    assert.deepEqual(row, { username: 'nimal', index_number: 'ICT/21/001', university_email: 'nimal@uovt.ac.lk', university: 'UoVT', faculty: 'Technology', department: 'ICT',
        semester: 'Sem 3', account_status: 'Active', email_verified: 'Yes', created: '2026-10-05' });
    const text = JSON.stringify(STUDENT_EXPORT_COLUMNS);
    assert.doesNotMatch(text, /password|token|session|phone|telephone|hash/i);
    // a field the list query does not return never leaks in, even when the row carries more
    assert.equal(Object.values(studentExportRows([student({ password_hash: 'secret', telephone: '0771234567' })])[0]).join(' ').includes('secret'), false);
});

test('semester words: COM, Pre-acd, a number, or empty', () => {
    assert.deepEqual(studentExportRows([0, 9, 8, null].map(n => student({ current_semester: n }))).map(r => r.semester), ['COM', 'Pre-acd', 'Sem 8', '']);
});

test('the status is the same word order the page uses', () => {
    assert.equal(exportStatus(student({ account_locked: true, account_active: false })), 'Locked');
    assert.equal(exportStatus(student({ account_approved: false })), 'Awaiting approval');
    assert.equal(exportStatus(student({ account_active: false, blocked_permanent: true })), 'Blocked permanently');
    assert.equal(exportStatus(student({ account_active: false, blocked_until: '2026-12-01T00:00:00Z' })), 'Blocked until 2026-12-01');
    assert.equal(exportStatus(student({ account_active: false })), 'Disabled');
    assert.equal(exportStatus(student()), 'Active');
    assert.equal(studentExportRows([student({ email_verified: false })])[0].email_verified, 'No');
});

test('a name that looks like a formula is made safe, quotes are doubled, and an empty list is just the header', () => {
    const csv = toCsv(STUDENT_EXPORT_COLUMNS, studentExportRows([student({ username: '=cmd', department: 'Arts, "Media"' })]));
    assert.match(csv, /"'=cmd"/);
    assert.match(csv, /"Arts, ""Media"""/);
    assert.equal(toCsv(STUDENT_EXPORT_COLUMNS, []), STUDENT_EXPORT_COLUMNS.map(c => `"${c}"`).join(','));
});

test('the file is capped, named by day, and the audit line says how many and which filters', () => {
    assert.equal(studentExportRows(Array.from({ length: MAX_EXPORT_ROWS + 5 }, () => student())).length, MAX_EXPORT_ROWS);
    assert.equal(studentExportName(new Date('2026-11-26T12:00:00Z')), 'students-2026-11-26.csv');
    assert.equal(studentExportDetail(1, {}), '1 student downloaded as CSV.');
    assert.equal(studentExportDetail(12, { query: 'ict', scope: 'blocked', universityId: 1, departmentId: 4 }), '12 students downloaded as CSV (search "ict", group blocked, university 1, department 4).');
});

test('the page: the button keeps the filters, the download needs the same permission, is private and audited', () => {
    const page = read('pages/team/admin/users.jsx');
    assert.match(page, /link\(\{ export: 'csv', page: 1, pageSize: 25 \}\)/);
    assert.match(page, /adminMay\(req, store, 'admin\.students\.manage'\)/);
    const handler = page.slice(page.indexOf("req.query.export === 'csv'"));
    assert.ok(handler.indexOf('getAdminUsers({ query, scope, campusScope, universityId, departmentId })') > -1, 'every matching student, not one page');
    assert.match(handler, /eventType: 'students_exported'/);
    assert.match(handler, /Cache-Control', 'no-store'/);
    assert.match(handler, /Content-Disposition', `attachment; filename=/);
    assert.ok(page.indexOf("req.query.export === 'csv'") < page.indexOf("if (req.method === 'POST')"), 'the export answers before any change is read');
    assert.match(read('lib/admin-audit.js'), /students_exported: \['Students downloaded as CSV', 'Students'\]/);
});
