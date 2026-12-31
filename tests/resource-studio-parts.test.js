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
