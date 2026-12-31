import test from 'node:test';
import assert from 'node:assert/strict';
import { addToMany } from '../lib/resource-bulk-placements.js';
import { studioStats } from '../lib/resource-studio-stats.js';

test('bulk places refuse bad input and count what was added and missing', async () => {
    assert.ok((await addToMany({}, { links: '' })).error);
    assert.ok((await addToMany({}, { links: 'a', target: '', year: 1, semester: 1 })).error);
    const pool = { query: async sql => sql.includes('portal_departments') ? { rows: [{ department_id: 2, active: true }] } : sql.startsWith('SELECT') ? { rows: [{ link_url: 'a', copies: 1, id: 1 }] } : { rowCount: 1 } };
    assert.deepEqual(await addToMany(pool, { links: 'a\nb', target: '2:', year: 1, semester: 1 }), { added: 1, skipped: 0, ambiguous: [], missing: 1 });
});
test('overview numbers are left out when the database cannot be read', async () => {
    assert.match(await studioStats({}), /unavailable/);
});

test('the access editor can invalidate the portal cache after a placement save', async () => {
    const { createPortalStore } = await import('../lib/portal-store.js');
    const store = createPortalStore();
    assert.doesNotThrow(() => store.clearMemo());
});

test('with mapping off, search and details work without the new table or write controls', async t => {
    const { accessPage } = await import('../lib/resource-access-page.js');
    const before = process.env.RESOURCE_PLACEMENTS;
    t.after(() => {
        if (before === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = before;
    });
    delete process.env.RESOURCE_PLACEMENTS;
    const pool = { query: async sql => {
        assert.match(sql, /^SELECT/);
        assert.doesNotMatch(sql, /portal_resource_placements/);
        return { rows: [{ id: 5, link_label: 'Notes', subject_title: 'Maths', category: 'notes' }] };
    } };
    const portalStore = { initialize: async () => {}, getPool: () => pool, getResourceCategories: async () => [] };
    for (const method of ['GET', 'POST']) {
        const { html } = await accessPage({ method, query: { resource: '5' }, body: { resource: '5' }, app: { locals: { portalStore } } });
        assert.match(html, /Edit details/);
        assert.doesNotMatch(html, /Save placements|Preview placements/);
    }
});
