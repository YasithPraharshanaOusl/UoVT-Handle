// N-07 / N-08 / N-09: the admin access switches (sign-up, account page, changing the department). Pure rules, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    POLICY_KINDS, cleanMode, cleanUntil, readDurationHours, readPolicyForm, resolvePolicy, policiesFromSettings, policySentence, studentMessage, organisationChanged, MAX_TEMPORARY_HOURS
} from '../lib/access-policy.js';

const NOW = Date.parse('2026-11-24T06:00:00.000Z');
const HOUR = 3600000;

test('each switch has its own options: sign-up four, account page three, department three', () => {
    assert.deepEqual(POLICY_KINDS.signup.modes, ['allowed', 'temporary', 'approve', 'block']);
    assert.deepEqual(POLICY_KINDS.account.modes, ['allowed', 'temporary', 'block']);
    assert.deepEqual(POLICY_KINDS.department.modes, ['allowed', 'approve', 'block']);
    assert.equal(cleanMode('account', 'approve'), 'allowed', 'a mode the switch does not have is Allowed');
    assert.equal(cleanMode('signup', undefined), 'allowed');
    assert.equal(cleanMode('nope', 'block'), 'allowed');
});

test('a duration is plain digits, hours or days, 1 hour to 30 days', () => {
    assert.equal(readDurationHours('6', 'hours'), 6);
    assert.equal(readDurationHours('3', 'days'), 72);
    assert.equal(readDurationHours('30', 'days'), MAX_TEMPORARY_HOURS);
    for (const bad of [['31', 'days'], ['0', 'hours'], ['721', 'hours'], ['1e1', 'hours'], [' 7 ', 'hours'], ['-1', 'days'], ['', 'days'], ['5', 'weeks'], ['5', undefined], [[5], 'hours'], ['12345', 'hours']]) {
        assert.equal(readDurationHours(...bad), null, JSON.stringify(bad));
    }
});

test('the form is read per switch; only a temporary mode gets an end time', () => {
    assert.deepEqual(readPolicyForm('signup', { mode: 'approve' }, NOW), { mode: 'approve', until: null });
    assert.deepEqual(readPolicyForm('signup', { mode: 'temporary', amount: '2', unit: 'days' }, NOW), { mode: 'temporary', until: new Date(NOW + 48 * HOUR).toISOString() });
    assert.match(readPolicyForm('signup', { mode: 'temporary', amount: '', unit: 'days' }, NOW).error, /how long/);
    assert.match(readPolicyForm('account', { mode: 'approve' }, NOW).error, /Choose one of the options/);
    assert.match(readPolicyForm('department', { mode: 'temporary', amount: '2', unit: 'days' }, NOW).error, /Choose one/);
    assert.match(readPolicyForm('nothing', { mode: 'allowed' }, NOW).error, /not known/);
});

test('Temporary allowed: open until the end time, then the fallback (sign-up needs approval, the account page closes)', () => {
    const open = new Date(NOW + 2 * HOUR).toISOString();
    const over = new Date(NOW - HOUR).toISOString();
    assert.deepEqual(resolvePolicy('signup', { mode: 'temporary', until: open }, NOW), { kind: 'signup', mode: 'temporary', effective: 'allowed', ended: false, until: open });
    const ended = resolvePolicy('signup', { mode: 'temporary', until: over }, NOW);
    assert.equal(ended.effective, 'approve');
    assert.equal(ended.ended, true);
    assert.equal(resolvePolicy('account', { mode: 'temporary', until: over }, NOW).effective, 'block');
    assert.equal(resolvePolicy('account', { mode: 'temporary', until: open }, NOW).effective, 'allowed');
    // a damaged or missing end time is an ended window, never an open-for-ever one
    assert.equal(resolvePolicy('signup', { mode: 'temporary', until: 'soon' }, NOW).effective, 'approve');
    assert.equal(resolvePolicy('account', { mode: 'temporary' }, NOW).effective, 'block');
    // the other modes ignore any end time
    assert.equal(resolvePolicy('signup', { mode: 'block', until: open }, NOW).effective, 'block');
    assert.equal(resolvePolicy('department', { mode: 'approve' }, NOW).effective, 'approve');
    assert.equal(resolvePolicy('signup', {}, NOW).effective, 'allowed');
});

test('the three switches are read from the system settings', () => {
    const settings = { signupPolicy: 'block', accountPolicy: 'temporary', accountUntil: new Date(NOW + HOUR).toISOString(), departmentPolicy: 'approve' };
    const policies = policiesFromSettings(settings, NOW);
    assert.equal(policies.signup.effective, 'block');
    assert.equal(policies.account.effective, 'allowed');
    assert.equal(policies.department.effective, 'approve');
    assert.deepEqual(Object.values(policiesFromSettings({}, NOW)).map(item => item.effective), ['allowed', 'allowed', 'allowed']);
    assert.equal(cleanUntil('2026-11-24T06:00:00.000Z'), '2026-11-24T06:00:00.000Z');
    assert.equal(cleanUntil('2026-11-24'), null);
});

test('the admin sentence says what is in force, and what comes after a temporary window', () => {
    const open = new Date(NOW + 3 * HOUR).toISOString();
    assert.match(policySentence(resolvePolicy('signup', { mode: 'temporary', until: open }, NOW), NOW), /open for about 3 hours more.*wait for an admin to approve/);
    assert.match(policySentence(resolvePolicy('signup', { mode: 'temporary', until: new Date(NOW - HOUR).toISOString() }, NOW), NOW), /has ended.*wait for an admin to approve/);
    assert.match(policySentence(resolvePolicy('account', { mode: 'temporary', until: new Date(NOW - HOUR).toISOString() }, NOW), NOW), /has ended.*closed/);
    assert.match(policySentence(resolvePolicy('account', { mode: 'block' }, NOW), NOW), /closed/);
    assert.match(policySentence(resolvePolicy('department', { mode: 'approve' }, NOW), NOW), /approves/);
    assert.match(policySentence(resolvePolicy('department', { mode: 'block' }, NOW), NOW), /cannot change/);
    assert.match(policySentence(resolvePolicy('signup', { mode: 'allowed' }, NOW), NOW), /can sign up/);
});

test('what a student is told', () => {
    assert.match(studentMessage('signup', resolvePolicy('signup', { mode: 'block' }, NOW)), /closed/);
    assert.match(studentMessage('signup', resolvePolicy('signup', { mode: 'approve' }, NOW)), /approve/);
    assert.equal(studentMessage('signup', resolvePolicy('signup', { mode: 'allowed' }, NOW)), '');
    assert.match(studentMessage('account', resolvePolicy('account', { mode: 'block' }, NOW)), /closed/);
    assert.match(studentMessage('department', resolvePolicy('department', { mode: 'block' }, NOW)), /closed/);
    assert.match(studentMessage('department', resolvePolicy('department', { mode: 'approve' }, NOW)), /approve/);
});

test('a change of university or department is found; the same department, a degree inside it or an unchanged "Not listed" is not', () => {
    const stored = { university_id: 1, department_id: 7, department: 'Software', faculty: 'IT', degree_course_id: null };
    assert.equal(organisationChanged(stored, { universityId: 1, departmentId: 7, degreeCourseId: 3 }), false, 'a degree picked inside the same department');
    assert.equal(organisationChanged(stored, { universityId: 1, departmentId: 8 }), true);
    assert.equal(organisationChanged(stored, { universityId: 2, departmentId: 7 }), true);
    const typed = { university_id: null, department_id: null, department: 'Robotics', faculty: 'Engineering' };
    assert.equal(organisationChanged(typed, { universityId: null, departmentId: null, departmentName: ' robotics ', facultyName: 'ENGINEERING' }), false);
    assert.equal(organisationChanged(typed, { universityId: null, departmentId: null, departmentName: 'Robots', facultyName: 'Engineering' }), true);
    assert.equal(organisationChanged(typed, { universityId: 1, departmentId: 7 }), true);
});
