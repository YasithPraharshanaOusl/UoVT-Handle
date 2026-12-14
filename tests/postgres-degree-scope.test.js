// Tests for: the degree-course rules on a REAL PostgreSQL database: the schema upgrade, who sees a resource, pins,
// one representative per degree course, the student profile. It runs only when ULLMS_TEST_DATABASE_URL points at an EMPTY
// throwaway database that already has supabase/schema.sql applied (it adds rows, so never point it at real data):
//   createdb ullms_test && psql ullms_test -f supabase/schema.sql
//   ULLMS_TEST_DATABASE_URL=postgresql://localhost/ullms_test DB_SSL=off npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const url = process.env.ULLMS_TEST_DATABASE_URL;

test('degree courses on a real database', { skip: url ? false : 'set ULLMS_TEST_DATABASE_URL to an empty test database to run this' }, async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = url;
    const { createPortalStore } = await import('../lib/portal-store.js');
    const store = createPortalStore();
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql, params) => (await db.query(sql, params)).rows;
    try {
        assert.equal((await q('SELECT (SELECT COUNT(*) FROM portal_users) + (SELECT COUNT(*) FROM portal_resources) AS n'))[0].n, '0', 'the test database must have no students and no resources');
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
        // supabase/schema.sql also holds the starter degree courses of the Home University ("Bachelor of ..."): only this test's own two are compared
        assert.deepEqual(opts.degreeCourses.map(c => c.name).filter(name => name.startsWith('BSc ')).sort(), ['BSc Bio Systems', 'BSc Food Tech']);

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
        assert.equal((await q('SELECT COUNT(*)::int n FROM portal_resource_scopes WHERE resource_id=$1', [onlyA.id]))[0].n, 0);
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
    } finally {
        await db.end();
    }
});
