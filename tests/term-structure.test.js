import test from 'node:test';
import assert from 'node:assert/strict';
import { readTermLabel, termFromForm, periodScopeText, termLabelOfProfile } from '../lib/term-structure.js';
import { periodLabel, readSemesterInput, semesterCode } from '../lib/library-period.js';
import { readPlanLength } from '../lib/degree-catalogue.js';

test('term labels: default, presets, custom, unsafe', () => {
    assert.equal(readTermLabel(undefined), 'Semester');
    assert.equal(readTermLabel('year / level'), 'Year');
    assert.equal(termFromForm('__custom__', 'Phase'), 'Phase');
    assert.equal(termFromForm('__custom__', ''), null);
    assert.equal(readTermLabel('<b>'), null);
    assert.equal(termLabelOfProfile({ degree_custom: { termLabel: 'Block' } }), 'Block');
});

test('periods: up to 24, labels and scope words', () => {
    assert.equal(readPlanLength(6, 4).semesters, 24);
    assert.equal(readPlanLength(5, 5), null);
    assert.equal(periodLabel(semesterCode(9), 'Trimester'), 'Trimester 9');
    assert.equal(readSemesterInput('Block 24'), 25);
    assert.equal(periodScopeText(['Quarter']), 'A quarter');
    assert.equal(periodScopeText(['Quarter', 'Semester']), 'A semester / period');
});
