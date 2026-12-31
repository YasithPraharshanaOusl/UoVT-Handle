import test from 'node:test';
import assert from 'node:assert/strict';
import { addToMany } from '../lib/resource-bulk-placements.js';
import { studioStats } from '../lib/resource-studio-stats.js';

test('bulk places refuse bad input and count what was added and missing', async () => {
    assert.ok((await addToMany({}, { links: '' })).error);
    assert.ok((await addToMany({}, { links: 'a', target: '', year: 1, semester: 1 })).error);
    const pool = { query: async sql => sql.startsWith('SELECT') ? { rows: [{ total: 1 }] } : { rowCount: 1 } };
    assert.deepEqual(await addToMany(pool, { links: 'a\nb', target: '2:', year: 1, semester: 1 }), { added: 1, missing: 1 });
});
test('overview numbers are left out when the database cannot be read', async () => {
    assert.equal(await studioStats({}), '');
});
