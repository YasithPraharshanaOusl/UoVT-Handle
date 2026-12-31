import test from 'node:test';
import assert from 'node:assert/strict';
import { addExtras, extraBadges } from '../lib/library-extras.js';

test('rows get place and same-link counts, and survive a missing table', async () => {
    const pool = { query: async sql => {
        if (sql.includes('placements')) throw new Error('no table');
        return { rows: [{ key: 'u', total: '2' }] };
    } };
    const [row] = await addExtras({ getPool: () => pool }, [{ id: 5, link_url: 'u' }]);
    assert.equal(row.placement_count, 0);
    assert.equal(row.same_link, 2);
    assert.match(extraBadges(row), /Same link ×2.*access\?resource=5/);
});
