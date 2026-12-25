// N-07 / N-08 / N-09: the admin's three access switches on Student settings, the stored department change requests, and the places
// that obey them. No database: a recording pool answers; pages are checked by their source and by the pieces they use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSettingsStore } from '../lib/settings-store.js';
import { createDepartmentChangeStore } from '../lib/department-change-store.js';
import { changeOf, placeLabel, currentLabel, requestedLabel, mergeDepartmentChange, studentNotice } from '../lib/department-change.js';
import { renderPolicyCards, renderDepartmentRequests, DONE_MESSAGES } from '../lib/admin-student-policies.js';
import { policiesFromSettings } from '../lib/access-policy.js';
import { accountAreaClosed } from '../lib/student-signin.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.parse('2026-11-24T06:00:00.000Z');

function settingsSetup(rows = []) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return /SELECT setting_key/.test(sql) ? { rows } : { rows: [], rowCount: 1 }; } };
    return { store: createSettingsStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, recordSecurityEvent: async () => {}, createNotification: async () => {} }), queries };
}

test('the five new settings are read with their defaults and cleaned values', async () => {
    assert.deepEqual(
        (({ signupPolicy, signupUntil, accountPolicy, accountUntil, departmentPolicy }) => ({ signupPolicy, signupUntil, accountPolicy, accountUntil, departmentPolicy }))(await settingsSetup().store.getSystemSettings()),
        { signupPolicy: 'allowed', signupUntil: null, accountPolicy: 'allowed', accountUntil: null, departmentPolicy: 'allowed' }
    );
    const rows = [
        { setting_key: 'student_signup_policy', setting_value: 'temporary' }, { setting_key: 'student_signup_until', setting_value: '2026-12-01T00:00:00.000Z' },
        { setting_key: 'student_account_policy', setting_value: 'approve' }, // not an option of the account switch: Allowed
        { setting_key: 'student_department_policy', setting_value: 'approve' }
    ];
    const settings = await settingsSetup(rows).store.getSystemSettings();
    assert.equal(settings.signupPolicy, 'temporary');
    assert.equal(settings.signupUntil, '2026-12-01T00:00:00.000Z');
    assert.equal(settings.accountPolicy, 'allowed');
    assert.equal(settings.departmentPolicy, 'approve');
});

test('saving a switch writes its mode, and its end time only for a temporary mode', async () => {
    const made = settingsSetup();
    await made.store.saveStudentPolicy('signup', { mode: 'temporary', until: '2026-12-01T00:00:00.000Z' }, 'admin');
    await made.store.saveStudentPolicy('account', { mode: 'block', until: '2026-12-01T00:00:00.000Z' }, 'admin');
    await made.store.saveStudentPolicy('department', { mode: 'approve' }, 'admin');
    const written = made.queries.filter(item => /INSERT INTO portal_system_settings/.test(item.sql)).map(item => item.params.slice(0, 2));
    assert.deepEqual(written, [
        ['student_signup_policy', 'temporary'], ['student_signup_until', '2026-12-01T00:00:00.000Z'],
        ['student_account_policy', 'block'], ['student_account_until', ''],
        ['student_department_policy', 'approve']
    ]);
    await assert.rejects(() => made.store.saveStudentPolicy('nothing', { mode: 'block' }, 'admin'), TypeError);
});

test('the account area is closed by Block and by a Temporary window that has ended, not by anything else', () => {
    assert.equal(accountAreaClosed({ accountPolicy: 'block' }, NOW), true);
    assert.equal(accountAreaClosed({ accountPolicy: 'temporary', accountUntil: new Date(NOW - 1000).toISOString() }, NOW), true);
    assert.equal(accountAreaClosed({ accountPolicy: 'temporary', accountUntil: new Date(NOW + 60000).toISOString() }, NOW), false);
    assert.equal(accountAreaClosed({ accountPolicy: 'allowed' }, NOW), false);
    assert.equal(accountAreaClosed({}, NOW), false);
    assert.equal(accountAreaClosed(undefined, NOW), false);
});

test('a department request keeps only the organisation part and says where from and to', () => {
    const profile = { universityId: 1, universityName: 'UoVT', facultyName: 'IT', departmentName: 'Software', departmentId: 7, degreeCourseId: 3, degreeCustom: null, currentSemester: 2, telephone: '0771', gender: 'female' };
    const change = changeOf(profile);
    assert.deepEqual(Object.keys(change).sort(), ['currentSemester', 'degreeCourseId', 'degreeCustom', 'department', 'departmentId', 'departmentName', 'faculty', 'facultyName', 'universityId', 'universityName'].sort());
    assert.equal(change.telephone, undefined);
    assert.equal(requestedLabel(change), 'UoVT › IT › Software');
    assert.equal(placeLabel({ university: 'UoVT', faculty: 'IT', department: 'Software' }, 'UoVT'), 'IT › Software');
    assert.equal(currentLabel({ university_name: 'UoVT', faculty: 'Education', department: 'Language Studies' }), 'UoVT › Education › Language Studies');
});

test('an approved request is put on the stored personal details; the name, campus date and recovery e-mail stay as they are', () => {
    const row = { university_index_no: 'BST/20/1', gender: 'female', date_of_birth: '2001-02-03', telephone: null, university_email: 'a@uovt.ac.lk', terms_accepted_at: '2026-01-01', terms_version: 'v2', username: 'sam' };
    const merged = mergeDepartmentChange(row, { universityId: 1, universityName: 'UoVT', facultyName: 'IT', departmentName: 'Software', departmentId: 7, degreeCourseId: 3, currentSemester: 2 });
    assert.equal(merged.universityIndexNo, 'BST/20/1');
    assert.equal(merged.dateOfBirth, '2001-02-03');
    assert.equal(merged.departmentId, 7);
    assert.equal(merged.telephone, '');
    for (const key of ['displayName', 'campusRegisteredOn', 'recoveryEmail']) assert.equal(Object.hasOwn(merged, key), false, key);
});

test('what the student reads about a request', () => {
    assert.equal(studentNotice(null), null);
    assert.match(studentNotice({ status: 'pending', to_label: 'IT › Software' }).text, /waiting.*Nothing changes until then/);
    assert.equal(studentNotice({ status: 'approved', to_label: 'IT › Software' }).kind, 'approved');
    assert.match(studentNotice({ status: 'declined', to_label: 'IT › Software' }).text, /did not approve/);
});

function changeSetup(answers = [], { saved = true, throwOnSave = false } = {}) {
    const queries = [], notices = [], saves = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return answers.shift() || { rowCount: 0, rows: [] }; } };
    const store = createDepartmentChangeStore({
        getPool: () => pool, ensurePlatformSchema: async () => {},
        getStudentProfile: async () => ({ university_index_no: 'X', gender: 'male', date_of_birth: '2000-01-01', university_email: 'a@b.lk', terms_accepted_at: 't', terms_version: 'v' }),
        updateStudentProfile: async (username, profile) => { if (throwOnSave) throw new Error('x'); saves.push({ username, profile }); return saved; },
        createNotification: async notice => { notices.push(notice); return true; }
    });
    return { store, queries, notices, saves };
}

test('a request replaces the open one of the same student and the admin bell is told', async () => {
    const made = changeSetup([{ rowCount: 1, rows: [{ id: 5 }] }]);
    assert.equal(await made.store.requestDepartmentChange('sam', { departmentId: 7 }, { fromLabel: 'A', toLabel: 'B' }), true);
    assert.match(made.queries[0].sql, /ON CONFLICT \(username\) WHERE status = 'pending'\s+DO UPDATE/);
    assert.deepEqual(made.queries[0].params, ['sam', '{"departmentId":7}', 'A', 'B']);
    assert.equal(made.notices[0].audience, 'admin');
    assert.equal(made.notices[0].dedupeKey, 'department-change:sam');
    assert.equal(await changeSetup().store.requestDepartmentChange('ghost', {}, {}), false, 'no such student: nothing stored');
});

test('approving saves the change first and then closes the request; declining saves nothing', async () => {
    const made = changeSetup([{ rows: [{ id: 5, username: 'sam', change: { departmentId: 7, universityId: 1 } }] }, { rowCount: 1, rows: [{ id: 5 }] }]);
    assert.deepEqual(await made.store.decideDepartmentChange(5, 'approved', 'admin'), { ok: true });
    assert.equal(made.saves[0].username, 'sam');
    assert.equal(made.saves[0].profile.departmentId, 7);
    assert.match(made.queries[1].sql, /SET status = \$2, decided_at = NOW\(\), decided_by = \$3, seen_at = NULL\s+WHERE id = \$1 AND status = 'pending'/);
    assert.equal(made.queries[1].params[1], 'approved');
    const declined = changeSetup([{ rows: [{ id: 5, username: 'sam', change: {} }] }, { rowCount: 1, rows: [{ id: 5 }] }]);
    assert.deepEqual(await declined.store.decideDepartmentChange(5, 'declined', 'admin'), { ok: true });
    assert.equal(declined.saves.length, 0);
});

test('a request that cannot be saved stays open; a closed or unknown one and a wrong decision are refused', async () => {
    const failing = changeSetup([{ rows: [{ id: 5, username: 'sam', change: {} }] }], { throwOnSave: true });
    const quiet = console.error; console.error = () => {};
    try { assert.deepEqual(await failing.store.decideDepartmentChange(5, 'approved'), { ok: false, reason: 'save' }); } finally { console.error = quiet; }
    assert.equal(failing.queries.length, 1, 'the request row was not touched');
    assert.deepEqual(await changeSetup([{ rows: [] }]).store.decideDepartmentChange(9, 'approved'), { ok: false, reason: 'gone' });
    assert.deepEqual(await changeSetup().store.decideDepartmentChange(5, 'maybe'), { ok: false, reason: 'decision' });
    assert.deepEqual(await changeSetup([{ rows: [{ id: 5, username: 'sam', change: {} }] }], { saved: false }).store.decideDepartmentChange(5, 'approved'), { ok: false, reason: 'save' });
});

test('the student sees a request while it is open and once after it was decided', async () => {
    const made = changeSetup([{ rows: [{ id: 5, status: 'approved', to_label: 'X' }] }]);
    assert.equal((await made.store.getDepartmentChangeFor('sam')).status, 'approved');
    assert.match(made.queries[0].sql, /status = 'pending' OR seen_at IS NULL/);
    await made.store.markDepartmentChangeSeen('sam');
    assert.match(made.queries[1].sql, /SET seen_at = NOW\(\) WHERE username = \$1 AND status <> 'pending' AND seen_at IS NULL/);
});

test('the Student settings page shows three switches with their own options and the open requests, escaped', () => {
    const html = renderPolicyCards(policiesFromSettings({ signupPolicy: 'block', accountPolicy: 'temporary', accountUntil: new Date(NOW + 2 * 3600000).toISOString(), departmentPolicy: 'approve' }, NOW), NOW);
    assert.equal((html.match(/<section class="am-card am-policy"/g) || []).length, 3);
    assert.equal((html.match(/name="amount"/g) || []).length, 2, 'a duration box only where Temporary allowed exists');
    assert.match(html, /<option value="temporary">Temporary allowed|<option value="temporary" selected>Temporary allowed/);
    assert.match(html, /<input type="hidden" name="kind" value="department">/);
    assert.match(html, /Sign-up is closed/);
    assert.match(html, /The account area is open for about 2 hours more/);
    const requests = renderDepartmentRequests([{ id: 4, username: 'sam', display_name: '<b>Sam</b>', from_label: 'A', to_label: 'B & C', created_at: '2026-11-24T00:00:00Z' }]);
    assert.doesNotMatch(requests, /<b>Sam<\/b>/);
    assert.match(requests, /name="decision" value="approved"/);
    assert.match(requests, /name="decision" value="declined"/);
    assert.match(renderDepartmentRequests([]), /No requests are waiting/);
    assert.ok(Object.keys(DONE_MESSAGES).includes('policy-saved'));
});

test('the pages obey the switches: sign-up, sign-in, the account area (pages and API) and the profile form', () => {
    const account = read('pages/account.jsx');
    assert.match(account, /const signupPolicy = policiesFromSettings\(await store\.getSystemSettings\(\)\)\.signup;/);
    assert.match(account, /requireApproval: settings\.mailFallback === true \|\| signupPolicy\.effective === 'approve'/);
    assert.match(account, /req\.query\?\.next !== '\/team\/representative' && accountAreaClosed\(await store\.getSystemSettings\(\)\)/);
    assert.match(account, /organisationChanged\(profile, result\.profile\)/);
    assert.match(account, /store\.requestDepartmentChange\(username, heldChange/);
    const signin = read('lib/student-signin.js');
    assert.match(signin, /if \(accountAreaClosed\(settings\)\) return null;/);
    assert.match(read('api/student.js'), /getSessionUsername/);
    const page = read('pages/team/admin/student-settings.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.students\.manage'\)/);
    assert.match(page, /store\.saveStudentPolicy\(kind, read, actor\)/);
    assert.match(page, /store\.decideDepartmentChange\(id, decision, actor\)/);
    assert.match(page, /eventType: 'student_access_switch'/);
});

test('schema v33 added the request table (now v34) in the code and in supabase/schema.sql, with row level security and one open request per student', () => {
    const code = read('lib/platform-schema.js');
    const sql = read('supabase/schema.sql');
    assert.match(code, /PLATFORM_SCHEMA_VERSION = 'platform-schema-v42'/);
    for (const table of ['portal_support_chat_blocks', 'portal_lecturers', 'portal_lecturer_assignments', 'portal_lecturer_link_sets', 'portal_lecturer_link_set_revisions', 'portal_lecturer_link_set_items', 'portal_translators', 'portal_translator_languages', 'portal_translation_batches', 'portal_translation_work', 'portal_translation_revisions']) assert.ok(code.includes("'" + table + "'"), 'protected table ' + table);
    assert.match(code, /CREATE TABLE IF NOT EXISTS public\.portal_department_change_requests/);
    assert.match(sql, /VALUES \('platform-schema-v40'\)/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.portal_department_change_requests/);
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS portal_department_change_one_pending[^;]*WHERE status = 'pending'/);
    assert.match(sql, /ALTER TABLE public\.portal_department_change_requests ENABLE ROW LEVEL SECURITY/);
    assert.ok(sql.indexOf('portal_department_change_requests') < sql.indexOf("VALUES ('platform-schema-v40')"), 'created before the migration is recorded');
});
