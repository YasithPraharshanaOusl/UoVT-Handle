import test from 'node:test';
import assert from 'node:assert/strict';
import { addToMany } from '../lib/resource-bulk-placements.js';
import { studioStats } from '../lib/resource-studio-stats.js';
import { bulkPlacementReview } from '../lib/resource-access-page.js';

test('bulk places refuse bad input and count what was added and missing', async () => {
    assert.ok((await addToMany({}, { links: '' })).error);
    assert.ok((await addToMany({}, { links: 'a', target: '', year: 1, semester: 1 })).error);
    const pool = { query: async sql => sql.startsWith('INSERT') ? { rowCount: 1 }
        : sql.includes('portal_departments') ? { rows: [{ department_id: 2, active: true }] }
            : sql.includes('FROM portal_resources') ? { rows: [{ link_url: 'a', copies: 1, id: 1, subject_title: 'Resource A' }] }
                : sql.includes('portal_resource_placements') ? { rows: [] } : { rowCount: 1 } };
    const saved = await addToMany(pool, { links: 'a\nb', target: '2:', year: 1, semester: 1 });
    assert.deepEqual([saved.added, saved.skipped, saved.ambiguous, saved.missing], [1, 0, [], 1]);
});

test('bulk placement review lists exact rows and escapes imported values', () => {
    const html = bulkPlacementReview({ target: '3:7', year: '1', semester: '2', links: '<script>', subject: '', code: '' }, {
        add: 1, toAdd: [{ id: 8, subject_title: '<img>', link_url: 'https://example.test/?x=1&y=2' }],
        alreadyMapped: [{ id: 9, subject_title: 'Existing', link_url: 'https://example.test/existing' }],
        ambiguous: ['https://example.test/ambiguous'], missingLinks: ['https://example.test/missing']
    }, 'Uni · Faculty · Dept · BSc');
    assert.match(html, /Review exact placement changes/);
    assert.match(html, /Nothing has been saved/);
    assert.match(html, /Uni · Faculty · Dept · BSc/);
    assert.match(html, /Confirm and add 1/);
    assert.match(html, /&lt;img&gt;/);
    assert.ok(!html.includes('<img>'));
    assert.match(html, /Already mapped; unchanged/);
    assert.match(html, /Ambiguous; map individually/);
    assert.match(html, /Not found; check the exact URL/);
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
