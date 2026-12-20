// Tests for: DEG-02 (degree-course table and store) and DEG-03 (the Degree handbook and Timetable categories). No database: a fake pool
// records every statement; the SQL text itself is checked against both schema files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    createDegreeCourseStore, resolveCourses, shouldAskDegreeCourse, cleanCourseName, cleanCourseCode
} from '../lib/degree-course-store.js';

// The real store needs the `pg` package. Where it is not installed (a sandbox without npm ci) those tests are skipped, not failed.
let createPortalStore = null;
try {
    ({ createPortalStore } = await import('../lib/portal-store.js'));
} catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
}
const NO_PG = createPortalStore ? false : 'the pg package is not installed here (run npm ci)';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const flat = text => text.replace(/\s+/g, ' ');

function setup(...results) {
    const queries = [];
    let schemaCalls = 0, memoCleared = 0;
    const pool = {
        async query(sql, params) {
            queries.push({ sql: flat(sql), params });
            const next = results.shift();
            if (next instanceof Error) throw next;
            return next || { rows: [], rowCount: 0 };
        }
    };
    const store = createDegreeCourseStore({
        getPool: () => pool,
        ensurePlatformSchema: async () => { schemaCalls += 1; },
        clearMemo: () => { memoCleared += 1; }
    });
    return { store, queries, schemaCalls: () => schemaCalls, memoCleared: () => memoCleared };
}

const row = (id, name, extra = {}) => ({ id, department_id: 7, name, code: null, duration_years: null, sort_order: id * 10, active: true, ...extra });

// ---------------------------------------------------------------- the rule (pure)

test('a department with no course rows has ONE implicit course: the department itself, 8 semesters', () => {
    const courses = resolveCourses({ id: 5, name: 'Building Services Technology' }, []);
    assert.equal(courses.length, 1);
    assert.deepEqual(courses[0], {
        id: null, implicit: true, departmentId: 5, name: 'Building Services Technology', code: null,
        durationYears: null, semesters: [1, 2, 3, 4, 5, 6, 7, 8], title: 'Building Services Technology',
        awardCode: null, awardName: null, studyMode: null, semestersPerYear: 2, termLabel: 'Semester', fieldName: null, fieldCode: null
    });
    assert.deepEqual(resolveCourses({ id: 5, name: 'X' }), resolveCourses({ id: 5, name: 'X' }, null), 'no rows given at all');
});

test('rows that are all turned off count as none: the implicit course is back, so students never lose their department', () => {
    const courses = resolveCourses({ id: 7, name: 'MAPT' }, [row(1, 'Old', { active: false })]);
    assert.equal(courses.length, 1);
    assert.equal(courses[0].implicit, true);
});

test('active rows are returned in order, each with the semesters its years allow (3 years = 6 semesters, empty = 8)', () => {
    const courses = resolveCourses({ id: 7, name: 'Dept' }, [
        row(2, 'Honours Degree', { sort_order: 20 }),
        row(1, 'General Degree', { sort_order: 10, duration_years: 3 }),
        row(3, 'Hidden', { active: false, sort_order: 5 })
    ]);
    assert.deepEqual(courses.map(c => c.name), ['General Degree', 'Honours Degree']);
    assert.deepEqual(courses[0].semesters, [1, 2, 3, 4, 5, 6]);
    assert.equal(courses[0].durationYears, 3);
    assert.deepEqual(courses[1].semesters, [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(courses[1].durationYears, null);
    assert.ok(courses.every(c => c.implicit === false && c.departmentId === 7));
});

test('the degree list is shown when a department has one or more active courses; none means the student describes the degree', () => {
    const dept = { id: 7, name: 'Dept' };
    assert.equal(shouldAskDegreeCourse(resolveCourses(dept, [])), false, 'implicit course: the student describes the degree');
    assert.equal(shouldAskDegreeCourse(resolveCourses(dept, [row(1, 'Only')])), true, 'one course: it is chosen for the student');
    assert.equal(shouldAskDegreeCourse(resolveCourses(dept, [row(1, 'A'), row(2, 'B')])), true);
    assert.equal(shouldAskDegreeCourse(resolveCourses(dept, [row(1, 'A', { active: false }), row(2, 'B', { active: false })])), false, 'all turned off = none');
    assert.equal(shouldAskDegreeCourse(null), false);
});
test('a course carries its degree parts and its plan of years × terms/year (at most 16)', () => {
    const [course] = resolveCourses({ id: 7, name: 'Dept' }, [row(1, 'Plain', { duration_years: 4, award_code: 'BTECH', award_name: 'Bachelor of Technology', study_mode: 'honours', field_name: 'Software Technology', field_code: '0613', semesters_per_year: 2 })]);
    assert.equal(course.title, 'Bachelor of Technology (Honours) in Software Technology');
    assert.equal(course.semesters.length, 8);
    assert.equal(course.fieldCode, '0613');
    const [short] = resolveCourses({ id: 7, name: 'Dept' }, [row(2, 'Three', { duration_years: 3, semesters_per_year: 2 })]);
    assert.equal(short.semesters.length, 6);
    assert.equal(short.title, 'Three', 'a course with no award keeps its own name as the title');
    const [trimester] = resolveCourses({ id: 7, name: 'Dept' }, [row(3, 'Trimester', { duration_years: 4, semesters_per_year: 3 })]);
    assert.equal(trimester.semesters.length, 12, 'terms/year determine the full plan');
});

test('names and codes are cleaned the way the unique index reads them', () => {
    assert.equal(cleanCourseName('  General   Degree \n'), 'General Degree');
    assert.equal(cleanCourseName('x'.repeat(300)).length, 120);
    for (const bad of [null, undefined, 5, {}, ['A'], true]) assert.equal(cleanCourseName(bad), '', JSON.stringify(bad));
    assert.equal(cleanCourseCode(' bst - h '), 'BST-H');
    assert.equal(cleanCourseCode(''), null);
    assert.equal(cleanCourseCode(null), null);
    assert.equal(cleanCourseCode(42), null);
    assert.equal(cleanCourseCode('a'.repeat(60)).length, 24);
});

// ---------------------------------------------------------------- the store (fake pool)

test('the factory returns the seven functions and needs the pool, the schema check and the cache clear', () => {
    assert.deepEqual(Object.keys(setup().store).sort(),
        ['addDegreeCourse', 'deleteDegreeCourse', 'getAllDegreeCourseRows', 'getDegreeCourseRows', 'getDegreeCourses', 'setDegreeCourseActive', 'updateDegreeCourse']);
});

test('getDegreeCourseRows lists every course of a department, the turned-off ones last, and refuses a bad id without asking the database', async () => {
    const made = setup({ rows: [row(1, 'A'), row(2, 'B', { active: false })] });
    const rows = await made.store.getDegreeCourseRows('7');
    assert.equal(rows.length, 2);
    assert.deepEqual(made.queries[0].params, [7]);
    assert.match(made.queries[0].sql, /WHERE course\.department_id = \$1/);
    assert.match(made.queries[0].sql, /ORDER BY course\.active DESC, course\.sort_order/);
    assert.doesNotMatch(made.queries[0].sql, /course\.active = TRUE/, 'the admin sees the turned-off ones too');
    for (const bad of [0, -1, 'x', '1e1', ' 7 ', true, [7], null, undefined]) assert.deepEqual(await made.store.getDegreeCourseRows(bad), [], JSON.stringify(bad));
    assert.equal(made.queries.length, 1, 'bad ids never reached the database');
});

test('getDegreeCourses applies the implicit-course rule to what the database says', async () => {
    const none = setup({ rows: [{ id: 5, name: 'BST' }] }, { rows: [] });
    const implicit = await none.store.getDegreeCourses(5);
    assert.equal(implicit.length, 1);
    assert.equal(implicit[0].implicit, true);
    assert.equal(implicit[0].name, 'BST');
    assert.match(none.queries[1].sql, /course\.active = TRUE/, 'only active rows are read');

    const some = setup({ rows: [{ id: 7, name: 'Dept' }] }, { rows: [row(1, 'General'), row(2, 'Honours')] });
    const real = await some.store.getDegreeCourses(7);
    assert.deepEqual(real.map(c => c.name), ['General', 'Honours']);
    assert.equal(shouldAskDegreeCourse(real), true);
});

test('getDegreeCourses is null for a department that does not exist or an id that is not valid', async () => {
    const made = setup({ rows: [] });
    assert.equal(await made.store.getDegreeCourses(999), null);
    assert.equal(made.queries.length, 1, 'the course rows are not read for a missing department');
    assert.equal(await made.store.getDegreeCourses('abc'), null);
    assert.equal(made.queries.length, 1);
});

test('adding a course: clean name, only under an active department, faculty and university, a duplicate name gives null', async () => {
    const made = setup({ rows: [row(1, 'General Degree', { duration_years: 3 })], rowCount: 1 }, { rows: [], rowCount: 0 });
    const added = await made.store.addDegreeCourse('7', '  General   Degree ', { code: 'g d', durationYears: '3' });
    assert.equal(added.name, 'General Degree');
    assert.deepEqual(made.queries[0].params, [7, 'General Degree', 'GD', 3, null, null, null, 2, null, null, [], 'Semester']);
    assert.match(made.queries[0].sql, /department\.active = TRUE AND faculty\.active = TRUE AND university\.active = TRUE/);
    assert.match(made.queries[0].sql, /ON CONFLICT DO NOTHING/);
    assert.match(made.queries[0].sql, /MAX\(existing\.sort_order\) \+ 10/);
    assert.equal(await made.store.addDegreeCourse(7, 'General Degree'), null, 'same name again');
    assert.equal(made.memoCleared(), 2, 'the short-lived read cache is emptied after each change');
    assert.ok(made.schemaCalls() >= 2, 'the table is prepared before use');
});

test('a course with no years and no code stores NULL for both; four years is stored as 4', async () => {
    const made = setup({ rows: [row(1, 'A')] }, { rows: [row(2, 'B', { duration_years: 4 })] });
    await made.store.addDegreeCourse(7, 'Plain course');
    assert.deepEqual(made.queries[0].params, [7, 'Plain course', null, null, null, null, null, 2, null, null, [], 'Semester']);
    await made.store.addDegreeCourse(7, 'Honours', { durationYears: 4 });
    assert.deepEqual(made.queries[1].params, [7, 'Honours', null, 4, null, null, null, 2, null, null, [], 'Semester']);
});

test('bad input never reaches the database: short or odd names, bad years, bad ids', async () => {
    const made = setup();
    assert.equal(await made.store.addDegreeCourse(7, 'A'), null);
    assert.equal(await made.store.addDegreeCourse(7, '   '), null);
    assert.equal(await made.store.addDegreeCourse(7, { toString: () => 'Evil' }), null);
    await made.store.addDegreeCourse(7, 'Good name', { durationYears: 5 });
    assert.deepEqual(made.queries[0].params, [7, 'Good name', null, 5, null, null, null, 2, null, null, [], 'Semester'],
        'a duration-only course plan is valid and defaults to two terms a year');
    assert.equal(await made.store.addDegreeCourse(7, 'Good name', { durationYears: 0 }), null);
    assert.equal(await made.store.addDegreeCourse(7, 'Good name', { durationYears: 'x' }), null);
    assert.equal(await made.store.addDegreeCourse('abc', 'Good name'), null);
    assert.equal(await made.store.addDegreeCourse(null, 'Good name'), null);
    assert.equal(await made.store.updateDegreeCourse(1, { name: 'A' }), null);
    assert.equal(await made.store.updateDegreeCourse(1, { name: 'Fine', durationYears: 9 }), null);
    assert.equal(await made.store.updateDegreeCourse('x', { name: 'Fine' }), null);
    assert.equal(await made.store.updateDegreeCourse(1), null, 'no details at all');
    assert.equal(await made.store.setDegreeCourseActive('x', true), false);
    assert.equal(await made.store.setDegreeCourseActive(1, 'true'), false, 'a real boolean is needed');
    assert.equal(await made.store.setDegreeCourseActive(1, 1), false);
    assert.equal(made.queries.length, 1, 'only the valid duration-only plan reaches the database');
});

test('a name or code in a hostile shape stays a parameter, never part of the statement', async () => {
    const made = setup({ rows: [row(1, 'x')] });
    await made.store.addDegreeCourse(7, "Robert'); DROP TABLE portal_users;--", { code: "x'; --" });
    assert.doesNotMatch(made.queries[0].sql, /DROP TABLE/);
    assert.equal(made.queries[0].params[1], "Robert'); DROP TABLE portal_users;--");
});

test('renaming: returns the row; a name that already exists in that department (unique violation) is null, not an error; other errors still throw', async () => {
    const taken = Object.assign(new Error('duplicate key'), { code: '23505' });
    const broken = Object.assign(new Error('connection lost'), { code: '57P01' });
    const before = { rows: [{ name: 'Older name', previous_names: [] }] };
    const made = setup(before, { rows: [row(1, 'New name', { code: 'NN', duration_years: 3 })] }, before, taken, before, broken);
    const updated = await made.store.updateDegreeCourse('1', { name: ' New   name ', code: 'nn', durationYears: 3 });
    assert.equal(updated.name, 'New name');
    assert.match(made.queries[0].sql, /^SELECT name, previous_names FROM portal_degree_courses WHERE id = \$1/);
    assert.deepEqual(made.queries[1].params, [1, 'New name', 'NN', 3, ['Older name']], 'the name it had before is kept');
    assert.match(made.queries[1].sql, /^UPDATE portal_degree_courses\s+SET name = \$2, code = \$3, duration_years = \$4, previous_names = \$5::text\[\]\s+WHERE id = \$1/);
    assert.equal(await made.store.updateDegreeCourse(1, { name: 'Taken' }), null);
    await assert.rejects(made.store.updateDegreeCourse(1, { name: 'Anything' }), /connection lost/);
    assert.equal(made.memoCleared(), 3, 'the cache is emptied even when the update failed');
});

test('a course that does not exist is null on rename', async () => {
    const made = setup({ rows: [], rowCount: 0 });
    assert.equal(await made.store.updateDegreeCourse(404, { name: 'Ghost course' }), null);
});

test('turning a course off or on: true only when the state really changed; nothing is ever deleted', async () => {
    const made = setup({ rowCount: 1 }, { rowCount: 0 }, { rowCount: 1 });
    assert.equal(await made.store.setDegreeCourseActive(3, false), true);
    assert.deepEqual(made.queries[0].params, [3, false]);
    assert.equal(await made.store.setDegreeCourseActive(3, false), false, 'already off');
    assert.equal(await made.store.setDegreeCourseActive('3', true), true);
    for (const q of made.queries) assert.doesNotMatch(q.sql, /DELETE/i);
    assert.match(made.queries[0].sql, /active <> \$2/);
    assert.equal(made.memoCleared(), 3);
});

test('the only delete is one guarded statement: a course that students, representatives or shared links use cannot be deleted', async () => {
    const source = read('lib/degree-course-store.js');
    // the only delete goes through deleteIntoTrash (lib/trash-sql.js), which writes the bin copy with it: one statement on PostgreSQL, one transaction on MySQL
    assert.equal((source.match(/DELETE\s+FROM/gi) || []).length, 0);
    assert.equal((source.match(/deleteIntoTrash\(/g) || []).length, 1);
    const made = setup({ rowCount: 1, rows: [{ id: 5 }] }, { rowCount: 0, rows: [] });
    assert.equal(await made.store.deleteDegreeCourse('5'), true);
    const sql = made.queries[0].sql;
    for (const table of ['portal_users', 'portal_representative_requests', 'portal_representative_submissions', 'portal_resource_scopes']) assert.match(sql, new RegExp(`NOT EXISTS \\(SELECT 1 FROM ${table} `), table);
    assert.deepEqual(made.queries[0].params, [5]);
    assert.equal(await made.store.deleteDegreeCourse(6), false, 'in use: nothing deleted');
    assert.equal(await made.store.deleteDegreeCourse('x'), false);
    assert.equal(made.queries.length, 2, 'a bad id never reached the database');
    assert.equal(made.memoCleared(), 2);
});

// ---------------------------------------------------------------- the real store

test('the real portal store offers the seven functions', { skip: NO_PG }, () => {
    const real = createPortalStore({ PoolClass: class { } });
    for (const name of ['getDegreeCourseRows', 'getAllDegreeCourseRows', 'getDegreeCourses', 'addDegreeCourse', 'updateDegreeCourse', 'setDegreeCourseActive', 'deleteDegreeCourse']) {
        assert.equal(typeof real[name], 'function', name);
    }
    assert.match(read('lib/portal-store.js'), /from '\.\/degree-course-store\.js'/);
});

test('a department that still has degree courses cannot be deleted (answer false), because the table keeps them with ON DELETE RESTRICT', () => {
    const admin = read('lib/organization-admin-store.js');
    assert.match(flat(admin), /NOT EXISTS \(SELECT 1 FROM portal_degree_courses AS course WHERE course\.department_id = department\.id\)/);
    assert.match(read('supabase/schema.sql'), /portal_degree_courses[\s\S]*?department_id BIGINT NOT NULL REFERENCES public\.portal_departments\(id\) ON DELETE RESTRICT/);
});

// ---------------------------------------------------------------- the schema text (both files say the same)

test('the table is in lib/platform-schema.js and supabase/schema.sql with the same shape, IF NOT EXISTS, checks and a unique name per department', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        const text = flat(read(file));
        assert.match(text, /CREATE TABLE IF NOT EXISTS public\.portal_degree_courses \(/, file);
        assert.match(text, /department_id BIGINT NOT NULL REFERENCES public\.portal_departments\(id\) ON DELETE RESTRICT/, file);
        assert.match(text, /name TEXT NOT NULL CHECK \(char_length\(BTRIM\(name\)\) BETWEEN 2 AND 120\)/, file);
        assert.match(text, /code TEXT CHECK \(code IS NULL OR char_length\(code\) <= 24\)/, file);
        assert.match(text, /duration_years SMALLINT CHECK \(duration_years BETWEEN 1 AND 6\)/, file);
        assert.match(text, /active BOOLEAN NOT NULL DEFAULT TRUE/, file);
        assert.match(text, /CREATE UNIQUE INDEX IF NOT EXISTS portal_degree_courses_department_name_unique ON public\.portal_degree_courses \(department_id, LOWER\(REGEXP_REPLACE\(BTRIM\(name\), '\[\[:space:\]\]\+', ' ', 'g'\)\)\)/, file);
    }
    assert.match(read('supabase/schema.sql'), /ALTER TABLE public\.portal_degree_courses\s+ENABLE ROW LEVEL SECURITY/);
    assert.match(read('lib/platform-schema.js'), /'portal_representative_messages', 'portal_degree_courses'/, 'Row Level Security list');
});

test('the schema version was raised in both places, so a database that is already prepared runs the new statements once', () => {
    assert.match(read('lib/platform-schema.js'), /const PLATFORM_SCHEMA_VERSION = 'platform-schema-v41';/);
    assert.match(read('supabase/schema.sql'), /VALUES \('platform-schema-v40'\) ON CONFLICT DO NOTHING/);
    assert.doesNotMatch(read('supabase/schema.sql'), /platform-schema-v16/);
});

test('a student, a representative request and a representative submission can name a degree course (all optional); DEG-06 period columns added', () => {
    const sql = read('supabase/schema.sql');
    for (const table of ['portal_users', 'portal_representative_requests', 'portal_representative_submissions']) {
        assert.match(sql, new RegExp(`ALTER TABLE public\\.${table}\\s+ADD COLUMN IF NOT EXISTS degree_course_id BIGINT REFERENCES public\\.portal_degree_courses\\(id\\) ON DELETE RESTRICT;`), table);
    }
    assert.match(sql, /study_year/);
    assert.match(sql, /ALTER COLUMN semester DROP NOT NULL/);
});

// ---------------------------------------------------------------- DEG-03: the two categories

test('Degree handbook and Timetable are added as ordinary categories, in both schema files, without touching the six existing ones', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        const text = flat(read(file));
        assert.match(text, /\('degreeHandbook', 'Degree handbook', '▨', 70\)/, file);
        assert.match(text, /\('timetable', 'Timetable', '◷', 80\)/, file);
        assert.match(text, /SELECT seed\.slug, seed\.label, seed\.icon, seed\.sort_order, FALSE FROM \(VALUES/, file + ': not system categories');
        assert.match(text, /WHERE NOT EXISTS \( SELECT 1 FROM public\.portal_resource_categories AS existing WHERE LOWER\(existing\.label\) = LOWER\(seed\.label\) \) AND NOT EXISTS \(SELECT 1 FROM public\.portal_removed_categories AS removed WHERE removed\.slug = seed\.slug\) ON CONFLICT \(slug\) DO NOTHING/, file + ': a deleted category does not come back');
        assert.match(text, /SELECT seed\.slug, seed\.label, seed\.icon, seed\.sort_order, TRUE FROM \(VALUES/, file + ': the six built-in ones');
        for (const old of ["('lectureVideo', 'Lecture videos', '▶', 10)", "('pastPaper', 'Past papers', '▤', 20)",
            "('lecturePresenNote', 'Lecture notes', '▧', 30)", "('shortNote', 'Short notes', '▤', 40)",
            "('studentHandbook', 'Student handbook', '▣', 50)", "('otherDocuments', 'Other documents', '▥', 60)"]) {
            assert.ok(text.includes(old), `${file} keeps ${old}`);
        }
    }
});

test('the new categories sort after the six old ones and are ordinary categories; every category can be hidden or deleted now', () => {
    const text = flat(read('lib/platform-schema.js'));
    assert.match(text, /\('degreeHandbook', 'Degree handbook', '▨', 70\)/);
    assert.match(text, /seed\.sort_order, FALSE FROM/);
    // Built-in categories are no longer protected from hiding or deleting (the seed remembers a deletion instead).
    assert.doesNotMatch(read('lib/resource-meta-store.js'), /system_category = FALSE/);
});

test('the student page has a proper heading for both new categories', () => {
    const page = read('pages/account.jsx');
    assert.match(page, /degreeHandbook: '<h2>Degree handbook<\/h2>/);
    assert.match(page, /timetable: '<h2>Timetable<\/h2>/);
});

test('the legacy Redis import and its list of categories are unchanged', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /\['lectureVideo', 'pastPaper', 'lecturePresenNote', 'shortNote', 'studentHandbook', 'otherDocuments'\]\.includes\(category\)/);
});
