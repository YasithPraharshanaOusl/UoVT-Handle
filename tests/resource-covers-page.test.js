import test from 'node:test';
import assert from 'node:assert/strict';
import { coverPage } from '../lib/resource-covers-page.js';

test('retrying one cover sends a valid selection and reports the outcome', async () => {
    let sent;
    const portalStore = {
        initialize: async () => {},
        generateResourceCoverBatch: async input => { sent = input; return { busy: false, done: true, next: 7, items: [{ status: 'failed' }] }; },
        getResourceCoverCounts: async () => ({ pending: 2 }),
        getResourceCoverIssues: async () => [{ id: 7, title: '<x>', host: 'a.test', status: 'failed' }]
    };
    const { html } = await coverPage({ method: 'POST', body: { mode: 'selected', id: '7', after: '-5' }, app: { locals: { portalStore } } });
    assert.deepEqual(sent, { mode: 'selected', after: 0, selectedIds: [7] });
    assert.match(html, /1 failed\./);
    assert.match(html, /resourceCover=failed&amp;edit=7/);
    assert.ok(!html.includes('<x>'));
});
test('a failing cover service shows a message, not an empty list', async () => {
    const portalStore = { initialize: async () => {}, getResourceCoverCounts: async () => { throw new Error('down'); }, getResourceCoverIssues: async () => [] };
    const { html } = await coverPage({ method: 'GET', app: { locals: { portalStore } } });
    assert.match(html, /unavailable/);
});
