// Changing who sees many links at once, on a REAL database (ULLMS_TEST_SERVERS, as in public-resources.db.test.js); skipped without it.
// It runs on every server named there, so PostgreSQL and MariaDB both prove: the rows really change, only the right links change,
// students see the new audience, a refused change leaves everything as it was, and the list of "all N matching" is the list the page shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../database/index.js';
import { testServers, withTemporaryDatabase } from './helpers/temporary-database.js';
import { AudienceChangeError, readChange } from '../lib/resource-audience-change.js';

const servers = testServers();
const flag = value => value === true || value === 1 || value === '1' || value === 't' || value === 'true';

for (const serverUrl of servers.length ? servers : ['']) {
    test(`change who sees many links at once ${serverUrl.split(':')[0]}`, { skip: !serverUrl && 'set ULLMS_TEST_SERVERS' }, async () => withTemporaryDatabase(serverUrl, async () => {
        const { createPortalStore } = await import('../lib/portal-store.js');
        const store = createPortalStore();
        const db = createDatabase({ env: process.env });
        try {
            await store.initialize();
            const first = async (sql, params) => (await db.query(sql, params)).rows[0];
            const rows = async (sql, params) => (await db.query(sql, params)).rows;

            // ---- a small organisation: two universities, Mathematics (two degrees) and Statistics (one), and a department of the other university ----
            const uniA = (await first('INSERT INTO portal_universities (name) VALUES ($1) RETURNING id', ['Test A'])).id;
            const uniB = (await first('INSERT INTO portal_universities (name) VALUES ($1) RETURNING id', ['Test B'])).id;
            const facA = (await first('INSERT INTO portal_faculties (university_id, name) VALUES ($1, $2) RETURNING id', [uniA, 'Science'])).id;
            const facB = (await first('INSERT INTO portal_faculties (university_id, name) VALUES ($1, $2) RETURNING id', [uniB, 'Arts'])).id;
            const maths = (await first('INSERT INTO portal_departments (faculty_id, name) VALUES ($1, $2) RETURNING id', [facA, 'Mathematics'])).id;
            const stats = (await first('INSERT INTO portal_departments (faculty_id, name) VALUES ($1, $2) RETURNING id', [facA, 'Statistics'])).id;
            const arts = (await first('INSERT INTO portal_departments (faculty_id, name) VALUES ($1, $2) RETURNING id', [facB, 'Languages'])).id;
            await store.addDegreeCourse(maths, 'BSc Pure Maths', { code: 'PM' });
            await store.addDegreeCourse(maths, 'BSc Applied Maths', { code: 'AM' });
            const course = async name => (await store.getAllDegreeCourseRows()).find(row => row.name === name).id;
            const pure = await course('BSc Pure Maths');
            const applied = await course('BSc Applied Maths');

            // ---- the links ----
            const save = (title, visibility) => store.saveResource('shortNote', 1, { title, link: { type: 'drive', label: 'L', url: `https://x.example/${encodeURIComponent(title)}` } }, { departmentIds: [], all: false, ...visibility });
            await save('dept-only', { departmentIds: [maths] });
            await save('two-depts', { departmentIds: [maths, stats] });
            await save('pure-only', { degreeCourseIds: [pure] });
            await save('everyone', { all: true });
            await save('admin-only', { adminOnly: true });
            await save('faculty', { facultyIds: [facA] });
            await save('university', { universityIds: [uniA] });
            await save('stats-only', { departmentIds: [stats] });
            await save('dept-and-applied', { departmentIds: [maths], degreeCourseIds: [applied] });
            const ids = {};
            for (const row of await rows('SELECT id, subject_title FROM portal_resources')) ids[row.subject_title] = Number(row.id);
            const all = Object.values(ids);

            const audience = async title => {
                const row = await first('SELECT visible_to_all_departments AS everyone, admin_only FROM portal_resources WHERE id = $1', [ids[title]]);
                const departments = (await rows('SELECT department_id FROM portal_resource_departments WHERE resource_id = $1', [ids[title]])).map(item => `d${item.department_id}`);
                const scopes = (await rows('SELECT university_id, faculty_id, degree_course_id FROM portal_resource_scopes WHERE resource_id = $1', [ids[title]]))
                    .map(item => item.degree_course_id ? `c${item.degree_course_id}` : item.faculty_id ? `f${item.faculty_id}` : `u${item.university_id}`);
                return { mode: flag(row.admin_only) ? 'admin' : flag(row.everyone) ? 'public' : 'selected', places: [...departments, ...scopes].sort() };
            };
            // what a student of this department (and degree) finds in the library; the store's cache is NOT cleared by hand: a change must clear it itself
            const library = async (department, degree) => {
                const found = [];
                for (const semester of Object.values((await store.getPortalDatabase(department, degree)).shortNote || {})) for (const item of semester) found.push(item.title);
                return found.sort();
            };
            const ask = body => { const read = readChange(body); assert.ok(read.ok, read.error); return read.change; };

            // before: a student of Mathematics who follows Pure Maths sees the department's links
            assert.deepEqual(await library(maths, pure), ['dept-and-applied', 'dept-only', 'everyone', 'faculty', 'pure-only', 'two-depts', 'university']);
            assert.deepEqual(await library(maths, null), ['dept-and-applied', 'dept-only', 'everyone', 'faculty', 'two-depts', 'university']);

            // ================= MOVE: the department's links go to the degree (the change this was built for) =================
            const move = ask({ change: 'move', fromDepartmentIds: [String(maths)], toDegreeCourseIds: [String(pure)] });
            const moved = await store.changeResourceAudience(all, move);
            assert.deepEqual(moved, { changed: 3, same: 0, notSelected: 2, notInFrom: 4, wouldBeEmpty: 0, missing: 0 });
            assert.deepEqual(await audience('dept-only'), { mode: 'selected', places: [`c${pure}`] });
            assert.deepEqual(await audience('two-depts'), { mode: 'selected', places: [`c${pure}`, `d${stats}`].sort() });
            assert.deepEqual(await audience('dept-and-applied'), { mode: 'selected', places: [`c${applied}`, `c${pure}`].sort() }, 'the degree it already had stays, the department is gone, the new degree is added');
            // the others were not touched
            assert.deepEqual(await audience('pure-only'), { mode: 'selected', places: [`c${pure}`] });
            assert.deepEqual(await audience('stats-only'), { mode: 'selected', places: [`d${stats}`] });
            assert.deepEqual(await audience('faculty'), { mode: 'selected', places: [`f${facA}`] });
            assert.deepEqual(await audience('university'), { mode: 'selected', places: [`u${uniA}`] });
            assert.deepEqual(await audience('everyone'), { mode: 'public', places: [] });
            assert.deepEqual(await audience('admin-only'), { mode: 'admin', places: [] });
            // what students see now: Pure Maths students keep their links, Applied Maths students and students without a degree lose the moved ones
            assert.deepEqual(await library(maths, pure), ['dept-and-applied', 'dept-only', 'everyone', 'faculty', 'pure-only', 'two-depts', 'university']);
            assert.deepEqual(await library(maths, applied), ['dept-and-applied', 'everyone', 'faculty', 'university'], 'a student of the other degree no longer sees the Pure Maths links');
            assert.deepEqual(await library(maths, null), ['everyone', 'faculty', 'university']);
            assert.deepEqual(await library(stats, null), ['everyone', 'faculty', 'stats-only', 'two-depts', 'university']);

            // the same move again changes nothing: the links are not set for the department any more
            assert.deepEqual(await store.changeResourceAudience(all, move), { changed: 0, same: 0, notSelected: 2, notInFrom: 7, wouldBeEmpty: 0, missing: 0 });

            // ================= ADD and REMOVE =================
            const addApplied = await store.changeResourceAudience([ids['dept-only'], ids['stats-only'], ids['everyone'], 999999], ask({ change: 'add', toDegreeCourseIds: [String(applied)] }));
            assert.deepEqual(addApplied, { changed: 2, same: 0, notSelected: 1, notInFrom: 0, wouldBeEmpty: 0, missing: 1 }, 'a link that is gone is counted, not an error');
            assert.deepEqual(await audience('dept-only'), { mode: 'selected', places: [`c${applied}`, `c${pure}`].sort() });
            assert.deepEqual(await audience('stats-only'), { mode: 'selected', places: [`c${applied}`, `d${stats}`].sort() });
            assert.equal((await store.changeResourceAudience([ids['dept-only']], ask({ change: 'add', toDegreeCourseIds: [String(applied)] }))).same, 1, 'adding a place it has changes nothing');

            const removeStats = await store.changeResourceAudience([ids['two-depts'], ids['stats-only'], ids['pure-only']], ask({ change: 'remove', fromDepartmentIds: [String(stats)] }));
            assert.deepEqual(removeStats, { changed: 2, same: 0, notSelected: 0, notInFrom: 1, wouldBeEmpty: 0, missing: 0 });
            assert.deepEqual(await audience('two-depts'), { mode: 'selected', places: [`c${pure}`] });
            assert.deepEqual(await audience('stats-only'), { mode: 'selected', places: [`c${applied}`] });
            // a link that would be left with nobody able to see it is kept as it is
            const lastPlace = await store.changeResourceAudience([ids['faculty']], ask({ change: 'remove', fromFacultyIds: [String(facA)] }));
            assert.deepEqual(lastPlace, { changed: 0, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 1, missing: 0 });
            assert.deepEqual(await audience('faculty'), { mode: 'selected', places: [`f${facA}`] });

            // ================= REPLACE: Everyone, Only admin, or places =================
            assert.equal((await store.changeResourceAudience([ids['dept-only'], ids['two-depts']], ask({ change: 'replace', replaceMode: 'public' }))).changed, 2);
            assert.deepEqual(await audience('dept-only'), { mode: 'public', places: [] }, 'the old places are forgotten');
            assert.ok((await library(arts, null)).includes('dept-only'), 'every student, in every university, sees it now');
            assert.equal((await store.changeResourceAudience([ids['dept-only']], ask({ change: 'replace', replaceMode: 'public' }))).same, 1);
            assert.equal((await store.changeResourceAudience([ids['dept-only']], ask({ change: 'replace', replaceMode: 'admin' }))).changed, 1);
            assert.deepEqual(await audience('dept-only'), { mode: 'admin', places: [] });
            assert.ok(!(await library(arts, null)).includes('dept-only') && !(await library(maths, pure)).includes('dept-only'), 'nobody sees an admin-only link');
            const toArts = await store.changeResourceAudience([ids['everyone']], ask({ change: 'replace', replaceMode: 'selected', toFacultyIds: [String(facB)], toUniversityIds: [String(uniB)] }));
            assert.equal(toArts.changed, 1);
            assert.deepEqual(await audience('everyone'), { mode: 'selected', places: [`f${facB}`, `u${uniB}`].sort() });
            assert.ok((await library(arts, null)).includes('everyone') && !(await library(maths, pure)).includes('everyone'));

            // ================= a refused change leaves everything as it was =================
            await store.setDepartmentActive(arts, false);
            const before = await audience('stats-only');
            await assert.rejects(() => store.changeResourceAudience([ids['stats-only']], ask({ change: 'add', toDepartmentIds: [String(arts)] })), error => error instanceof AudienceChangeError && /departments are not active/.test(error.message));
            await assert.rejects(() => store.changeResourceAudience([ids['stats-only']], ask({ change: 'add', toDegreeCourseIds: ['999999'] })), error => error instanceof AudienceChangeError && /degree courses are not active/.test(error.message));
            await assert.rejects(() => store.changeResourceAudience([], ask({ change: 'add', toDepartmentIds: [String(maths)] })), AudienceChangeError);
            assert.deepEqual(await audience('stats-only'), before);
            // taking a switched-off place away is allowed: that is how it is cleaned up
            assert.equal((await store.changeResourceAudience(all, ask({ change: 'remove', fromDepartmentIds: [String(arts)] }))).changed, 0);

            // all or nothing: when the last write fails, the deletes before it are undone too
            await save('atomic-1', { departmentIds: [stats] });
            await save('atomic-2', { departmentIds: [stats] });
            for (const row of await rows(`SELECT id, subject_title FROM portal_resources WHERE subject_title LIKE 'atomic-%'`)) ids[row.subject_title] = Number(row.id);
            const pool = store.getPool();
            const realConnect = pool.connect.bind(pool);
            const undo = [];
            pool.connect = async () => {
                const client = await realConnect();
                // (a pool hands the same client out again, so the fault is taken off again below)
                const own = Object.prototype.hasOwnProperty.call(client, 'query');
                const original = client.query;
                const run = original.bind(client);
                client.query = (sql, params) => (/^\s*INSERT INTO portal_resource_scopes/.test(String(sql)) ? Promise.reject(new Error('the disk is full')) : run(sql, params));
                undo.push(() => { if (own) client.query = original; else delete client.query; });
                return client;
            };
            try {
                await assert.rejects(() => store.changeResourceAudience([ids['atomic-1'], ids['atomic-2']], ask({ change: 'move', fromDepartmentIds: [String(stats)], toDegreeCourseIds: [String(pure)] })), /disk is full/);
            } finally { pool.connect = realConnect; undo.forEach(restore => restore()); }
            assert.deepEqual(await audience('atomic-1'), { mode: 'selected', places: [`d${stats}`] });
            assert.deepEqual(await audience('atomic-2'), { mode: 'selected', places: [`d${stats}`] });
            // and it works once the fault is gone
            assert.equal((await store.changeResourceAudience([ids['atomic-1'], ids['atomic-2']], ask({ change: 'move', fromDepartmentIds: [String(stats)], toDegreeCourseIds: [String(pure)] }))).changed, 2);
            assert.deepEqual(await audience('atomic-2'), { mode: 'selected', places: [`c${pure}`] });

            // ================= "select all N matching": the same links the list shows =================
            const lists = [
                { audience: { level: 'department', id: String(maths) } },
                { audience: { level: 'course', id: String(pure) } },
                { audience: { level: 'faculty', id: String(facA) }, visibility: 'selected' },
                { audience: { level: 'university', id: String(uniA) }, status: 'active' },
                { query: 'only' },
                { visibility: 'public' },
                { category: 'shortNote', semester: '1' },
                {}
            ];
            for (const filter of lists) {
                const shown = (await store.getAdminResources(filter)).map(row => Number(row.id)).sort((a, b) => a - b);
                assert.deepEqual(await store.getAdminResourceIds(filter), shown, JSON.stringify(filter));
            }
            assert.ok((await store.getAdminResourceIds({ audience: { level: 'course', id: String(pure) } })).includes(ids['atomic-2']));
        } finally { await db.close(); await store.close?.(); }
    }));
}
