// Tests for: DEG-01 (study period helpers). Pure functions, no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SEMESTERS_PER_YEAR, MAX_YEARS, MAX_SEMESTER, DEFAULT_DURATION_YEARS,
    readSemester, readStudyYear, yearOfSemester, semestersOfYear, isValidDurationYears, durationYearsOf,
    semestersFor, yearsFor, periodOf, periodLabel, periodsForStudent, isVisibleInPeriod
} from '../lib/study-period.js';

test('the constants say: two semesters a year, four years, eight semesters', () => {
    assert.equal(SEMESTERS_PER_YEAR, 2);
    assert.equal(MAX_YEARS, 4);
    assert.equal(MAX_SEMESTER, 8);
    assert.equal(DEFAULT_DURATION_YEARS, 4);
});

test('year = ceil(semester / 2) for every semester 1-8', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(yearOfSemester), [1, 1, 2, 2, 3, 3, 4, 4]);
    assert.equal(yearOfSemester('5'), 3, 'plain digits are accepted (the database can hand back text)');
});

test('semestersOfYear is the inverse of yearOfSemester', () => {
    assert.deepEqual([1, 2, 3, 4].map(semestersOfYear), [[1, 2], [3, 4], [5, 6], [7, 8]]);
    for (let semester = 1; semester <= 8; semester += 1) {
        assert.ok(semestersOfYear(yearOfSemester(semester)).includes(semester), `semester ${semester}`);
    }
});

test('input is strict: only whole numbers in range or plain digits are accepted', () => {
    for (const bad of [0, 9, -1, 1.5, '1e1', ' 7 ', '07', true, [5], {}, null, undefined, '', 'x', NaN, Infinity]) {
        assert.equal(readSemester(bad), null, `semester ${JSON.stringify(bad)}`);
        assert.equal(yearOfSemester(bad), null, `year of ${JSON.stringify(bad)}`);
    }
    for (const bad of [0, 5, -1, 2.5, '1e0', ' 2 ', true, [2], null, undefined, '', NaN]) {
        assert.equal(readStudyYear(bad), null, `study year ${JSON.stringify(bad)}`);
        assert.deepEqual(semestersOfYear(bad), [], `semesters of ${JSON.stringify(bad)}`);
    }
    assert.equal(readSemester(8), 8);
    assert.equal(readSemester('8'), 8);
    assert.equal(readStudyYear('4'), 4);
});

test('a degree course with no duration offers 4 years = 8 semesters; a 3-year degree offers 6', () => {
    assert.deepEqual(semestersFor(null), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(semestersFor(undefined), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(semestersFor(''), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(semestersFor(4), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(semestersFor(3), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(semestersFor('3'), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(semestersFor(1), [1, 2]);
    assert.deepEqual(yearsFor(null), [1, 2, 3, 4]);
    assert.deepEqual(yearsFor(3), [1, 2, 3]);
});

test('a duration that is not valid falls back to the default, so a bad row never hides semesters', () => {
    for (const bad of [0, 5, 7, -3, 2.5, 'x', true, [3]]) {
        assert.equal(durationYearsOf(bad), null, JSON.stringify(bad));
        assert.deepEqual(semestersFor(bad), [1, 2, 3, 4, 5, 6, 7, 8], JSON.stringify(bad));
        assert.equal(isValidDurationYears(bad), false, JSON.stringify(bad));
    }
    for (const good of [null, undefined, '', 1, 2, 3, 4, '3']) assert.equal(isValidDurationYears(good), true, JSON.stringify(good));
});

test('periodOf reads a resource row: semester, year or the whole programme', () => {
    assert.deepEqual(periodOf({ semester: 3, study_year: null }), { kind: 'semester', semester: 3 });
    assert.deepEqual(periodOf({ semester: null, study_year: 2 }), { kind: 'year', year: 2 });
    assert.deepEqual(periodOf({ semester: null, studyYear: 2 }), { kind: 'year', year: 2 });
    assert.deepEqual(periodOf({}), { kind: 'programme' });
    assert.deepEqual(periodOf({ semester: null, study_year: null }), { kind: 'programme' });
    assert.deepEqual(periodOf({ semester: '', study_year: '' }), { kind: 'programme' });
    assert.deepEqual(periodOf({ semester: '6' }), { kind: 'semester', semester: 6 });
});

test('a row with both a semester and a year, or an invalid one, has no period (the database refuses it too)', () => {
    assert.equal(periodOf({ semester: 3, study_year: 2 }), null);
    assert.equal(periodOf({ semester: 9 }), null);
    assert.equal(periodOf({ study_year: 5 }), null);
    assert.equal(periodOf({ semester: 'x' }), null);
    assert.deepEqual(periodOf(null), periodOf(undefined));
    assert.deepEqual(periodOf(null), { kind: 'programme' }, 'no row at all is no restriction');
});

test('labels: "Semester 3", "Year 2 (semesters 3–4)", "Whole degree programme"', () => {
    assert.equal(periodLabel({ semester: 3 }), 'Semester 3');
    assert.equal(periodLabel({ study_year: 2 }), 'Year 2 (semesters 3–4)');
    assert.equal(periodLabel({ study_year: 4 }), 'Year 4 (semesters 7–8)');
    assert.equal(periodLabel({}), 'Whole degree programme');
    assert.equal(periodLabel({ kind: 'semester', semester: 8 }), 'Semester 8', 'a period object works too');
    assert.equal(periodLabel({ kind: 'year', year: 1 }), 'Year 1 (semesters 1–2)');
    assert.equal(periodLabel({ kind: 'programme' }), 'Whole degree programme');
    assert.equal(periodLabel({ semester: 3, study_year: 2 }), '', 'invalid -> empty text');
    assert.equal(periodLabel({ semester: 12 }), '');
});

test('a student in semester S sees: this semester, this year, the whole programme (in that order)', () => {
    assert.deepEqual(periodsForStudent(3), [
        { kind: 'semester', semester: 3, title: 'This semester' },
        { kind: 'year', year: 2, title: 'This year' },
        { kind: 'programme', title: 'Whole degree programme' }
    ]);
    assert.deepEqual(periodsForStudent('8').map(p => p.kind), ['semester', 'year', 'programme']);
    assert.equal(periodsForStudent(8)[1].year, 4);
});

test('a student with no valid current semester still sees the whole-programme items', () => {
    for (const none of [null, undefined, '', 0, 9, 'x']) {
        assert.deepEqual(periodsForStudent(none), [{ kind: 'programme', title: 'Whole degree programme' }], JSON.stringify(none));
    }
});

test('the visibility rule for every semester, year and programme item', () => {
    for (let student = 1; student <= 8; student += 1) {
        for (let semester = 1; semester <= 8; semester += 1) {
            assert.equal(isVisibleInPeriod({ semester }, student), semester === student, `semester ${semester} item, student in ${student}`);
        }
        for (let year = 1; year <= 4; year += 1) {
            assert.equal(isVisibleInPeriod({ study_year: year }, student), year === yearOfSemester(student), `year ${year} item, student in ${student}`);
        }
        assert.equal(isVisibleInPeriod({}, student), true, `programme item, student in ${student}`);
    }
});

test('visibility edge cases: no current semester, an invalid row', () => {
    assert.equal(isVisibleInPeriod({}, null), true, 'whole-programme items always show');
    assert.equal(isVisibleInPeriod({ semester: 2 }, null), false);
    assert.equal(isVisibleInPeriod({ study_year: 1 }, undefined), false);
    assert.equal(isVisibleInPeriod({ semester: 2, study_year: 1 }, 2), false, 'invalid row shows to nobody');
    assert.equal(isVisibleInPeriod({ semester: 7 }, '7'), true, 'digits as text');
});

test('semester 7 and 8 (the Honours year) show a year-4 item to both semesters', () => {
    assert.equal(isVisibleInPeriod({ study_year: 4 }, 7), true);
    assert.equal(isVisibleInPeriod({ study_year: 4 }, 8), true);
    assert.equal(isVisibleInPeriod({ study_year: 3 }, 7), false);
});
