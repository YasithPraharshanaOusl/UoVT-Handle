// N-04: the Add degree form fills the degree parts from the course name. The parser is pure (pages/js/degree-name-detect.js), so it is
// loaded in a sandbox here with the same catalogue the page carries; the page markup and the server rule that goes with it are checked too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { catalogueForClient, OTHER } from '../lib/degree-catalogue.js';
import { detailsFromBody } from '../lib/degree-course-admin.js';
import { renderOrgPage } from '../lib/admin-org-pages.js';
import { settingsSectionOf } from '../lib/admin-settings-sections.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'pages/js/degree-name-detect.js'), 'utf8');
const sandbox = {};
sandbox.window = sandbox;
vm.runInNewContext(source, sandbox);
const catalogue = JSON.parse(JSON.stringify(catalogueForClient()));
const detect = name => sandbox.DegreeNameDetect.detectDegree(name, catalogue);
const brief = r => ({ award: r.award, kind: r.studyMode, years: r.years, perYear: r.semestersPerYear, field: r.field, fieldOther: r.fieldOther });

test('a full name gives the award, the kind, the standard length and the degree name', () => {
    assert.deepEqual(brief(detect('Bachelor of Technology (Honours) in Software Technology')),
        { award: 'BTECH', kind: 'honours', years: 4, perYear: 2, field: OTHER, fieldOther: 'Software Technology' });
    assert.deepEqual(brief(detect('Bachelor of Education (General)')), { award: 'BED', kind: 'general', years: 3, perYear: 2, field: '', fieldOther: '' });
    // a name that is in the standard list becomes that list's code, not typed text
    assert.deepEqual(brief(detect('Master of Arts Honours in Law')), { award: 'MA', kind: 'honours', years: 4, perYear: 2, field: '0421', fieldOther: '' });
});

test('short forms and dots are understood: B.Tech, BSc Hons, (Hons.)', () => {
    assert.deepEqual(brief(detect('B.Tech (Hons.) in Media Arts Production Technology')),
        { award: 'BTECH', kind: 'honours', years: 4, perYear: 2, field: OTHER, fieldOther: 'Media Arts Production Technology' });
    assert.equal(detect('BSc Hons in Computer Science').award, 'BSC');
    assert.equal(detect('BSc Hons in Computer Science').fieldOther, 'Computer Science');
    // a short form counts only at the start, and only as a whole word
    assert.equal(detect('Banking and Finance').award, '');
    assert.equal(detect('Bedding Design').award, '');
});

test('the full award name beats a shorter one inside it (Engineering Technology is not Engineering)', () => {
    assert.equal(detect('Bachelor of Engineering Technology in Mechanics and metal trades').award, 'BET');
    assert.equal(detect('Bachelor of Engineering in Civil').award, 'BENG');
    assert.equal(detect('Bachelor of Information Technology').award, 'BIT');
});

test('the length can be written in the name and wins over the standard one', () => {
    assert.deepEqual(brief(detect('BET (3 year) in Mechanics and metal trades')), { award: 'BET', kind: 'other', years: 3, perYear: 2, field: '0715', fieldOther: '' });
    assert.equal(detect('Bachelor of Science (Honours) 3 years in Physics').years, 3);
    assert.equal(detect('Bachelor of Science two-year in Physics').years, 2);
    assert.deepEqual(
        [detect('Bachelor of Science 4 year 3 semesters a year in Physics').years,
            detect('Bachelor of Science 4 year 3 semesters a year in Physics').semestersPerYear],
        [4, 3], '4 x 3 = 12 semesters fits the supported plan range'
    );
});

test('no Honours or General in the name: the kind is Other and the length is left to the admin', () => {
    const r = detect('Bachelor of Technology in Film and Television Production Technology');
    assert.equal(r.studyMode, 'other');
    assert.equal(r.years, null);
    assert.equal(r.found.kind, false);
    assert.equal(r.found.length, false);
    assert.equal(r.found.award, true);
    assert.equal(r.fieldOther, 'Film and Television Production Technology');
    // a plain name nobody can read: kind Other, nothing else is invented
    assert.deepEqual(brief(detect('Banking and Finance')), { award: '', kind: 'other', years: null, perYear: null, field: '', fieldOther: '' });
});

test('an award that is not in the list is typed, and a word that only starts like Honours or General is not read as one', () => {
    const r = detect('Diploma in Counselling');
    assert.equal(r.award, OTHER);
    assert.equal(r.awardOther, 'Diploma');
    assert.equal(r.fieldOther, 'Counselling');
    assert.equal(detect('Genetics (Honours)').fieldOther, 'Genetics');
    assert.equal(detect('Passenger Transport').studyMode, 'other');
    assert.equal(detect('General Studies').studyMode, 'general');
});

test('an empty or one-letter name finds nothing', () => {
    for (const name of ['', ' ', 'x', null, undefined]) {
        const r = detect(name);
        assert.equal(r.studyMode, '');
        assert.deepEqual(Object.values(r.found), [false, false, false, false]);
    }
});

test('what is found never breaks the server rule: a full result is accepted by the same check the form uses', () => {
    const r = detect('Bachelor of Technology (Honours) in Software Technology');
    const read = detailsFromBody({ award: r.award, studyMode: r.studyMode, durationYears: String(r.years), semestersPerYear: String(r.semestersPerYear), field: r.field, fieldOther: r.fieldOther });
    assert.equal(read.error, undefined);
    assert.equal(read.details.title, 'Bachelor of Technology (Honours) in Software Technology');
});

test('kind Other with no award and no name keeps only the length (the form opens the boxes when the name tells nothing)', () => {
    const read = detailsFromBody({ studyMode: 'other', durationYears: '3', semestersPerYear: '2' });
    assert.equal(read.error, undefined);
    assert.equal(read.details.studyMode, 'other');
    assert.equal(read.details.years, 3);
    assert.equal(read.details.awardName, null);
    assert.equal(read.details.fieldName, null);
    assert.match(detailsFromBody({ studyMode: 'other', durationYears: '6', semestersPerYear: '3' }).error, /at most 16 semesters/);
    // an award or a name still needs the full set, as before
    assert.match(detailsFromBody({ studyMode: 'other', award: 'BSC', durationYears: '4' }).error, /Choose the name of your degree/);
    assert.deepEqual(detailsFromBody({ name: 'x' }), { details: null });
});

test('the Add degree form carries the catalogue, the note line and the script; the edit panel only the length rule', () => {
    const ctx = {
        universities: [{ id: 1, name: 'U', active: true, is_home: true }], faculties: [{ id: 2, name: 'F', active: true, university_id: 1, university: 'U', university_active: true }],
        departments: [{ id: 3, name: 'D', active: true, faculty_id: 2, faculty: 'F', faculty_active: true, university_id: 1, university: 'U', university_active: true, student_count: 0 }],
        pendingRequests: [], categories: [], degreeRows: [], message: '', messageType: 'success', query: {}
    };
    const html = renderOrgPage(settingsSectionOf('degrees'), ctx);
    assert.match(html, /<form[^>]*id="degree-add-form"[^>]*data-degree-detect="add"[^>]*data-degree-catalogue="/);
    assert.match(html, /<form[^>]*id="degree-drawer-form"[^>]*data-degree-detect="edit"/);
    assert.match(html, /data-degree-detect-note/);
    assert.match(html, /<script src="\/js\/degree-name-detect\.js" defer><\/script>/);
    assert.equal((html.match(/data-degree-length/g) || []).length, 4, 'Years and Semesters, in both panels');
    const catalogueAttr = /data-degree-detect="add" data-degree-catalogue="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    assert.equal(JSON.parse(catalogueAttr).awards.length, catalogue.awards.length);
});

test('the script only fills a box the admin has not touched, and the page has no inline handler', () => {
    assert.match(source, /event\.isTrusted/);
    assert.match(source, /dataset\.touched/);
    assert.doesNotMatch(source, /innerHTML|eval\(|new Function/);
});
