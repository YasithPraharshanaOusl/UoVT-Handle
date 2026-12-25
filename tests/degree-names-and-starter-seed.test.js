import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameKey, departmentKey, cleanPreviousNames, nextPreviousNames, formerlyLabel, MAX_PREVIOUS_NAMES } from '../lib/degree-names.js';
import { STARTER_DEGREE_SEED, planStarterLoad, seedDegreeOptions } from '../lib/starter-degree-seed.js';
import { AWARD_TYPES, FIELD_OPTIONS, degreeTitle } from '../lib/degree-catalogue.js';
import { resolveCourses } from '../lib/degree-course-store.js';
import { DEGREE_COURSE_ACTIONS, renderStarterLoader, renderDegreeCourses } from '../lib/degree-course-admin.js';

// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('name keys ignore case, spacing, punctuation and & versus and', () => {
    assert.equal(nameKey('  Multimedia & Web   Design Technology '), nameKey('multimedia and web design technology'));
    assert.equal(departmentKey('Department of Software Technology'), departmentKey('software technology'));
    assert.equal(departmentKey('Faculty of Education'), 'education');
});

test('a rename keeps the old name; a change of case or spacing does not', () => {
    const after = nextPreviousNames('Bachelor of Technology in Network Technology', 'Bachelor of Engineering Technology in Network Technology', []);
    assert.deepEqual(after, ['Bachelor of Technology in Network Technology']);
    assert.deepEqual(nextPreviousNames('Network  Technology', 'network technology', ['Old']), ['Old']);
    // the stored list is kept when the form had no box; a typed list replaces it; the old name still joins the front
    assert.deepEqual(nextPreviousNames('Alpha', 'Beta', ['Xray'], null), ['Alpha', 'Xray']);
    assert.deepEqual(nextPreviousNames('Alpha', 'Beta', ['Xray'], 'Yank\nZulu'), ['Alpha', 'Yank', 'Zulu']);
    // a name that is current again leaves the list
    assert.deepEqual(nextPreviousNames('Beta', 'Alpha', ['Alpha', 'Quad']), ['Beta', 'Quad']);
});

test('the previous names stay clean: no copies, none equal to the current name, at most 10', () => {
    assert.deepEqual(cleanPreviousNames(['Alpha', 'alpha ', 'Beta', '', 'Cur'], 'Cur'), ['Alpha', 'Beta']);
    assert.equal(cleanPreviousNames(Array.from({ length: 30 }, (_, i) => `Name ${i}`), 'x').length, MAX_PREVIOUS_NAMES);
    assert.equal(formerlyLabel(['One', 'Two', 'Three']), 'formerly One / Two');
    assert.equal(formerlyLabel([]), '');
});

test('the seed follows the PDF: 4 faculties, 14 departments, 15 degrees, every code real', () => {
    assert.equal(STARTER_DEGREE_SEED.length, 4);
    const departments = STARTER_DEGREE_SEED.flatMap(f => f.departments);
    assert.equal(departments.length, 14);
    const degrees = departments.flatMap(d => d.degrees);
    assert.equal(degrees.length, 15);
    const fieldCodes = new Set(FIELD_OPTIONS.map(f => f.code));
    for (const item of degrees) {
        assert.ok(AWARD_TYPES.some(a => a.code === item.award), item.name);
        assert.ok(fieldCodes.has(item.fieldCode), item.name);
        assert.ok(item.name.length >= 2 && item.name.length <= 120, item.name);
    }
    assert.equal(new Set(degrees.map(d => nameKey(d.name))).size, degrees.length);
    const film = departments.find(d => d.name.includes('Film'));
    assert.equal(film.degrees.length, 2);
});

const dept = (id, name, faculty, extra = {}) => ({ id, name, faculty, is_home: true, active: true, faculty_active: true, university_active: true, ...extra });

test('the loader adds only what is missing and never copies a renamed degree', () => {
    const departments = [dept(1, 'Software Technology', 'Faculty of Information Technology'), dept(2, 'Network Technology', 'Faculty of Information Technology'), dept(3, 'Construction Technology', 'Faculty of Engineering Technology')];
    const first = planStarterLoad(departments, []);
    assert.deepEqual(first.toAdd.map(item => item.departmentId).sort(), [1, 2, 3]);
    assert.equal(first.missingDepartments.length, 11);
    // Software already has it under the old spelling, Construction was renamed (its former name is the PDF name)
    const rows = [
        { department_id: 1, name: 'Bachelor of Technology in Software Technology', previous_names: [] },
        { department_id: 3, name: 'BET Construction', previous_names: ['Bachelor of Technology in Construction Technology & Resource Management'] }
    ];
    const second = planStarterLoad(departments, rows);
    assert.deepEqual(second.toAdd.map(item => item.departmentId), [2]);
    assert.equal(second.present, 2);
});

test('departments of other universities and turned-off departments are not touched', () => {
    const other = dept(9, 'Software Technology', 'Faculty of Information Technology', { is_home: false });
    assert.equal(planStarterLoad([other], []).toAdd.length, 0);
    const off = dept(4, 'Network Technology', 'Faculty of Information Technology', { active: false });
    const plan = planStarterLoad([off], []);
    assert.equal(plan.toAdd.length, 0);
    assert.deepEqual(plan.skippedOff, ['Network Technology']);
});

test('a seed degree becomes a course with award, ISCED-F code and its former names', () => {
    const item = STARTER_DEGREE_SEED[0].departments[0].degrees[0];
    const { name, options } = seedDegreeOptions(item, AWARD_TYPES);
    assert.match(name, /^Bachelor of Engineering Technology in Construction/);
    assert.equal(options.details.awardCode, 'BET');
    assert.equal(options.details.fieldCode, '0732');
    assert.equal(options.details.years, 4);
    assert.equal(options.previousNames.length, 1);
    assert.equal(degreeTitle({ awardName: options.details.awardName, fieldName: options.details.fieldName }), name);
});

test('a course row hands its former names to the pages', () => {
    const [course] = resolveCourses({ id: 1, name: 'D' }, [{ id: 5, department_id: 1, name: 'New', previous_names: ['Old', 'new'], active: true, sort_order: 10 }]);
    assert.deepEqual(course.previousNames, ['Old']);
});

test('admin: the loader is a listed action, behind the same permission, and the pages carry the new parts', () => {
    assert.ok(DEGREE_COURSE_ACTIONS.includes('load-starter-degrees'));
    assert.match(renderStarterLoader({ action: '/x' }), /name="action" value="load-starter-degrees"/);
    const html = renderDegreeCourses({ id: 1, active: true, faculty_active: true, university_active: true }, [{ id: 2, department_id: 1, name: 'N', active: true, previous_names: ['Old name'] }]);
    assert.match(html, /name="previousNames"/);
    assert.match(html, /formerly Old name/);
    assert.match(read('lib/admin-org-pages.js'), /name="action" value="load-starter-degrees"/);
    assert.match(read('pages/js/organization-selector.js'), /formerly/);
    assert.match(read('lib/organization-review-store.js'), /course\.previous_names/);
    assert.match(read('lib/platform-schema.js'), /previous_names TEXT\[\] NOT NULL DEFAULT/);
    assert.match(read('supabase/schema.sql'), /previous_names TEXT\[\] NOT NULL DEFAULT/);
});

import { starterSeedBlock, starterSeedStatements, SEED_SQL_BEGIN, SEED_SQL_END } from '../lib/starter-degree-seed-sql.js';

test('the default rows in schema.sql are exactly what the seed file produces, and the app runs the same statements', () => {
    const sql = read('supabase/schema.sql');
    const start = sql.indexOf(SEED_SQL_BEGIN);
    const end = sql.indexOf(SEED_SQL_END);
    assert.ok(start > 0 && end > start, 'marker lines present');
    assert.equal(sql.slice(start, end + SEED_SQL_END.length), starterSeedBlock(), 'run: node scripts/build-starter-seed-sql.js');
    assert.equal(sql.split(SEED_SQL_BEGIN).length, 2, 'one block only');
    assert.ok(start < sql.indexOf("VALUES ('platform-schema-v40')"), 'before the migration is recorded');
    assert.match(read('lib/platform-schema.js'), /for \(const statement of starterSeedStatements\(\)\) await client\.query\(statement\)/);
    assert.match(read('lib/platform-schema.js'), /PLATFORM_SCHEMA_VERSION = 'platform-schema-v42'/);
});

test('the seed SQL only adds: no update, no delete, every statement guarded by a name check', () => {
    const statements = starterSeedStatements();
    assert.equal(statements.length, 3);
    for (const statement of statements) {
        assert.match(statement, /^INSERT INTO public\.portal_/);
        assert.doesNotMatch(statement, /\b(UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    }
    assert.match(statements[0], /NOT EXISTS/);
    assert.match(statements[1], /NOT EXISTS/);
    assert.match(statements[2], /NOT EXISTS/);
    assert.match(statements[2], /previous_names/);
    assert.ok(!starterSeedBlock().includes('\u2019'), 'a plain apostrophe never breaks the quoting');
});
