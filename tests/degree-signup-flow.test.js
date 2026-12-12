// Tests for: the sign-up degree flow (Honours and General have a standard length, only Other asks for years; the name after "in"
// comes from the database and a typed name is kept for the next student). Run with:  npm test   (no database needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDegreeDetails, sameName, OTHER } from '../lib/degree-catalogue.js';
import { validateStudentProfile } from '../lib/student-profile.js';
import { createOrganizationReviewStore } from '../lib/organization-review-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const flat = text => text.replace(/\s+/g, ' ');

test('Honours and General need no years: the standard length is used (4 and 3 years, two terms a year)', () => {
    const base = { award: 'BTECH', field: '0613' };
    const honours = readDegreeDetails({ ...base, studyMode: 'honours', years: '', semestersPerYear: '' }).details;
    assert.deepEqual([honours.years, honours.semestersPerYear], [4, 2]);
    const general = readDegreeDetails({ ...base, studyMode: 'general' }).details;
    assert.deepEqual([general.years, general.semestersPerYear], [3, 2]);
    assert.equal(readDegreeDetails({ ...base, studyMode: 'general', years: '3', semestersPerYear: '2' }).details.years, 3, 'a form that sends the years still works');
    assert.deepEqual([readDegreeDetails({ ...base, studyMode: 'honours', years: '4', semestersPerYear: '3' }).details.years,
        readDegreeDetails({ ...base, studyMode: 'honours', years: '4', semestersPerYear: '3' }).details.semestersPerYear], [4, 3]);
});

test('only Other needs the years and the semesters in a year', () => {
    assert.match(readDegreeDetails({ award: 'BTECH', field: '0613', studyMode: 'other' }).error, /how many years/);
    const other = readDegreeDetails({ award: 'BTECH', field: '0613', studyMode: 'other', years: '2', semestersPerYear: '3' }).details;
    assert.deepEqual([other.years, other.semestersPerYear], [2, 3]);
});

test('a typed name that is already in a list is stored in the list spelling, so the list never doubles', () => {
    const typed = field => readDegreeDetails({ award: 'BTECH', studyMode: 'honours', field: OTHER, fieldOther: field }, { knownFields: ['Food Processing Technology'] }).details;
    assert.equal(typed('  food   PROCESSING technology ').fieldName, 'Food Processing Technology');
    assert.equal(typed('FOOD PROCESSING').fieldName, 'Food processing', 'the standard list spelling');
    assert.equal(typed('FOOD PROCESSING').fieldCode, '0721');
    assert.equal(typed('Brand New Name').fieldName, 'Brand New Name');
    assert.equal(typed('Brand New Name').fieldCode, null);
    assert.match(readDegreeDetails({ award: 'BTECH', studyMode: 'honours', field: OTHER, fieldOther: '<b>x</b>' }).error, /Type the name/);
    assert.equal(sameName(' A  b ', 'a B'), true);
    assert.equal(sameName('', ''), false);
});

const options = {
    universities: [{ id: 1, name: 'ULLMS' }], faculties: [{ id: 10, university_id: 1, name: 'Technology' }],
    departments: [{ id: 100, faculty_id: 10, name: 'BST' }, { id: 101, faculty_id: 10, name: 'ICT' }], degreeCourses: [],
    degreeFieldNames: [{ department_id: 100, name: 'Food Processing Technology' }]
};
const form = {
    degreeAward: 'BTECH', degreeMode: 'honours', degreeField: 'Food Processing Technology', universityIndexNo: 'bst/21/001', universityId: '1', facultyId: '10', departmentId: '100',
    currentSemester: '3', gender: 'female', dateOfBirth: '2002-05-17', universityEmail: 'kasun@university.example', termsAccepted: 'yes'
};

test('the sign-up accepts no years for Honours, and a name earlier students of the same department typed', () => {
    const result = validateStudentProfile(form, options);
    assert.equal(result.error, undefined);
    assert.deepEqual([result.profile.degreeCustom.years, result.profile.degreeCustom.fieldName], [4, 'Food Processing Technology']);
    // The same name is not offered to another department.
    assert.match(validateStudentProfile({ ...form, departmentId: '101' }, options).error, /Choose the name of your degree/);
    assert.equal(validateStudentProfile({ ...form, degreeMode: 'general', currentSemester: '6' }, options).error, undefined);
    assert.match(validateStudentProfile({ ...form, degreeMode: 'general', currentSemester: '7' }, options).error, /1 to 6/);
});

test('the sign-up options carry the names students typed, one per name, from the database, checked again before they are sent', async () => {
    const queries = [];
    const store = createOrganizationReviewStore({
        memo: (key, seconds, load) => load(), memoSeconds: 0,
        getPool: () => ({ async query(sql) {
            queries.push(flat(sql));
            if (/degree_custom->>'fieldName'/.test(sql)) return { rows: [
                { department_id: '100', name: 'Food Processing Technology', students: 3 },
                { department_id: '100', name: '<script>alert(1)</script>', students: 1 },
                { department_id: '100', name: 'x', students: 1 }
            ] };
            return { rows: [] };
        } })
    });
    const loaded = await store.getSignupOrganizationOptions();
    assert.deepEqual(loaded.degreeFieldNames, [{ department_id: '100', name: 'Food Processing Technology' }]);
    const sql = queries.find(text => /degree_custom->>'fieldName'/.test(text));
    assert.match(sql, /GROUP BY student\.department_id, LOWER\(REGEXP_REPLACE/, 'case and spaces make no second name');
    assert.match(sql, /account_active = TRUE/);
});

test('the pages: no years for Honours / General, the name list from the options, one text box, no empty output box', () => {
    const script = read('pages/js/organization-selector.js');
    assert.match(script, /data\.degreeFieldNames/);
    assert.match(script, /Used in your department/);
    assert.match(script, /not in this list, I will type it/);
    assert.match(script, /years\.disabled = !asksLength/);
    assert.match(script, /the standard length/);
    assert.doesNotMatch(script, /innerHTML/, 'typed and stored names are only ever written as text');
    for (const file of ['lib/degree-course-field.js', 'component/signup.comp.jsx']) {
        const markup = read(file);
        assert.match(markup, /data-degree-length/, file);
        assert.match(markup, /Type the name, e\.g\. Food Processing/, file);
        assert.doesNotMatch(markup, /<output/, file);
        assert.match(markup, /data-degree-preview aria-live="polite" hidden/, file);
    }
    assert.match(read('lib/student-account-store.js'), /clearMemo\(\)/, 'a saved typed name shows in the list at once');
});
