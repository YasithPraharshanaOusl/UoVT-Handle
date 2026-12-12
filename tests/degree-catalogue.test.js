// Tests for the degree catalogue: awards, Honours / General, years and semesters, the field after "in", the title.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AWARD_TYPES, FIELD_OPTIONS, OTHER, readDegreeDetails, readPlanLength, degreeTitle, planLabel, cleanTypedName, catalogueForClient } from '../lib/degree-catalogue.js';

test('the catalogue has the standard awards with ISCED levels and unique codes, and fields with four-digit ISCED-F codes', () => {
    assert.ok(AWARD_TYPES.length >= 20);
    assert.equal(new Set(AWARD_TYPES.map(a => a.code)).size, AWARD_TYPES.length);
    for (const code of ['BTECH', 'BENG', 'BED', 'BSC']) assert.equal(AWARD_TYPES.find(a => a.code === code).isced, 6);
    assert.equal(AWARD_TYPES.find(a => a.code === 'PHD').isced, 8);
    assert.equal(new Set(FIELD_OPTIONS.map(f => f.code)).size, FIELD_OPTIONS.length);
    assert.ok(FIELD_OPTIONS.every(f => /^[0-9]{4}$/.test(f.code)));
});
test('the plan is years 1-6 x terms a year 1-4 and at most 16 semesters, plain digits only', () => {
    assert.deepEqual(readPlanLength('4', '2'), { years: 4, semestersPerYear: 2, semesters: 8 });
    assert.deepEqual(readPlanLength('3'), { years: 3, semestersPerYear: 2, semesters: 6 });
    assert.deepEqual(readPlanLength(2, 4), { years: 2, semestersPerYear: 4, semesters: 8 });
    assert.deepEqual(readPlanLength(5, 2), { years: 5, semestersPerYear: 2, semesters: 10 });
    assert.deepEqual(readPlanLength(4, 4), { years: 4, semestersPerYear: 4, semesters: 16 });
    for (const [y, s] of [[6, 3], [7, 2], [0, 2], ['1e1', 2], [' 3', 2], [3, 5], [null, 2]]) assert.equal(readPlanLength(y, s), null, `${y} x ${s}`);
    assert.equal(planLabel(3, 2), '3 years · 2 semesters a year · 6 semesters');
});
test('the title reads award, kind and field', () => {
    assert.equal(degreeTitle({ awardName: 'Bachelor of Technology', studyMode: 'honours', fieldName: 'Software Technology' }), 'Bachelor of Technology (Honours) in Software Technology');
    assert.equal(degreeTitle({ awardName: 'Bachelor of Science', studyMode: 'general', fieldName: 'Biology' }), 'Bachelor of Science (General) in Biology');
    assert.equal(degreeTitle({ awardName: 'Bachelor of Education', studyMode: 'other' }), 'Bachelor of Education');
});
test('a degree is read from a catalogue award, or a typed one, and each bad part gives one plain sentence', () => {
    const ok = readDegreeDetails({ award: 'BED', studyMode: 'honours', years: '4', semestersPerYear: '2', field: '0114' });
    assert.equal(ok.details.awardCode, 'BED');
    assert.equal(ok.details.fieldCode, '0114');
    assert.equal(ok.details.isced, 6);
    const typed = readDegreeDetails({ award: OTHER, awardOther: ' Bachelor  of Pottery ', studyMode: 'other', years: '2', semestersPerYear: '4', field: OTHER, fieldOther: 'Clay Craft' });
    assert.equal(typed.details.awardCode, null);
    assert.equal(typed.details.title, 'Bachelor of Pottery in Clay Craft');
    const known = readDegreeDetails({ award: 'BTECH', studyMode: 'general', years: '3', field: 'Software Technology' }, { knownFields: ['Software Technology'] });
    assert.equal(known.details.fieldName, 'Software Technology');
    assert.equal(known.details.fieldCode, null);
    assert.match(readDegreeDetails({ award: '' }).error, /degree award/);
    assert.match(readDegreeDetails({ award: OTHER, awardOther: '<b>' }).error, /Type the name of your degree award/);
    assert.match(readDegreeDetails({ award: 'BSC', studyMode: 'x' }).error, /Honours, General or Other/);
    assert.match(readDegreeDetails({ award: 'BSC', studyMode: 'honours', years: '6', semestersPerYear: '3', field: '0511' }).error, /at most 16 semesters/);
    assert.match(readDegreeDetails({ award: 'BSC', studyMode: 'honours', field: 'zzz' }).error, /name of your degree/);
    assert.equal(cleanTypedName('a'), null);
    assert.equal(cleanTypedName('x<y>'), null);
});
test('the client catalogue carries the three menus and the limits', () => {
    const catalogue = catalogueForClient();
    assert.equal(catalogue.modes.length, 3);
    assert.equal(catalogue.limits.maxSemesters, 16);
});
