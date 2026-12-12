// The Public tab's query on a real database (ULLMS_TEST_SERVERS, as in real-database.test.js); skipped without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../database/index.js';
import { testServers, withTemporaryDatabase } from './helpers/temporary-database.js';

const servers = testServers();

for (const serverUrl of servers.length ? servers : ['']) {
    test(`Public tab lists the right links ${serverUrl.split(':')[0]}`, { skip: !serverUrl && 'set ULLMS_TEST_SERVERS' }, async () => withTemporaryDatabase(serverUrl, async () => {
        const { createPortalStore } = await import('../lib/portal-store.js');
        const store = createPortalStore();
        const db = createDatabase({ env: process.env });
        try {
            await store.initialize();
            const id = async (sql, params) => (await db.query(sql, params)).rows[0].id;
            const place = async name => {
                const uni = await id('INSERT INTO portal_universities (name) VALUES ($1) RETURNING id', [name]);
                const fac = await id('INSERT INTO portal_faculties (university_id, name) VALUES ($1,$2) RETURNING id', [uni, 'Tech']);
                return { uni, dep: await id('INSERT INTO portal_departments (faculty_id, name) VALUES ($1,$2) RETURNING id', [fac, 'ICT']) };
            };
            const a = await place('Test A'), b = await place('Test B'), c = await place('Test C');
            const save = (title, visibility) => store.saveResource('shortNote', 1, { title, link: { type: 'drive', label: 'L', url: `https://x.example/${title}` } }, { departmentIds: [], all: false, ...visibility });
            await save('everyone', { all: true });
            await save('a-and-b', { universityIds: [a.uni, b.uni] });
            await save('b-only', { universityIds: [b.uni] });
            await save('a-and-c', { universityIds: [a.uni, c.uni] });
            await save('hidden', { adminOnly: true });
            const titles = async dep => (await store.getSharedResources(dep, null)).map(row => row.subject_title);
            assert.deepEqual(await titles(b.dep), ['a-and-b', 'everyone']);
            assert.deepEqual(await titles(a.dep), ['a-and-b', 'a-and-c', 'everyone']);
            assert.deepEqual(await titles(c.dep), ['a-and-c', 'everyone']);
        } finally { await db.close(); await store.close?.(); }
    }));
}
