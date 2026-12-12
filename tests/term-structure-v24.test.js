// v2.4: a "whole study year" resource belongs to every period of that year, and a year has as many periods as the degree says
// (three for a Trimester degree). With no degree information a year is still two periods, so older data behaves as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    yearOfSemester, semestersOfYear, readPeriodsPerYear, periodsPerYearOf, periodsForStudent, isVisibleInPeriod, maxStudentSemesterCount
} from '../lib/study-period.js';

test('readPeriodsPerYear: 1-6, anything else is the usual two', () => {
    assert.equal(readPeriodsPerYear(3), 3);
    assert.equal(readPeriodsPerYear('4'), 4);
    for (const bad of [undefined, null, '', 0, 7, 'x', -1, 2.5]) assert.equal(readPeriodsPerYear(bad), 2, JSON.stringify(bad));
});

test('yearOfSemester / semestersOfYear follow the periods per year; the default stays two', () => {
    assert.equal(yearOfSemester(3), 2);
    assert.equal(yearOfSemester(3, 3), 1);
    assert.equal(yearOfSemester(4, 3), 2);
    assert.equal(yearOfSemester(9, 3), 3);
    assert.equal(yearOfSemester(5, 1), 5);
    assert.deepEqual(semestersOfYear(2), [3, 4]);
    assert.deepEqual(semestersOfYear(2, 3), [4, 5, 6]);
    assert.deepEqual(semestersOfYear(1, 4), [1, 2, 3, 4]);
    assert.deepEqual(semestersOfYear(4, 6), [19, 20, 21, 22, 23, 24]);
    assert.deepEqual(semestersOfYear(6, 6), [], 'never past period 24');
    for (let period = 1; period <= 24; period++) {
        for (const perYear of [1, 2, 3, 4, 6]) {
            if (yearOfSemester(period, perYear) > 8) continue; // a degree has at most 6 years, so a later year never exists
            assert.ok(semestersOfYear(yearOfSemester(period, perYear), perYear).includes(period), `${period} / ${perYear}`);
        }
    }
});

test('periodsPerYearOf: from the chosen degree or from the degree the student described', () => {
    assert.equal(periodsPerYearOf({ degree_course_id: 4, semesters_per_year: 3 }), 3);
    assert.equal(periodsPerYearOf({ degree_course_id: null, degree_custom: { years: 4, semestersPerYear: 4 } }), 4);
    assert.equal(periodsPerYearOf({ degree_custom: JSON.stringify({ years: 3, semestersPerYear: 3 }) }), 3, 'JSON text from the database');
    assert.equal(periodsPerYearOf({}), 2);
    assert.equal(periodsPerYearOf(null), 2);
    assert.equal(maxStudentSemesterCount({ degree_custom: JSON.stringify({ years: 3, semestersPerYear: 3 }) }), 9, 'JSON text counts too');
});

test('a Trimester student in trimester 4 sees year 2 resources, not year 3', () => {
    const profile = { degree_course_id: 4, duration_years: 3, semesters_per_year: 3 };
    const perYear = periodsPerYearOf(profile);
    assert.deepEqual(periodsForStudent(4, perYear).map(item => item.kind), ['semester', 'year', 'programme']);
    assert.equal(periodsForStudent(4, perYear)[1].year, 2);
    assert.equal(isVisibleInPeriod({ study_year: 2 }, 4, perYear), true);
    assert.equal(isVisibleInPeriod({ study_year: 2 }, 6, perYear), true);
    assert.equal(isVisibleInPeriod({ study_year: 2 }, 7, perYear), false);
    assert.equal(isVisibleInPeriod({ study_year: 3 }, 4, perYear), false);
    // the same student under the old two-per-year rule would have been shown the wrong year
    assert.equal(isVisibleInPeriod({ study_year: 2 }, 4), true);
    assert.equal(isVisibleInPeriod({ study_year: 2 }, 6), false);
});
