// Tests for: changing who sees many links at once, the rules (lib/resource-audience-change.js). Pure: no database, no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CHANGE_KINDS, REPLACE_MODES, MAX_BULK_RESOURCES, emptyPlaces, placeCount, strictIds, readResourceIds, readPlaces, readChange,
    audienceState, changeAudience, placeDifference, describePlaces, summarizeChange, AudienceChangeError
} from '../lib/resource-audience-change.js';

const places = (extra = {}) => ({ ...emptyPlaces(), ...extra });
const selected = extra => audienceState(places(extra));
const change = (kind, { from = {}, to = {}, mode = 'selected' } = {}) => ({ kind, mode, from: places(from), to: places(to) });

test('the four changes and the limits are fixed', () => {
    assert.deepEqual([...CHANGE_KINDS], ['move', 'add', 'remove', 'replace']);
    assert.deepEqual([...REPLACE_MODES], ['public', 'admin', 'selected']);
    assert.equal(MAX_BULK_RESOURCES, 2000);
});

test('ids from a form are strict: plain positive whole numbers only, unique and in number order', () => {
    assert.deepEqual(strictIds(['10', '9', 9, '10']), ['9', '10']);
    assert.deepEqual(strictIds(undefined), []);
    assert.deepEqual(strictIds(''), []);
    assert.deepEqual(strictIds('7'), ['7']);
    for (const bad of [['1', 'x'], ['1e1'], [' 7 '], ['0'], [0], [-3], [true], [[5]], ['1.5'], [null], [{}]]) assert.equal(strictIds(bad), null, JSON.stringify(bad));
});

test('the ticked links come as one comma separated text or a list', () => {
    assert.deepEqual(readResourceIds('3, 1,2'), ['1', '2', '3']);
    assert.deepEqual(readResourceIds(['5,6', '7']), ['5', '6', '7']);
    assert.deepEqual(readResourceIds(undefined), []);
    assert.deepEqual(readResourceIds(''), []);
    assert.equal(readResourceIds('1,x'), null);
});

test('the four lists of one side are read from the picker field names', () => {
    const body = { fromDepartmentIds: ['4', '5'], fromUniversityIds: '1', toDegreeCourseIds: ['9'], toFacultyIds: [] };
    assert.deepEqual(readPlaces(body, 'from'), { universityIds: ['1'], facultyIds: [], departmentIds: ['4', '5'], degreeCourseIds: [] });
    assert.deepEqual(readPlaces(body, 'to'), { universityIds: [], facultyIds: [], departmentIds: [], degreeCourseIds: ['9'] });
    assert.equal(readPlaces({ fromDepartmentIds: ['4', 'DROP'] }, 'from'), null);
    assert.equal(placeCount(readPlaces(body, 'from')), 3);
});

test('a request is checked: what to do, and the places that kind needs', () => {
    const ask = body => readChange(body);
    assert.equal(ask({}).ok, false);
    assert.equal(ask({ change: 'delete' }).ok, false);
    assert.match(ask({ change: 'move', toDegreeCourseIds: ['9'] }).error, /From/);
    assert.match(ask({ change: 'move', fromDepartmentIds: ['4'] }).error, /To/);
    assert.match(ask({ change: 'add' }).error, /also show/);
    assert.match(ask({ change: 'remove' }).error, /stop showing/);
    assert.match(ask({ change: 'replace' }).error, /Everyone, Only admin/);
    assert.match(ask({ change: 'replace', replaceMode: 'selected' }).error, /at least one/);
    assert.match(ask({ change: 'add', toDepartmentIds: ['x'] }).error, /could not be read/);

    const move = ask({ change: 'move', fromDepartmentIds: ['4'], toDegreeCourseIds: ['9', '8'] });
    assert.equal(move.ok, true);
    assert.deepEqual(move.change.from.departmentIds, ['4']);
    assert.deepEqual(move.change.to.degreeCourseIds, ['8', '9']);
    // add ignores the From lists, remove ignores the To lists, a replace by Everyone ignores both
    assert.equal(placeCount(ask({ change: 'add', fromDepartmentIds: ['4'], toDepartmentIds: ['5'] }).change.from), 0);
    assert.equal(placeCount(ask({ change: 'remove', fromDepartmentIds: ['4'], toDepartmentIds: ['5'] }).change.to), 0);
    const everyone = ask({ change: 'replace', replaceMode: 'public', toDepartmentIds: ['5'] });
    assert.equal(everyone.ok, true);
    assert.equal(placeCount(everyone.change.to), 0);
});

test('a link is Everyone, Only admin or selected places; admin wins over everyone', () => {
    assert.deepEqual(audienceState({ everyone: true }), { mode: 'public', places: emptyPlaces() });
    assert.equal(audienceState({ everyone: true, adminOnly: true }).mode, 'admin');
    assert.deepEqual(audienceState({ departmentIds: [10, '9', 9], degreeCourseIds: [3] }).places, places({ departmentIds: ['9', '10'], degreeCourseIds: ['3'] }));
});

test('MOVE: a link set for the department is set for the degree instead (the change this page was made for)', () => {
    const move = change('move', { from: { departmentIds: ['5'] }, to: { degreeCourseIds: ['9'] } });
    const onlyDepartment = changeAudience(selected({ departmentIds: ['5'] }), move);
    assert.equal(onlyDepartment.result, 'changed');
    assert.deepEqual(onlyDepartment.next, selected({ degreeCourseIds: ['9'] }));

    // another department stays; the degree is added next to it
    const two = changeAudience(selected({ departmentIds: ['5', '6'] }), move);
    assert.deepEqual(two.next, selected({ departmentIds: ['6'], degreeCourseIds: ['9'] }));

    // a link already on a degree of that department is not set for the department: left alone (the add does not leak onto it)
    const alreadyDegree = changeAudience(selected({ degreeCourseIds: ['8'] }), move);
    assert.equal(alreadyDegree.result, 'notInFrom');
    assert.deepEqual(alreadyDegree.next, selected({ degreeCourseIds: ['8'] }));

    // Everyone and Only admin have no places to move
    assert.equal(changeAudience(audienceState({ everyone: true }), move).result, 'notSelected');
    assert.equal(changeAudience(audienceState({ adminOnly: true }), move).result, 'notSelected');

    // moving to a place it is on already changes nothing; from and to may overlap
    assert.equal(changeAudience(selected({ departmentIds: ['5'] }), change('move', { from: { departmentIds: ['5'] }, to: { departmentIds: ['5'] } })).result, 'same');
    const several = changeAudience(selected({ departmentIds: ['5'], degreeCourseIds: ['9'] }), move);
    assert.deepEqual(several.next, selected({ degreeCourseIds: ['9'] }), 'a degree it already has is not added twice');
});

test('MOVE works across the levels: university, faculty, department and degree', () => {
    const toFaculty = changeAudience(selected({ universityIds: ['1'] }), change('move', { from: { universityIds: ['1'] }, to: { facultyIds: ['2'], departmentIds: ['3'] } }));
    assert.deepEqual(toFaculty.next, selected({ facultyIds: ['2'], departmentIds: ['3'] }));
    const several = changeAudience(selected({ departmentIds: ['3'], facultyIds: ['2'] }), change('move', { from: { departmentIds: ['3'], facultyIds: ['2'] }, to: { degreeCourseIds: ['7', '8'] } }));
    assert.deepEqual(several.next, selected({ degreeCourseIds: ['7', '8'] }), 'a link set for ANY of the From places is moved, and all of them are taken away');
});

test('ADD keeps who sees the link and adds places; Everyone and Only admin are left alone', () => {
    const add = change('add', { to: { degreeCourseIds: ['9'] } });
    assert.deepEqual(changeAudience(selected({ departmentIds: ['5'] }), add).next, selected({ departmentIds: ['5'], degreeCourseIds: ['9'] }));
    assert.equal(changeAudience(selected({ degreeCourseIds: ['9'] }), add).result, 'same');
    assert.equal(changeAudience(audienceState({ everyone: true }), add).result, 'notSelected');
});

test('REMOVE takes places away, and never leaves a link that nobody can see', () => {
    const remove = change('remove', { from: { departmentIds: ['5'] } });
    assert.deepEqual(changeAudience(selected({ departmentIds: ['5', '6'] }), remove).next, selected({ departmentIds: ['6'] }));
    assert.equal(changeAudience(selected({ departmentIds: ['5'] }), remove).result, 'wouldBeEmpty');
    assert.equal(changeAudience(selected({ departmentIds: ['6'] }), remove).result, 'notInFrom');
    assert.equal(changeAudience(audienceState({ adminOnly: true }), remove).result, 'notSelected');
    // taking one of two kinds of place away keeps the other
    assert.deepEqual(changeAudience(selected({ departmentIds: ['5'], degreeCourseIds: ['9'] }), remove).next, selected({ degreeCourseIds: ['9'] }));
});

test('REPLACE forgets the old audience: Everyone, Only admin or the chosen places', () => {
    const everyone = change('replace', { mode: 'public' });
    assert.deepEqual(changeAudience(selected({ departmentIds: ['5'] }), everyone).next, audienceState({ everyone: true }));
    assert.equal(changeAudience(audienceState({ everyone: true }), everyone).result, 'same');
    const admin = change('replace', { mode: 'admin' });
    assert.equal(changeAudience(audienceState({ everyone: true }), admin).next.mode, 'admin');
    assert.equal(changeAudience(audienceState({ adminOnly: true }), admin).result, 'same');
    const these = change('replace', { mode: 'selected', to: { facultyIds: ['2'] } });
    assert.deepEqual(changeAudience(audienceState({ everyone: true }), these).next, selected({ facultyIds: ['2'] }));
    assert.deepEqual(changeAudience(selected({ departmentIds: ['5'], facultyIds: ['2'] }), these).next, selected({ facultyIds: ['2'] }));
    assert.equal(changeAudience(selected({ facultyIds: ['2'] }), these).result, 'same');
});

test('the difference between two audiences lists what is taken away and what is given', () => {
    const before = selected({ departmentIds: ['5', '6'], degreeCourseIds: ['1'] });
    const after = selected({ departmentIds: ['6'], degreeCourseIds: ['1', '9'] });
    assert.deepEqual(placeDifference(before, after), { removed: places({ departmentIds: ['5'] }), added: places({ degreeCourseIds: ['9'] }) });
});

test('places are named for the sentence, three at most', () => {
    const names = { departmentIds: { 5: 'Mathematics' }, degreeCourseIds: { 9: 'Mathematics → BSc Maths' } };
    assert.equal(describePlaces(places({ departmentIds: ['5'] }), names), 'Mathematics (department)');
    assert.equal(describePlaces(places({ departmentIds: ['5'], degreeCourseIds: ['9'] }), names), 'Mathematics (department) and Mathematics → BSc Maths (degree)');
    assert.equal(describePlaces(places({ departmentIds: ['5', '6', '7', '8', '9'] }), {}), 'Department 5 (department), Department 6 (department), Department 7 (department) and 2 more');
    assert.equal(describePlaces(places(), {}), 'no place');
});

test('the sentence after a change says what happened and why some links were left alone', () => {
    const move = change('move', { from: { departmentIds: ['5'] }, to: { degreeCourseIds: ['9'] } });
    const names = { departmentIds: { 5: 'Mathematics' }, degreeCourseIds: { 9: 'BSc Maths' } };
    const counts = { changed: 37, same: 0, notSelected: 2, notInFrom: 5, wouldBeEmpty: 0, missing: 1 };
    const text = summarizeChange(move, counts, names);
    assert.match(text, /^37 links moved from Mathematics \(department\) to BSc Maths \(degree\)\./);
    assert.match(text, /5 links are not set for Mathematics \(department\)/);
    assert.match(text, /2 links are shown to everyone or to admin only/);
    assert.match(text, /1 link could not be found any more/);
    assert.match(summarizeChange(move, { changed: 1, same: 1, notSelected: 0, notInFrom: 0, wouldBeEmpty: 0, missing: 0 }, names), /^1 link moved from.*1 link already was set that way/);
    assert.match(summarizeChange(move, { changed: 0, same: 0, notSelected: 0, notInFrom: 3, wouldBeEmpty: 0, missing: 0 }, names), /^No link was changed\./);
    assert.match(summarizeChange(change('remove', { from: { departmentIds: ['5'] } }), { changed: 0, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 2, missing: 0 }, names), /would have been left with nobody able to see them/);
    assert.match(summarizeChange(change('replace', { mode: 'public' }), { changed: 4, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 0, missing: 0 }, {}), /4 links now shown to everyone\./);
    assert.match(summarizeChange(change('replace', { mode: 'admin' }), { changed: 4, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 0, missing: 0 }, {}), /now shown to admin only/);
});

test('a problem with a request is an error class of its own, so the page can show its words', () => {
    const error = new AudienceChangeError('Choose at least one link.');
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'AudienceChangeError');
    assert.equal(error.message, 'Choose at least one link.');
});
