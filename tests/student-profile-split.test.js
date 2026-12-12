import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import esbuild from 'esbuild';
import {
    GENDER_OPTIONS, normalizeUsername, validateStudentProfile, normalizeOrganizationRequestName, isStudentProfileComplete,
    normalizeUniversityIndexNo, normalizeUniversityEmail, normalizeTelephone, isValidBirthDate
} from '../lib/student-profile.js';
import { maxStudentSemesterCount } from '../lib/study-period.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const lineCount = text => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

const options = {
    universities: [{ id: 1, name: 'ULLMS' }],
    faculties: [{ id: 10, university_id: 1, name: 'Engineering Technology' }],
    departments: [{ id: 100, faculty_id: 10, name: 'BST' }]
};
const good = {
    degreeAward: 'BTECH', degreeMode: 'honours', degreeYears: '4', degreeSemesters: '2', degreeField: '0613', universityIndexNo: 'bst/21/001', universityId: '1', facultyId: '10', departmentId: '100', currentSemester: '3',
    gender: 'female', dateOfBirth: '2002-05-17', telephone: '+94 77 123 4567', universityEmail: ' Kasun@University.EXAMPLE ', termsAccepted: 'yes'
};

test('the gender list and username rule are unchanged', () => {
    assert.deepEqual(GENDER_OPTIONS, ['female', 'male', 'other', 'prefer_not_to_say']);
    assert.equal(normalizeUsername('  Kasun_01 '), 'kasun_01');
    for (const bad of ['ab', 'a b c', 'x'.repeat(33), 'a@b', 5, null, undefined]) assert.equal(normalizeUsername(bad), null, String(bad));
});

test('index number, email and organization name are cleaned the same way', () => {
    assert.equal(normalizeUniversityIndexNo(' bst/21-001 '), 'BST/21-001');
    for (const bad of ['', 'ab', '/abc', 'a'.repeat(33), 'a b c', 7]) assert.equal(normalizeUniversityIndexNo(bad), null, String(bad));
    assert.equal(normalizeUniversityEmail(' A@B.CO '), 'a@b.co');
    for (const bad of ['a@b', 'a b@c.d', '', 1, `${'a'.repeat(250)}@b.co`]) assert.equal(normalizeUniversityEmail(bad), null, String(bad));
    assert.equal(normalizeOrganizationRequestName('  Faculty   of   Arts '), 'Faculty of Arts');
    assert.equal(normalizeOrganizationRequestName('a\nb'), 'a b', 'a line break is first turned into a space, as before');
    for (const bad of ['a', 'x'.repeat(101), 'a<b', 3]) assert.equal(normalizeOrganizationRequestName(bad), null, String(bad));
});

test('telephone is optional, and needs seven digits when given', () => {
    assert.equal(normalizeTelephone(undefined), '');
    assert.equal(normalizeTelephone(null), '');
    assert.equal(normalizeTelephone('   '), '');
    assert.equal(normalizeTelephone(' +94 77 123 4567 '), '+94 77 123 4567');
    for (const bad of ['123', '+-+-+-+-+-', 'abc1234567', 12345678]) assert.equal(normalizeTelephone(bad), null, String(bad));
});

test('a birthday must be a real date, in the right form, not in the future', () => {
    assert.equal(isValidBirthDate('2002-05-17'), true);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    for (const bad of ['2002-02-30', '2002-5-17', '17-05-2002', tomorrow, '', null, 20020517]) assert.equal(isValidBirthDate(bad), false, String(bad));
});

test('a good profile is accepted and cleaned', () => {
    const result = validateStudentProfile(good, options);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.profile, {
        universityIndexNo: 'BST/21/001', universityId: 1, universityName: 'ULLMS', facultyName: 'Engineering Technology',
        departmentName: 'BST', department: 'BST', faculty: 'Engineering Technology', departmentId: 100, degreeCourseId: null,
        degreeCustom: { awardCode: 'BTECH', awardName: 'Bachelor of Technology', isced: 6, studyMode: 'honours', years: 4, semestersPerYear: 2, fieldName: 'Software and applications development and analysis', fieldCode: '0613', title: 'Bachelor of Technology (Honours) in Software and applications development and analysis' },
        currentSemester: 3, campusRegisteredOn: null,
        gender: 'female', dateOfBirth: '2002-05-17', telephone: '+94 77 123 4567', universityEmail: 'kasun@university.example'
    });
});

test('student semester choices follow configured course/custom plans and default to eight without a plan', () => {
    assert.equal(maxStudentSemesterCount({ degree_course_id: 1, duration_years: 5, semesters_per_year: 2 }), 10);
    assert.equal(maxStudentSemesterCount({ degree_custom: { years: 4, semestersPerYear: 4 } }), 16);
    assert.equal(maxStudentSemesterCount({}), 8);
    const laterTerm = validateStudentProfile({
        ...good, degreeYears: '5', degreeSemesters: '2', currentSemester: '10'
    }, options);
    assert.equal(laterTerm.error, undefined);
    assert.equal(laterTerm.profile.currentSemester, 10, 'period code 10 is Semester 9, not Pre-academic');
});

test('every refusal gives its own message, in the same order as before', () => {
    const cases = [
        [{ universityIndexNo: 'x' }, /valid university index number/],
        [{ departmentId: '999' }, /Choose a campus, faculty, and department/],
        [{ facultyId: '__new__', departmentId: '100' }, /Choose a campus, faculty, and department/],
        [{ universityId: '__new__', facultyId: '10', departmentId: '100' }, /Choose a campus, faculty, and department/],
        [{ universityId: '__new__', facultyId: '__new__', departmentId: '__new__', universityName: 'x', facultyName: 'Faculty', departmentName: 'Dept' }, /valid campus, faculty, and department names/],
        [{ currentSemester: '10' }, /current semester/],
        [{ currentSemester: '0' }, /current semester/],
        [{ campusRegisteredOn: '2999-01-01' }, /campus registration date/],
        [{ campusRegisteredOn: 'not a date' }, /campus registration date/],
        [{ gender: 'x' }, /gender option/],
        [{ dateOfBirth: '2999-01-01' }, /valid birthday/],
        [{ telephone: '12' }, /valid telephone number/],
        [{ universityEmail: 'nope' }, /valid university e-mail address/],
        [{ termsAccepted: 'no' }, /Terms and Conditions/]
    ];
    for (const [change, message] of cases) {
        const result = validateStudentProfile({ ...good, ...change }, options);
        assert.match(result.error, message, JSON.stringify(change));
        assert.equal(result.profile, undefined);
    }
    assert.match(validateStudentProfile(undefined, options).error, /valid university index number/);
});

test('"Not listed" choices ask for a new campus, faculty and department with names', () => {
    const result = validateStudentProfile({
        ...good, universityId: '__new__', facultyId: '__new__', departmentId: '__new__',
        universityName: 'Other Campus', facultyName: 'Arts', departmentName: 'History'
    }, options);
    assert.equal(result.profile.universityId, null);
    assert.equal(result.profile.departmentId, null);
    assert.deepEqual([result.profile.universityName, result.profile.facultyName, result.profile.departmentName], ['Other Campus', 'Arts', 'History']);
    const onlyDepartment = validateStudentProfile({ ...good, departmentId: '__new__', departmentName: 'Chemistry' }, options);
    assert.equal(onlyDepartment.profile.departmentName, 'Chemistry');
    assert.equal(onlyDepartment.profile.facultyName, 'Engineering Technology');
});

test('a profile is complete only when every stored field is there', () => {
    const full = {
        university_index_no: 'X1', department: 'BST', university_id: 1, faculty: 'ET', department_id: 2, current_semester: 1,
        gender: 'male', date_of_birth: '2000-01-01', university_email: 'a@b.co', terms_accepted_at: '2026-01-01'
    };
    assert.equal(isStudentProfileComplete(full), true);
    for (const key of Object.keys(full)) assert.equal(isStudentProfileComplete({ ...full, [key]: null }), false, key);
    assert.equal(isStudentProfileComplete(null), false);
    assert.equal(isStudentProfileComplete(undefined), false);
});

test('the account page imports them, still bundles and loads, and defines none of them itself', async () => {
    const page = read('pages/account.jsx');
    assert.match(page, /import \{ normalizeUsername, normalizeUniversityEmail, validateStudentProfile, isStudentProfileComplete \} from '\.\.\/lib\/student-profile\.js';/);
    for (const name of ['normalizeUsername', 'validateStudentProfile', 'normalizeOrganizationRequestName', 'isStudentProfileComplete', 'normalizeUniversityIndexNo', 'normalizeUniversityEmail', 'normalizeTelephone', 'isValidBirthDate']) {
        assert.doesNotMatch(page, new RegExp('function ' + name + '\\b'), name);
    }
    assert.ok(!page.includes('GENDER_OPTIONS'));
    // The same bundling the page renderer does, so a wrong path or a missing name would fail here.
    const result = await esbuild.build({
        entryPoints: [new URL('../pages/account.jsx', import.meta.url).pathname],
        bundle: true, packages: 'external', platform: 'node', write: false, format: 'esm', target: 'node20', logLevel: 'silent', loader: { '.jsx': 'jsx' }
    });
    const code = result.outputFiles[0].text;
    assert.match(code, /function validateStudentProfile\(/);
    assert.doesNotMatch(code, /from\s*["'][^"']*student-profile/, 'bundled in, not left as an import');
    const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    assert.equal(typeof module.default, 'function');
});

test('the page is smaller, stays under its lowered limit, and the new file is small', () => {
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = lineCount(read('pages/account.jsx'));
    assert.ok(lines <= baseline['pages/account.jsx']);
    assert.ok(baseline['pages/account.jsx'] < 2061);
    assert.ok(lineCount(read('lib/student-profile.js')) < 200);
});
