// "What's new" on the student dashboard, on a REAL database (ULLMS_TEST_SERVERS, as in public-resources.db.test.js); skipped without it.
// It runs on every server named there, so PostgreSQL and MariaDB both prove: only links this student may see are listed, hidden links,
// closed categories and links older than the window are left out, the newest come first, and the limit and the window can be changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../database/index.js';
import { testServers, withTemporaryDatabase } from './helpers/temporary-database.js';

const servers = testServers();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

for (const serverUrl of servers.length ? servers : ['']) {
    test(`What's new lists the newest links this student may see ${serverUrl.split(':')[0]}`, { skip: !serverUrl && 'set ULLMS_TEST_SERVERS' }, async () => withTemporaryDatabase(serverUrl, async () => {
        const { createPortalStore } = await import('../lib/portal-store.js');
        const store = createPortalStore();
        const db = createDatabase({ env: process.env });
        try {
            await store.initialize();
            const first = async (sql, params) => (await db.query(sql, params)).rows[0];
            const uni = (await first('INSERT INTO portal_universities (name) VALUES ($1) RETURNING id', ['Test A'])).id;
            const fac = (await first('INSERT INTO portal_faculties (university_id, name) VALUES ($1, $2) RETURNING id', [uni, 'Tech'])).id;
            const ict = (await first('INSERT INTO portal_departments (faculty_id, name) VALUES ($1, $2) RETURNING id', [fac, 'ICT'])).id;
            const maths = (await first('INSERT INTO portal_departments (faculty_id, name) VALUES ($1, $2) RETURNING id', [fac, 'Maths'])).id;
            await store.addDegreeCourse(ict, 'BSc Networks', { code: 'NET' });
            await store.addDegreeCourse(ict, 'BSc Software', { code: 'SOF' });
            const course = async name => (await store.getAllDegreeCourseRows()).find(row => row.name === name).id;
            const networks = await course('BSc Networks');
            const software = await course('BSc Software');

            const save = (category, title, visibility) => store.saveResource(category, 1, { title, link: { type: 'drive', label: 'L', url: `https://x.example/${encodeURIComponent(title)}` } }, { departmentIds: [], all: false, ...visibility });
            await save('shortNote', 'dept-link', { departmentIds: [ict] });
            await save('shortNote', 'networks-link', { degreeCourseIds: [networks] });
            await save('shortNote', 'software-link', { degreeCourseIds: [software] });
            await save('shortNote', 'everyone-link', { all: true });
            await save('shortNote', 'maths-link', { departmentIds: [maths] });
            await save('shortNote', 'admin-link', { adminOnly: true });
            await save('shortNote', 'old-link', { all: true });
            await save('shortNote', 'switched-off-link', { departmentIds: [ict] });
            await save('pastPaper', 'closed-category-link', { departmentIds: [ict] });

            const ids = {};
            for (const row of (await db.query('SELECT id, subject_title FROM portal_resources')).rows) ids[row.subject_title] = Number(row.id);
            const now = Date.now();
            // one clear order, newest first: everyone, dept, networks, software, maths, then the rest
            const added = { 'everyone-link': 1, 'dept-link': 2, 'networks-link': 3, 'software-link': 4, 'maths-link': 5, 'admin-link': 6, 'switched-off-link': 7, 'closed-category-link': 8, 'old-link': 24 * 40 };
            for (const [title, hoursAgo] of Object.entries(added)) await db.query('UPDATE portal_resources SET created_at = $1 WHERE id = $2', [new Date(now - hoursAgo * HOUR), ids[title]]);
            await db.query('UPDATE portal_resources SET active = FALSE WHERE id = $1', [ids['switched-off-link']]);
            await db.query('UPDATE portal_resource_categories SET active = FALSE WHERE slug = $1', ['pastPaper']);

            const titles = async (department, degree, options = {}) => (await store.getStudentNewResources(department, degree, { now, ...options })).map(row => row.subject_title);
            assert.deepEqual(await titles(ict, networks), ['everyone-link', 'dept-link', 'networks-link'], 'a student of one degree: the department, that degree and everyone, newest first');
            assert.deepEqual(await titles(ict, software), ['everyone-link', 'dept-link', 'software-link']);
            assert.deepEqual(await titles(ict, null), ['everyone-link', 'dept-link'], 'a student without a degree does not see links set for a degree');
            assert.deepEqual(await titles(maths, null), ['everyone-link', 'maths-link']);
            assert.deepEqual(await titles(ict, networks, { limit: 2 }), ['everyone-link', 'dept-link'], 'the limit keeps the newest');
            assert.deepEqual(await titles(ict, networks, { days: 60 }), ['everyone-link', 'dept-link', 'networks-link', 'old-link'], 'a longer window brings the older link back');
            const row = (await store.getStudentNewResources(ict, networks, { now }))[0];
            for (const field of ['resource_id', 'created_at', 'category', 'semester', 'subject_title', 'link_type', 'link_label', 'link_url', 'category_label', 'category_icon']) assert.ok(field in row, field + ' is read');
            assert.equal(row.link_url, 'https://x.example/everyone-link');
            // a change of audience reaches the shelf at once, without clearing anything by hand
            await store.changeResourceAudience([ids['dept-link']], { kind: 'replace', mode: 'admin', from: {}, to: {} });
            assert.deepEqual(await titles(ict, networks), ['everyone-link', 'networks-link']);
        } finally { await db.close(); await store.close?.(); }
    }));
}
