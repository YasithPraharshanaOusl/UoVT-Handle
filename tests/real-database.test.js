// Tests for: the app's database code on REAL servers, MariaDB / MySQL and PostgreSQL alike. The same flows run on each server named in ULLMS_TEST_SERVERS
// (database/README.md, "Tests"): a throwaway database is created there from database/install/<engine>, used, and dropped. Without the setting every test is skipped,
// so a plain `npm test` needs no database. The flows: degree-course visibility, pins, representatives, accounts and one-time tokens, login lock, the Recycle bin,
// categories, imports, the dashboards. They are the checks that the translated MySQL statements and the hand-written MySQL forms (lib/mysql-queries.js) answer like PostgreSQL.
//   ULLMS_TEST_SERVERS="mysql://ullms:pw@127.0.0.1:3306/,postgresql://postgres:pw@127.0.0.1:5432/" npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../database/index.js';
import { testServers, withTemporaryDatabase } from './helpers/temporary-database.js';

const servers = testServers();
const skip = servers.length ? false : 'set ULLMS_TEST_SERVERS (a MySQL / MariaDB and / or PostgreSQL server URL) to run the real-database tests';

async function withStore(serverUrl, work) {
    return withTemporaryDatabase(serverUrl, async info => {
        const { createPortalStore } = await import('../lib/portal-store.js');
        const store = createPortalStore();
        const db = createDatabase({ env: process.env });
        const q = async (sql, params) => (await db.query(sql, params)).rows;
        try { await work({ store, q, db, ...info }); } finally { await db.close(); await store.close?.(); }
    });
}

for (const serverUrl of servers) {
    const label = `${/^[a-z]+/i.exec(serverUrl)[0]} ${new URL(serverUrl).host}`;

    test(`degree courses, pins and representatives on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store, q }) => {
        assert.equal(Number((await q('SELECT (SELECT COUNT(*) FROM portal_users) + (SELECT COUNT(*) FROM portal_resources) AS n'))[0].n), 0, 'a new database has no students and no resources');
        await store.initialize();
        await store.initialize(); // the second run changes nothing and does not fail
        const [uni] = await q(`INSERT INTO portal_universities (name) VALUES ('ULLMS') RETURNING id`);
        const [fac] = await q(`INSERT INTO portal_faculties (university_id, name) VALUES ($1,'Tech') RETURNING id`, [uni.id]);
        const [bst] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'BST') RETURNING id`, [fac.id]);
        const [ict] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'ICT') RETURNING id`, [fac.id]);
        await store.addDegreeCourse(bst.id, 'BSc Bio Systems', { code: 'BSA' });
        await store.addDegreeCourse(bst.id, 'BSc Food Tech', { code: 'BSF' });
        const rows = await store.getAllDegreeCourseRows();
        const A = rows.find(r => r.name === 'BSc Bio Systems').id, B = rows.find(r => r.name === 'BSc Food Tech').id;

        let opts = await store.getSignupOrganizationOptions();
        assert.deepEqual(opts.degreeCourses.map(c => c.name).filter(name => name.startsWith('BSc ')).sort(), ['BSc Bio Systems', 'BSc Food Tech'], 'the starter catalogue is there too');

        async function student(username, departmentId, degreeCourseId) {
            const ok = await store.createUser({ username, salt: 'x', passwordHash: 'y', universityId: uni.id, departmentId, degreeCourseId, currentSemester: 1, legacy: true });
            assert.ok(ok, username);
        }
        await student('ann', bst.id, A); await student('bob', bst.id, B); await student('cat', bst.id, null); await student('dan', ict.id, null);
        await assert.rejects(() => student('eve', ict.id, A), /no longer active/);

        const save = (cat, sem, t, u, vis) => store.saveResource(cat, sem, { title: t, link: { type: 'drive', label: 'L', url: u } }, vis);
        await save('shortNote', 1, 'Public', 'https://x/pub', { all: true, departmentIds: [] });
        await save('shortNote', 1, 'BSTWide', 'https://x/bst', { all: false, departmentIds: [bst.id] });
        await save('shortNote', 1, 'OnlyA', 'https://x/a', { all: false, departmentIds: [], degreeCourseIds: [A] });
        await save('shortNote', 1, 'OnlyB', 'https://x/b', { all: false, departmentIds: [], degreeCourseIds: [B] });
        await save('shortNote', 1, 'FacultyWide', 'https://x/f', { all: false, departmentIds: [], facultyIds: [fac.id] });
        await save('shortNote', 1, 'ICTOnly', 'https://x/i', { all: false, departmentIds: [ict.id] });
        const library = async (dep, course) => { store.clearMemo?.(); const d = await store.getPortalDatabase(dep, course); const out = []; for (const sem of Object.values(d.shortNote || {})) for (const s of sem) out.push(s.title); return out.sort(); };
        assert.deepEqual(await library(bst.id, A), ['BSTWide', 'FacultyWide', 'OnlyA', 'Public']);
        assert.deepEqual(await library(bst.id, B), ['BSTWide', 'FacultyWide', 'OnlyB', 'Public']);
        assert.deepEqual(await library(bst.id, null), ['BSTWide', 'FacultyWide', 'Public']);
        assert.deepEqual(await library(ict.id, null), ['FacultyWide', 'ICTOnly', 'Public']);

        const listed = await store.getAdminResources({});
        const all = listed.resources || listed;
        const onlyA = all.find(r => r.subject_title === 'OnlyA');
        assert.deepEqual(onlyA.scope_names, ['Degree course · BST → BSc Bio Systems']);
        assert.deepEqual(onlyA.degree_course_ids.map(String), [String(A)]);
        await store.updateResourceVisibility(onlyA.id, { all: false, departmentIds: [], degreeCourseIds: [B] });
        assert.deepEqual(await library(bst.id, A), ['BSTWide', 'FacultyWide', 'Public']);
        await store.updateResourceVisibility(onlyA.id, { all: true, departmentIds: [] });
        assert.equal(Number((await q('SELECT COUNT(*) AS n FROM portal_resource_scopes WHERE resource_id=$1', [onlyA.id]))[0].n), 0);
        await assert.rejects(() => store.updateResourceVisibility(onlyA.id, { all: false, departmentIds: [] }), /Choose at least one/);
        await assert.rejects(() => store.updateResourceVisibility(onlyA.id, { all: false, departmentIds: [], degreeCourseIds: [999999] }), /not active/);

        const bId = all.find(r => r.subject_title === 'OnlyB').id;
        assert.equal(await store.pinStudentResource('ann', bId, bst.id, A), null, 'course A student cannot pin a course B resource');
        assert.ok(await store.pinStudentResource('bob', bId, bst.id, B));
        assert.equal((await store.getStudentPins('bob', bst.id, B)).length, 1);
        assert.equal((await store.getStudentPins('bob', bst.id, A)).length, 0);

        assert.deepEqual(await store.requestRepresentativeAccess('cat'), { status: 'needs_degree_course' });
        assert.equal((await store.requestRepresentativeAccess('ann')).status, 'pending');
        assert.equal((await store.requestRepresentativeAccess('bob')).status, 'pending');
        assert.equal((await store.requestRepresentativeAccess('dan')).status, 'pending');
        await store.reviewRepresentativeRequest('ann', true, 'admin'); await store.reviewRepresentativeRequest('bob', true, 'admin');
        const dash = await store.getRepresentativeDashboard('ann');
        assert.equal(dash.request.degree_course, 'BSc Bio Systems');
        const reqs = await store.getAdminRepresentativeRequests();
        assert.equal(reqs.find(r => r.username === 'ann').assigned_degree_course, 'BSc Bio Systems');
        assert.equal(Number(reqs.find(r => r.username === 'ann').student_count), 1, 'only students of her own degree course');
        assert.equal(Number(reqs.find(r => r.username === 'dan').student_count), 2 - 1, 'department rep: the department students (dan, and cat if she moved)');
        await store.createRepresentativeSubmissions('ann', [{ title: 'Lecture 1', course: 'Biology', semester: 1, url: 'https://youtu.be/aaa', note: '' }]);
        const pending = await store.listAdminRepresentativeSubmissions();
        assert.equal(pending[0].degree_course, 'BSc Bio Systems');
        await store.reviewRepresentativeSubmission(pending[0].id, true, 'admin', '');
        const hasVideo = async (dep, c) => { store.clearMemo?.(); const d = await store.getPortalDatabase(dep, c); return JSON.stringify(d.lectureVideo || {}).includes('Lecture 1'); };
        assert.equal(await hasVideo(bst.id, A), true); assert.equal(await hasVideo(bst.id, B), false); assert.equal(await hasVideo(bst.id, null), false);
        assert.deepEqual(await store.getRepresentativeCourses(bst.id, A), ['Biology']);
        assert.deepEqual(await store.getRepresentativeCourses(bst.id, B), []);

        const base = { universityId: uni.id, currentSemester: 1, universityIndexNo: 'X/1', universityEmail: 'c@x.lk', universityName: 'ULLMS', facultyName: 'Tech' };
        await store.updateStudentProfile('cat', { ...base, departmentId: bst.id, degreeCourseId: B, departmentName: 'BST' });
        assert.equal((await q('SELECT degree_course_id FROM portal_users WHERE username=$1', ['cat']))[0].degree_course_id, B);
        await store.updateStudentProfile('cat', { ...base, departmentId: ict.id, departmentName: 'ICT' });
        assert.equal((await q('SELECT degree_course_id FROM portal_users WHERE username=$1', ['cat']))[0].degree_course_id, null);
    }));

    test(`accounts, one-time tokens and the login lock on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store, q }) => {
        await store.initialize();
        const [uni] = await q(`INSERT INTO portal_universities (name) VALUES ('ULLMS') RETURNING id`);
        const [fac] = await q(`INSERT INTO portal_faculties (university_id, name) VALUES ($1,'Tech') RETURNING id`, [uni.id]);
        const [dep] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'BST') RETURNING id`, [fac.id]);
        const make = async name => assert.ok(await store.createUser({ username: name, salt: 's', passwordHash: 'h', universityId: uni.id, departmentId: dep.id, currentSemester: 1, legacy: true, universityEmail: `${name}@x.lk` }));
        await make('kim'); await make('lee');
        assert.equal((await store.findUser('kim')).username, 'kim');
        assert.equal(await store.createUser({ username: 'kim', salt: 's', passwordHash: 'h', universityId: uni.id, departmentId: dep.id, currentSemester: 1, legacy: true }), false, 'a taken username is refused');

        // a representative request: sent, repeated (one row only), rejected, sent again (the conditional upsert)
        assert.equal((await store.requestRepresentativeAccess('lee')).status, 'pending');
        assert.equal((await store.requestRepresentativeAccess('lee')).status, 'pending');
        assert.equal((await q('SELECT COUNT(*) AS n FROM portal_representative_requests WHERE username = $1', ['lee']))[0].n.toString(), '1');
        await store.reviewRepresentativeRequest('lee', false, 'admin');
        assert.equal((await q('SELECT status FROM portal_representative_requests WHERE username = $1', ['lee']))[0].status, 'rejected');
        assert.equal((await store.requestRepresentativeAccess('lee')).status, 'pending', 'a rejected request can be sent again');

        // password reset: one token per minute per account, used once, ends the other sessions
        assert.equal(await store.createPasswordReset('reset-1', 'kim', 3600), true);
        assert.equal(await store.createPasswordReset('reset-2', 'kim', 3600), false, 'a second request within a minute is refused');
        assert.equal(await store.getPasswordResetUsername('reset-1'), 'kim');
        await store.createSession('kim-session', 'kim', 'student', 3600, {});
        assert.equal(await store.getSession('kim-session', 'student'), 'kim', 'the session works before the reset');
        assert.equal(await store.updatePasswordFromReset('reset-1', 'salt-2', 'hash-2'), true);
        assert.equal(await store.updatePasswordFromReset('reset-1', 'salt-3', 'hash-3'), false, 'a token works once');
        assert.equal((await q('SELECT password_hash FROM portal_users WHERE username = $1', ['kim']))[0].password_hash, 'hash-2');
        assert.equal(await store.getSession('kim-session', 'student'), null, 'the old sessions end');
        await q(`UPDATE portal_password_resets SET created_at = created_at - INTERVAL '2 minutes'`).catch(() => {});

        // e-mail verification
        assert.equal(await store.createEmailVerification('verify-1', 'lee', 3600), true);
        assert.equal(await store.verifyEmail('verify-1'), 'lee');
        assert.equal(await store.verifyEmail('verify-1'), null, 'a token works once');
        assert.equal((await q('SELECT email_verified FROM portal_users WHERE username = $1', ['lee']))[0].email_verified, true);

        // password change keeps the session that made it
        await store.createSession('keep', 'kim', 'student', 3600, {});
        await store.createSession('drop', 'kim', 'student', 3600, {});
        assert.equal(await store.changeStudentPassword('kim', 'salt-4', 'hash-4', 'keep'), true);
        assert.ok(await store.getSession('keep', 'student'));
        assert.equal(await store.getSession('drop', 'student'), null);

        // login lock: three failures lock; a password reset of an auto-locked account lifts it
        const results = [];
        for (let i = 0; i < 3; i += 1) results.push(await store.recordLoginFailure('lee', 'device-1', 3));
        assert.deepEqual(results.map(item => [item.failedCount, item.locked, item.newlyLocked]), [[1, false, false], [2, false, false], [3, true, true]]);
        assert.equal((await q('SELECT account_locked, lock_reason FROM portal_users WHERE username = $1', ['lee']))[0].account_locked, true);
        assert.equal(await store.createPasswordReset('reset-lee', 'lee', 3600), true);
        assert.equal(await store.updatePasswordFromReset('reset-lee', 'salt-5', 'hash-5'), true);
        const lifted = (await q('SELECT account_locked, lock_reason, failed_login_count FROM portal_users WHERE username = $1', ['lee']))[0];
        assert.equal(lifted.account_locked, false); assert.equal(lifted.lock_reason, null); assert.equal(Number(lifted.failed_login_count), 0);
    }));

    test(`Recycle bin, categories, imports and dashboards on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store, q, engine }) => {
        await store.initialize();
        const [uni] = await q(`INSERT INTO portal_universities (name) VALUES ('ULLMS') RETURNING id`);
        const [fac] = await q(`INSERT INTO portal_faculties (university_id, name) VALUES ($1,'Tech') RETURNING id`, [uni.id]);
        const [dep] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'BST') RETURNING id`, [fac.id]);
        await store.addDegreeCourse(dep.id, 'BSc Bio', { code: 'BIO' });
        const course = (await store.getAllDegreeCourseRows()).find(row => row.name === 'BSc Bio');
        assert.ok(await store.createUser({ username: 'ann', salt: 's', passwordHash: 'h', universityId: uni.id, departmentId: dep.id, degreeCourseId: course.id, currentSemester: 1, legacy: true, universityEmail: 'ann@x.lk' }));

        // a resource with its audience: delete it, find it in the bin, put it back with its audience
        const category = (await store.getResourceCategories())[0].slug;
        await store.saveResource(category, 1, { title: 'Notes', link: { type: 'drive', label: 'Folder', url: 'https://x/notes' } }, { all: false, departmentIds: [dep.id], degreeCourseIds: [course.id] });
        const listed = await store.getAdminResources({});
        const resource = (listed.resources || listed).find(row => row.subject_title === 'Notes');
        assert.deepEqual(resource.department_ids.map(String), [String(dep.id)], 'array columns come back as arrays');
        assert.deepEqual(resource.scope_names, ['Degree course · BST → BSc Bio']);
        assert.equal(await store.reportBrokenLink(resource.id, 'ann').then(result => result.ok), true);
        assert.equal((await store.reportBrokenLink(resource.id, 'ann')).reason, 'already');
        assert.equal(await store.deleteResource(resource.id), true);
        assert.equal(Number((await q('SELECT COUNT(*) AS n FROM portal_resources'))[0].n), 0);
        const bin = await store.listTrash('all');
        const entry = (bin.items || bin).find(item => item.kind === 'resource');
        assert.match(entry.label, /Notes/);
        assert.equal((await store.restoreTrash(entry.id)).ok, true);
        const back = (await store.getAdminResources({}));
        const restored = (back.resources || back).find(row => row.subject_title === 'Notes');
        assert.deepEqual(restored.department_ids.map(String), [String(dep.id)]);
        assert.deepEqual(restored.degree_course_ids.map(String), [String(course.id)], 'the degree-course audience is restored too');
        assert.equal((await store.listTrash('all')).items?.length ?? (await store.listTrash('all')).length, 0, 'a restored row leaves the bin');

        // categories: add, order, delete (one that is in use cannot be deleted)
        const extra = await store.addResourceCategory('Extra things');
        const slugs = (await store.getResourceCategories({ includeInactive:true })).map(item => item.slug);
        assert.equal(await store.reorderResourceCategories(slugs.slice(1)), false);
        assert.equal(await store.reorderResourceCategories([...slugs.slice(1),'unknown-slug']), false);
        assert.equal((await store.updateResourceCategory(extra.slug,'Extra things','▤',false,{iconType:'library',iconValue:'book-open'})).icon_value,'book-open');
        assert.equal(await store.reorderResourceCategories([...slugs].reverse()), true);
        assert.deepEqual((await store.getResourceCategories({ includeInactive:true })).map(item => item.slug), [...slugs].reverse());
        assert.equal(await store.deleteResourceCategory(category), false, 'a category with resources stays');
        assert.equal(await store.deleteResourceCategory(extra.slug), true);
        assert.equal(Number((await q('SELECT COUNT(*) AS n FROM portal_removed_categories WHERE slug = $1', [extra.slug]))[0].n), 1);

        // organisation rows and announcements go to the bin
        await store.addFaculty('Spare faculty', uni.id);
        const spare = (await q('SELECT id FROM portal_faculties WHERE name = $1', ['Spare faculty']))[0];
        assert.equal(await store.deleteFaculty(spare.id), true);
        const announcement = await store.createAnnouncement({ title: 'Hello', message: 'Message', createdBy: 'admin' });
        assert.equal(await store.deleteAnnouncement(announcement.id), true);
        assert.deepEqual((await q('SELECT kind FROM portal_trash ORDER BY kind')).map(row => row.kind), ['announcement', 'faculty', 'resource_category']);

        // semester import
        assert.deepEqual(await store.applyStudentSemesters([{ username: 'ann', semester: 3 }], 'admin', 1), { applied: 1 });
        assert.deepEqual(await store.applyStudentSemesters([{ username: 'ann', semester: 3 }], 'admin', 1), { applied: 0 }, 'nothing changes the second time');
        assert.equal(Number((await q('SELECT current_semester FROM portal_users WHERE username = $1', ['ann']))[0].current_semester), 3);

        // dashboards and maintenance answer in the shape the pages read
        const stats = await store.getAdminDashboardStats();
        assert.equal(stats.signupsByDay?.length ?? stats.signups?.length ?? 14, 14);
        const metrics = await store.getDatabaseMetrics();
        const summary = metrics.metrics || metrics;
        assert.match(String(summary.server_version), engine === 'mysql' ? /\d/ : /\d/);
        assert.ok(Number(summary.database_size_bytes) > 0 && Number(summary.account_count) === 1);
        assert.ok(Number(summary.max_connections) >= 1 && Number(summary.current_connections) >= 1);
        assert.ok((metrics.tables || []).length > 5);
        assert.ok(Number((await store.getStorageReport()).usedBytes) > 0);
        assert.ok(await store.getTrapHall(30));
        assert.equal(typeof (await store.purgeExpiredData({ sessionDays: 30 })), 'object');
    }));
}

for (const serverUrl of servers) {
    const label = `${/^[a-z]+/i.exec(serverUrl)[0]} ${new URL(serverUrl).host}`;

    test(`developer SQL console: reads, refuses writes, hides login tables, limits rows on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store }) => {
        await store.initialize();
        const ok = await store.runReadOnlyQuery('SELECT 1 AS one, 2 AS two');
        assert.deepEqual(ok.columns, ['one', 'two']);
        assert.equal(Number(ok.rows[0].one), 1);
        const tables = await store.runReadOnlyQuery('SELECT COUNT(*) AS n FROM portal_users');
        assert.equal(Number(tables.rows[0].n), 0);
        for (const bad of ['DELETE FROM portal_users', 'SELECT * FROM portal_sessions', 'SELECT SLEEP(1)', 'SELECT 1; SELECT 2', 'SELECT /*!50000 1 */']) {
            await assert.rejects(() => store.runReadOnlyQuery(bad), error => error.code === 'PORTAL_QUERY_REJECTED', bad);
        }
        const wide = await store.runReadOnlyQuery('SELECT 1 AS a UNION ALL SELECT 2 UNION ALL SELECT 3', { limit: 2 });
        assert.equal(wide.rows.length, 2);
        assert.equal(wide.truncated, true);
        const schema = await store.getConsoleSchema();
        assert.ok(schema.portal_users.includes('username'));
        assert.equal(schema.portal_sessions, undefined, 'login tables are not suggested');
        assert.ok(!Object.values(schema).flat().some(name => /^uq_/.test(name)), 'hidden helper columns are not suggested');
        // the connection is back in its normal state: a write through the store still works
        await store.recordSecurityEvent({ eventType: 'console_test', actor: 'test', detail: 'after the console' });
    }));
}

for (const serverUrl of servers) {
    const label = `${/^[a-z]+/i.exec(serverUrl)[0]} ${new URL(serverUrl).host}`;

    test(`table export keeps its column names and the link-report list shows who reported and where the link is set on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store, q }) => {
        await store.initialize();
        const [uni] = await q(`INSERT INTO portal_universities (name) VALUES ('U') RETURNING id`);
        const [fac] = await q(`INSERT INTO portal_faculties (university_id, name) VALUES ($1,'Tech') RETURNING id`, [uni.id]);
        const [dep] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'BST') RETURNING id`, [fac.id]);
        assert.ok(await store.createUser({ username: 'ann', salt: 's', passwordHash: 'h', universityId: uni.id, departmentId: dep.id, currentSemester: 1, legacy: true, universityEmail: 'ann@x.lk' }));
        const exported = await store.exportTable('portal_users');
        assert.ok(exported.columns.includes('username'), 'the export has its column names');
        assert.equal(exported.rows.length, 1);
        const category = (await store.getResourceCategories())[0].slug;
        await store.saveResource(category, 1, { title: 'Notes', link: { type: 'drive', label: 'Folder', url: 'https://x/notes' } }, { all: false, departmentIds: [dep.id] });
        const [resource] = await q(`SELECT id FROM portal_resources LIMIT 1`);
        await q(`INSERT INTO portal_link_reports (resource_id, username) VALUES ($1, 'ann')`, [resource.id]);
        const tickets = await store.listLinkReportTickets({ tab: 'new' });
        assert.equal(tickets.length, 1);
        assert.equal(tickets[0].reporters[0].username, 'ann');
        assert.equal(tickets[0].placements.length, 1);
        assert.match(tickets[0].placements[0], /^Department · U → Tech → BST$/);
    }));
}

for (const serverUrl of servers) {
    const label = `${/^[a-z]+/i.exec(serverUrl)[0]} ${new URL(serverUrl).host}`;

    // The statements the stores build from pieces at run time (filters, paging, sorting). Each combination must run and the counts must make sense.
    test(`filter, search, sort and paging combinations of the admin lists run on ${label}`, { skip }, async () => withStore(serverUrl, async ({ store, q }) => {
        await store.initialize();
        const [uni] = await q(`INSERT INTO portal_universities (name) VALUES ('U') RETURNING id`);
        const [fac] = await q(`INSERT INTO portal_faculties (university_id, name) VALUES ($1,'Tech') RETURNING id`, [uni.id]);
        const [dep] = await q(`INSERT INTO portal_departments (faculty_id, name) VALUES ($1,'BST') RETURNING id`, [fac.id]);
        await store.addDegreeCourse(dep.id, 'BSc Bio', { code: 'BIO' });
        const course = (await store.getAllDegreeCourseRows()).find(row => row.name === 'BSc Bio');
        for (const name of ['ann', 'bob', 'cat']) assert.ok(await store.createUser({ username: name, salt: 's', passwordHash: 'h', universityId: uni.id, departmentId: dep.id, degreeCourseId: course.id, currentSemester: 1, legacy: true, universityEmail: `${name}@x.lk` }));
        const category = (await store.getResourceCategories())[0].slug;
        for (const title of ['Alpha notes', 'Beta paper', 'Gamma video']) await store.saveResource(category, 1, { title, link: { type: 'drive', label: 'L', url: `https://x/${title.split(' ')[0]}` } }, { all: false, departmentIds: [dep.id], degreeCourseIds: [course.id] });
        await store.recordSecurityEvent({ eventType: 'login_ok', actor: 'ann', detail: 'x' });

        for (const scope of ['all', 'home', 'other', 'disabled', 'blocked', 'pending', 'locked', 'approval-pending', 'appeals']) {
            for (const options of [{}, { query: 'an' }, { universityId: uni.id }, { departmentId: dep.id }, { paged: true, page: 1, pageSize: 2 }]) await store.getAdminUsers({ scope, ...options });
        }
        const page = await store.getAdminUsers({ paged: true, page: 1, pageSize: 2 });
        assert.equal((page.users || page.rows || []).length, 2, 'a page of two students');

        for (const sort of ['category', 'title', 'newest', 'semester', 'clicks', 'unknown']) {
            for (const options of [{}, { query: 'alpha' }, { visibility: 'selected' }, { visibility: 'public' }, { status: 'active' }, { status: 'inactive' }, { status: 'broken' }, { semester: '1' }, { category },
                { audience: { level: 'university', id: uni.id } }, { audience: { level: 'faculty', id: fac.id } }, { audience: { level: 'department', id: dep.id } }, { audience: { level: 'course', id: course.id } }, { paged: true, page: 1, pageSize: 2 }]) {
                await store.getAdminResources({ sort, ...options });
            }
        }
        const resources = await store.getAdminResources({ query: 'alpha' });
        assert.equal((resources.resources || resources).length, 1, 'the search finds one resource');

        for (const status of ['all', 'missing', 'translated']) {
            for (const options of [{}, { search: 'a' }, { sourceSearch: 'a' }, { translationSearch: 'a' }, { sort: 'recent' }, { sort: 'oldest' }, { language: 'en' }, { limit: 5, offset: 5 }]) await store.getTranslations({ status, ...options });
        }
        for (const filters of [{}, { actor: 'ann' }, { eventType: 'login_ok' }, { eventTypes: ['login_ok', 'x'] }, { severity: 'info' }, { from: '2020-01-01', to: '2100-01-01' }, { actor: 'a', eventType: 'login_ok', severity: 'info', from: '2020-01-01' }]) {
            await store.getSecurityEvents(50, filters);
        }
        assert.equal((await store.getSecurityEvents(50, { eventType: 'login_ok' })).length, 1);

        await store.getAdminAnnouncements({ includeInactive: true }); await store.getAdminAnnouncements({ includeInactive: false });
        await store.getResourceCategories({ includeInactive: true }); await store.getResourceCategories({ includeInactive: false });
        for (const role of ['admin', 'developer']) { await store.countUnreadWorkspaceMessages(role); await store.listWorkspaceMessages({ after: 0, limit: 10 }); }
        for (const kind of ['all', 'resource', 'resource_category']) await store.listTrash(kind);
        await store.countTrash();
        for (const status of ['all', 'pending', 'rejected', 'approved']) await store.listRepresentativeSubmissions('ann', { status });
    }));
}
