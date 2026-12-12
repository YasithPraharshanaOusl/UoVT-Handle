import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PERIOD_COMMON, PERIOD_PRE, PERIOD_ORDER, readPeriod, readSemesterInput, readStudentPeriod, periodLabel, periodShort, periodOptions } from '../lib/library-period.js';
import { studentSemesterOptions, campusRegistrationField } from '../lib/student-form-fields.js';
import { createResourceStore } from '../lib/resource-store.js';
import { AUDIT_EVENTS, AUDIT_TYPES, auditEntryFor, auditLabel, recordAdminAudit, readAuditFilters } from '../lib/admin-audit.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

// ---------- COM (0) and Pre-acd (9) ----------
test('readPeriod: stored codes preserve Common, Pre-academic, and semesters 1-24', () => {
    assert.equal(readPeriod('3'), 3);
    assert.equal(readPeriod(' 8 '), 8);
    assert.equal(readPeriod(5), 5);
    assert.equal(readPeriod('0'), PERIOD_COMMON);
    assert.equal(readPeriod('COM'), PERIOD_COMMON);
    assert.equal(readPeriod('common'), PERIOD_COMMON);
    assert.equal(readPeriod('Pre-acd'), PERIOD_PRE);
    assert.equal(readPeriod('pre-academic'), PERIOD_PRE);
    assert.equal(readPeriod('9'), PERIOD_PRE);
    assert.equal(readPeriod('10'), 10);
    assert.equal(readPeriod('Semester 9'), 10);
    assert.equal(readPeriod('Semester 16'), 17);
    assert.equal(readPeriod('Semester 25'), null);
    for (const bad of ['26', '-1', '3.5', 'abc', '', true, null, undefined, [3], {}, 3.5, NaN]) assert.equal(readPeriod(bad), null, String(bad));
});

test('CSV semester cells distinguish semantic semester numbers from stored period codes', () => {
    assert.equal(readSemesterInput('8'), 8);
    assert.equal(readSemesterInput('9'), PERIOD_PRE, 'plain 9 keeps its legacy Pre-academic meaning');
    assert.equal(readSemesterInput('Semester 9'), 10);
    assert.equal(readSemesterInput('10'), 11);
    assert.equal(readSemesterInput('Semester 16'), 17);
    assert.equal(readSemesterInput('25'), null);
});

test('a student can be Pre-academic but never COM; COM and Pre-acd can be switched off', () => {
    assert.equal(readStudentPeriod('9'), 9);
    assert.equal(readStudentPeriod('4'), 4);
    assert.equal(readStudentPeriod('17'), 17);
    assert.equal(readStudentPeriod('0'), null);
    assert.equal(readStudentPeriod('com'), null);
    assert.equal(readPeriod('pre', { pre: false }), null);
    assert.equal(readPeriod('com', { common: false }), null);
});

test('labels, tab order and option lists', () => {
    assert.equal(periodLabel(0), 'Common (all semesters)');
    assert.equal(periodLabel('9'), 'Pre-academic');
    assert.equal(periodLabel(4), 'Semester 4');
    assert.equal(periodLabel('x'), '');
    assert.deepEqual([0, 9, 4, 10, 17].map(periodShort), ['COM', 'Pre-acd', 'Sem 4', 'Sem 9', 'Sem 16']);
    assert.deepEqual(PERIOD_ORDER, [0, 9, 1, 2, 3, 4, 5, 6, 7, 8, ...Array.from({ length: 16 }, (_, i) => i + 10)]);
    const admin = periodOptions('3');
    assert.match(admin, /<option value="0">Common/);
    assert.match(admin, /<option value="9">Pre-academic/);
    assert.match(admin, /<option value="3" selected>Semester 3/);
    const student = periodOptions('', { common: false });
    assert.doesNotMatch(student, /value="0"/);
    assert.match(student, /value="9"/);
    assert.equal((periodOptions('', { common: false, pre: false, last: 6 }).match(/<option/g) || []).length, 6);
});

test('student forms offer Pre-academic first (kept when the degree changes the list) and never COM; the date field is optional', () => {
    const options = studentSemesterOptions('9');
    assert.match(options, /^<option value="9" data-keep="1" selected>Pre-academic/);
    assert.doesNotMatch(options, /value="0"/);
    assert.equal((options.match(/<option/g) || []).length, 25);
    const field = campusRegistrationField('2026-10-01', text => text);
    assert.match(field, /name="campusRegisteredOn"/);
    assert.match(field, /value="2026-10-01"/);
    assert.doesNotMatch(field, /required/);
    for (const file of ['pages/account.jsx', 'component/signup.comp.jsx']) assert.match(read(file), /campusRegisteredOn/, file);
    assert.match(read('component/signup.comp.jsx'), /<option value="9" data-keep="1">Pre-academic/);
    assert.match(read('pages/js/organization-selector.js'), /option\.dataset\.keep/);
});

test('the learn page tabs are dynamic and scripts accept the encoded period codes', () => {
    const account = read('pages/account.jsx');
    assert.match(account, /Array\.from\(\{ length: lastSemester \}/);
    assert.match(account, /maxStudentSemesterCount\(studentProfile\)/);
    assert.match(account, /readPeriod\(String\(req\.query\.semNumber/);
    assert.match(read('pages/js/library.js'), /isSemesterCode\(semester\)/);
    assert.match(read('pages/js/portal-menu.js'), /2\[0-5\]/);
});

test('schema: both files widen the semester checks, keep who added a resource and the campus registration date', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        const text = read(file);
        assert.match(text, /portal_resources_semester_range CHECK \(semester BETWEEN 0 AND 25\)/, file);
        assert.match(text, /current_semester BETWEEN 1 AND 25\) NOT VALID/, file);
        assert.match(text, /ADD COLUMN IF NOT EXISTS added_by TEXT, ADD COLUMN IF NOT EXISTS added_role TEXT/, file);
        assert.match(text, /ADD COLUMN IF NOT EXISTS campus_registered_on DATE/, file);
    }
});

// ---------- who added a resource ----------
test('saving a resource keeps who added it (name and role), and the library payload carries it with the votes', async () => {
    const inserts = [];
    const client = {
        async query(sql, params) {
            if (/INSERT INTO portal_resources/.test(sql)) { inserts.push(params); return { rows: [{ id: 5 }], rowCount: 1 }; }
            return { rows: [], rowCount: 0 };
        },
        release() {}
    };
    const library = [];
    const pool = {
        async query(sql) { library.push(sql); return { rows: [{ id: 5, category: 'notes', semester: 0, subject_title: 'Welcome', link_type: 'yt', link_label: 'Intro', link_url: 'https://x.y/a', created_at: '2026-11-01T00:00:00Z', added_by: 'admin', added_role: 'admin', up: '3', down: '1', opens: '9' }], rowCount: 1 }; },
        async connect() { return client; }
    };
    const store = createResourceStore({ getPool: () => pool, memo: async (key, seconds, load) => load(), memoSeconds: 1, ensureLegacyImport: async () => {},
        getResourceCategories: async () => [{ slug: 'notes' }], validateVisibility: visibility => (visibility.all ? [] : visibility.departmentIds) });
    await store.saveResource('notes', '0', { title: 'Welcome', link: { type: 'yt', label: 'Intro', url: 'https://x.y/a' } }, { all: true, departmentIds: [] }, { by: 'admin', role: 'admin' });
    assert.equal(inserts[0][1], 0, 'COM is saved as semester 0');
    assert.deepEqual(inserts[0].slice(-3), ['admin', 'admin', null], 'who added it, then the (empty) batch');
    await store.saveResource('notes', '3', { title: 'Old', link: { type: 'yt', label: 'x', url: 'https://x.y/b' } }, { all: true, departmentIds: [] });
    assert.deepEqual(inserts[1].slice(-3), [null, null, null], 'older callers still work: nobody is recorded');
    const database = await store.getPortalDatabase(1, null);
    const link = database.notes['0'][0].links[0];
    assert.deepEqual([link.addedBy, link.addedRole, link.up, link.down, link.opens], ['admin', 'admin', 3, 1, 9]);
    assert.equal(link.addedAt, '2026-11-01T00:00:00.000Z');
    const bulk = await store.bulkSaveResources([{ category: 'notes', semester: 'Pre-acd', title: 'T', link: { type: 'yt', label: 'L', url: 'https://x.y/c' } }], { all: true, departmentIds: [] }, { by: 'admin', role: 'import' });
    assert.equal(bulk.imported, 1, 'the word Pre-acd is a valid semester in a bulk row');
});

test('every place that saves a resource says who did it', () => {
    const submit = read('pages/team/admin/submit.jsx');
    assert.match(submit, /role: 'admin'/);
    assert.match(submit, /role: 'import'/);
    assert.match(read('lib/representative-store.js'), /role: 'representative'/);
});

// ---------- the Audit log ----------
test('audit: only successful actions are written, with a plain label, the item and a stronger severity for deletes', () => {
    const ok = { messageType: 'success', message: 'Link deleted.' };
    assert.deepEqual(auditEntryFor('settings', { action: 'delete-resource', resourceId: '42' }, ok), { eventType: 'resource_deleted', severity: 'warning', subject: '42', detail: 'Link deleted.' });
    assert.equal(auditEntryFor('settings', { action: 'delete-resource', resourceId: '42' }, { messageType: 'error', message: 'No.' }), null);
    assert.equal(auditEntryFor('settings', { action: 'something-else' }, ok), null);
    assert.equal(auditEntryFor('announcements', { action: 'delete', id: '7' }, ok).eventType, 'announcement_deleted');
    assert.equal(auditEntryFor('announcements', { action: 'create' }, ok).severity, 'info');
    assert.equal(auditEntryFor('trash', { action: 'empty' }, ok).eventType, 'trash_emptied');
    assert.equal(auditEntryFor('trash', { action: 'restore', id: '3' }, ok).subject, '3');
    assert.equal(auditEntryFor('settings', { action: 'check-links' }, ok).subject, null);
    assert.equal(auditEntryFor('settings', { action: 'update-resource-details', resourceId: 'x'.repeat(200) }, ok).subject.length, 80);
});

test('audit: a failing log never breaks the admin action, and every written type has a label', async () => {
    const written = [];
    await recordAdminAudit({ recordSecurityEvent: async event => { written.push(event); } }, 'settings', { action: 'toggle-resource', resourceId: '1' }, { messageType: 'success', message: 'Hidden.' }, 'nimal');
    assert.deepEqual([written[0].eventType, written[0].actor], ['resource_toggled', 'nimal']);
    const original = console.error; console.error = () => {};
    try {
        await recordAdminAudit({ recordSecurityEvent: async () => { throw new Error('db down'); } }, 'trash', { action: 'empty' }, { messageType: 'success', message: 'Emptied.' }, 'a');
        await recordAdminAudit({}, 'trash', { action: 'empty' }, { messageType: 'success', message: 'Emptied.' }, 'a');
    } finally { console.error = original; }
    assert.ok(AUDIT_TYPES.length > 20);
    for (const type of AUDIT_TYPES) assert.ok(AUDIT_EVENTS[type][0] && AUDIT_EVENTS[type][1], type);
    assert.equal(auditLabel('unknown_thing'), 'unknown thing');
});

test('audit page: filters are read safely (type from the list, dates as days, "to" is the whole last day)', () => {
    const filters = readAuditFilters({ who: '  nimal  ', type: 'resource_deleted', severity: 'warning', from: '2026-11-01', to: '2026-11-10' });
    assert.equal(filters.store.actor, 'nimal');
    assert.deepEqual(filters.store.eventTypes, ['resource_deleted']);
    assert.equal(filters.store.from, '2026-11-01T00:00:00Z');
    assert.equal(filters.store.to, '2026-11-11T00:00:00.000Z');
    const loose = readAuditFilters({ type: 'drop table', severity: 'x', from: 'yesterday', to: '2026-13-45', who: 5 });
    assert.deepEqual([loose.type, loose.severity, loose.from, loose.who], ['', '', '', '']);
    assert.deepEqual(loose.store.eventTypes, AUDIT_TYPES, 'no type chosen: every admin-visible type');
    assert.match(read('lib/admin-ui.js'), /id: 'audit'.*\/team\/admin\/audit/);
    assert.match(read('server.js'), /audit: 'team\/admin\/audit'/);
});
