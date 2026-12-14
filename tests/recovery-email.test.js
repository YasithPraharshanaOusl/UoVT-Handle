// The personal recovery e-mail: sign-up asks for the university e-mail and a different personal recovery e-mail, a password reset link
// goes to the recovery e-mail when it is set, and the student can add, change or remove it in settings (with the current password).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateStudentProfile } from '../lib/student-profile.js';
import { changeRecoveryEmail, renderRecoveryEmailForm, normalizeRecoveryEmail, checkRecoveryEmail } from '../lib/recovery-email.js';
import { createStudentAccountStore } from '../lib/student-account-store.js';

// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const options = {
    universities: [{ id: 1, name: 'ULLMS' }],
    faculties: [{ id: 10, university_id: 1, name: 'Technology' }],
    departments: [{ id: 100, faculty_id: 10, name: 'BST' }],
    degreeCourses: [{ id: 5, name: 'Bio Systems', department_id: 100 }]
};
const good = {
    universityIndexNo: 'bst/21/001', universityId: '1', facultyId: '10', departmentId: '100', degreeCourseId: '5', currentSemester: '3',
    gender: 'female', dateOfBirth: '2002-05-17', universityEmail: 'kasun@university.example', termsAccepted: 'yes'
};

test('the recovery e-mail is cleaned like an address, empty stays empty, rubbish is refused', () => {
    assert.equal(normalizeRecoveryEmail('  Kasun.P@Gmail.COM '), 'kasun.p@gmail.com');
    assert.equal(normalizeRecoveryEmail(''), '');
    assert.equal(normalizeRecoveryEmail('   '), '');
    assert.equal(normalizeRecoveryEmail(undefined), '');
    assert.equal(normalizeRecoveryEmail('not an address'), null);
    assert.equal(normalizeRecoveryEmail(42), null);
    assert.equal(normalizeRecoveryEmail('a@b.co'.padEnd(300, 'x') + '@y.lk'), null);
});

test('a recovery e-mail must be a real address that differs from the university e-mail', () => {
    assert.equal(checkRecoveryEmail('me@gmail.com', 'kasun@university.example', true), '');
    assert.match(checkRecoveryEmail('kasun@university.example', 'kasun@university.example', true), /different, personal e-mail/);
    assert.match(checkRecoveryEmail(null, 'kasun@university.example', true), /valid personal recovery e-mail address\.$/);
    assert.match(checkRecoveryEmail(null, 'kasun@university.example', false), /or leave it blank/);
    assert.match(checkRecoveryEmail('', 'kasun@university.example', true), /Enter your personal recovery e-mail/);
    assert.equal(checkRecoveryEmail('', 'kasun@university.example', false), '');
});

test('sign-up needs the recovery e-mail; it is stored lower-case next to the university e-mail', () => {
    const strict = { requireRecovery: true };
    assert.match(validateStudentProfile(good, options, strict).error, /Enter your personal recovery e-mail/);
    assert.match(validateStudentProfile({ ...good, recoveryEmail: 'KASUN@university.example' }, options, strict).error, /different, personal e-mail/);
    assert.match(validateStudentProfile({ ...good, recoveryEmail: 'nope' }, options, strict).error, /valid personal recovery e-mail/);
    const ok = validateStudentProfile({ ...good, recoveryEmail: ' Kasun.Home@Gmail.com ' }, options, strict);
    assert.equal(ok.error, undefined);
    assert.equal(ok.profile.recoveryEmail, 'kasun.home@gmail.com');
    assert.equal(ok.profile.universityEmail, 'kasun@university.example');
});

test('the university e-mail error no longer talks about password recovery', () => {
    const error = validateStudentProfile({ ...good, universityEmail: '' }, options).error;
    assert.match(error, /university e-mail address/);
    assert.doesNotMatch(error, /password recovery/);
});

test('saving a profile without a recovery field never wipes the saved one; a blank field removes it', () => {
    const untouched = validateStudentProfile(good, options);
    assert.equal(untouched.error, undefined);
    assert.equal('recoveryEmail' in untouched.profile, false, 'no key: the store keeps the column as it is');
    const removed = validateStudentProfile({ ...good, recoveryEmail: '' }, options);
    assert.equal(removed.profile.recoveryEmail, null);
});

function fakeStore(updated = true) {
    const calls = [];
    return { calls, store: { async updateRecoveryEmail(username, email) { calls.push([username, email]); return updated; } } };
}

test('settings: the current password is checked first, nothing is saved without it', async () => {
    const { store, calls } = fakeStore();
    const out = await changeRecoveryEmail({ store, username: 'kasun', universityEmail: 'kasun@university.example', body: { recoveryEmail: 'me@gmail.com' }, passwordOk: false });
    assert.deepEqual(out, { error: 'The current password is not correct.' });
    assert.equal(calls.length, 0);
});

test('settings: a good address is saved cleaned, the university e-mail is refused, a blank removes it', async () => {
    const { store, calls } = fakeStore();
    const base = { store, username: 'kasun', universityEmail: 'Kasun@University.EXAMPLE', passwordOk: true };
    assert.deepEqual(await changeRecoveryEmail({ ...base, body: { recoveryEmail: ' Me@Gmail.com ' } }), { saved: true });
    assert.match((await changeRecoveryEmail({ ...base, body: { recoveryEmail: 'kasun@university.example' } })).error, /different, personal e-mail/);
    assert.match((await changeRecoveryEmail({ ...base, body: { recoveryEmail: 'bad' } })).error, /or leave it blank/);
    assert.deepEqual(await changeRecoveryEmail({ ...base, body: { recoveryEmail: '' } }), { saved: true });
    assert.deepEqual(calls, [['kasun', 'me@gmail.com'], ['kasun', '']]);
    const gone = fakeStore(false);
    assert.match((await changeRecoveryEmail({ ...base, store: gone.store, body: { recoveryEmail: 'me@gmail.com' } })).error, /could not be found/);
});

test('the settings form escapes what is shown, posts to the security tab and explains the reset rule', () => {
    const none = renderRecoveryEmailForm({ escapeHtml });
    assert.match(none, /action="\/account\/settings\?tab=security"/);
    assert.match(none, /name="section" value="recovery"/);
    assert.match(none, /name="currentPassword"[^>]*required/);
    assert.match(none, /You have not added a recovery e-mail yet/);
    const withValue = renderRecoveryEmailForm({ current: 'me@gmail.com', typed: '"><script>x</script>', error: 'Bad <one>', escapeHtml });
    assert.ok(!withValue.includes('<script>') && !withValue.includes('<one>'));
    assert.match(withValue, /role="alert"/);
    assert.match(withValue, /reset link is sent to this personal e-mail address/);
    assert.match(renderRecoveryEmailForm({ current: 'me@gmail.com', saved: true, escapeHtml }), /role="status">Your recovery e-mail was saved\./);
});

test('the store: reset lookup and profile carry recovery_email; the update changes only that column', async () => {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return { rows: [{ username: 'a' }], rowCount: 1 }; } };
    const store = createStudentAccountStore({ getPool: () => pool, ensurePlatformSchema: async () => {} });
    await store.findUserByUniversityEmail('x@y.lk');
    await store.getStudentProfile('a');
    assert.match(queries[0].sql, /SELECT username, university_email, recovery_email/);
    assert.match(queries[1].sql, /student\.recovery_email/);
    assert.equal(await store.updateRecoveryEmail('a', 'me@gmail.com'), true);
    assert.equal(await store.updateRecoveryEmail('a', ''), true);
    const [set, clear] = queries.slice(-2);
    assert.match(set.sql, /^UPDATE portal_users SET recovery_email = \$2 WHERE username = \$1/);
    assert.deepEqual(set.params, ['a', 'me@gmail.com']);
    assert.deepEqual(clear.params, ['a', null]);
    const source = read('lib/student-account-store.js');
    assert.match(source, /campus_registered_on, recovery_email\n/);
    assert.match(source, /\$22, \$23\)/);
    assert.match(source, /recovery_email = CASE WHEN \$22::boolean THEN \$23 ELSE recovery_email END/);
});

test('schema v32 adds the nullable column in the code and in supabase/schema.sql', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        assert.match(read(file), /ALTER TABLE public\.portal_users ADD COLUMN IF NOT EXISTS recovery_email TEXT;/, file);
    }
    assert.doesNotMatch(read('lib/platform-schema.js'), /recovery_email TEXT NOT NULL/);
});

test('the pages: sign-up asks for both e-mails, forgot-password sends to the recovery e-mail when set', () => {
    const signup = read('component/signup.comp.jsx');
    assert.match(signup, /<label for="universityEmail">University e-mail address<\/label>/);
    assert.match(signup, /<label for="recoveryEmail">Recovery e-mail \(personal\)<\/label>/);
    assert.match(signup, /name="recoveryEmail"[^>]*required/);
    assert.match(signup, /class="recovery-notice"[^>]*>.*personal e-mail that you check often/);
    assert.ok(signup.indexOf('id="universityEmail"') < signup.indexOf('id="recoveryEmail"'));
    const account = read('pages/account.jsx');
    assert.match(account, /validateStudentProfile\(req\.body, organizationOptions, \{ requireRecovery: true \}\)/);
    assert.match(account, /sendPasswordReset\(user\.recovery_email \|\| universityEmail, token, \{ recovery: Boolean\(user\.recovery_email\) \}\)/);
    assert.match(account, /req\.body\?\.section === 'recovery'/);
    assert.match(account, /rateLimit\(req, res, 'recovery-change', 10, 3600\)/);
    assert.match(account, /\['profile', 'password', 'devices', 'recovery'\]/);
    assert.match(read('component/forgot.comp.jsx'), /recovery e-mail saved on the account/);
});

test('the server-filled sign-up sentences speak of the university e-mail and no longer promise password recovery to it', async () => {
    const { EMAIL_NOTICES, fillEmailHelp } = await import('../lib/signup-email-notice.js');
    for (const mode of Object.keys(EMAIL_NOTICES)) {
        assert.match(EMAIL_NOTICES[mode], /university e-mail address/, mode);
        assert.doesNotMatch(EMAIL_NOTICES[mode], /forget your password/i, mode);
    }
    const markup = read('component/signup.comp.jsx');
    assert.match(fillEmailHelp(markup, 'plain'), /data-email-help>Please enter your correct university e-mail address\./);
    assert.match(markup, /university e-mail address\.<\/small>/);
});

test('the reset mail says when it went to the recovery address; the privacy notice describes the new field', () => {
    const mail = read('lib/mail-service.js');
    assert.match(mail, /sendPasswordReset\(email, token, \{ recovery = false \} = \{\}\)/);
    assert.match(mail, /\$\{escapeHtml\(why\)\}/);
    const legal = read('lib/legal-text.js');
    assert.match(legal, /personal recovery email address/);
    assert.match(legal, /A password reset link goes to your personal recovery email address/);
});
