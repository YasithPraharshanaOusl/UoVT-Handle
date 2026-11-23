// The optional Batch of a resource link (20/21, 24 …): what is accepted, how batches are ordered, how the admin list filters by
// category + batch, and that the Batch box only appears once a category is chosen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readBatch, batchLabel, sortBatches, NO_BATCH, MAX_BATCH_LENGTH } from '../lib/resource-batch.js';
import { createResourceAdminStore } from '../lib/resource-admin-store.js';
import { renderLinksPage } from '../lib/admin-links-page.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('a batch is optional, trimmed and limited to plain characters', () => {
    assert.deepEqual(readBatch(undefined), { ok: true, value: null });
    assert.deepEqual(readBatch('   '), { ok: true, value: null });
    assert.deepEqual(readBatch('  20/21 '), { ok: true, value: '20/21' });
    assert.deepEqual(readBatch('B  24'), { ok: true, value: 'B 24' });
    assert.equal(readBatch('<script>').ok, false);
    assert.equal(readBatch('x'.repeat(MAX_BATCH_LENGTH + 1)).ok, false);
    assert.equal(readBatch(24).ok, false, 'a number is not text');
    assert.equal(batchLabel('24'), 'Batch 24');
    assert.equal(batchLabel(null), '');
});

test('batches are listed newest first and each only once', () => {
    assert.deepEqual(sortBatches(['2021', '22', '24', '23', '22', null, '2019']), ['24', '23', '22', '2021', '2019']);
    assert.deepEqual(sortBatches(['20/21', '2023']), ['2023', '20/21']);
});

function storeWith(rows) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount: rows.length }; } };
    return { queries, store: createResourceAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, validateVisibility: () => [] }) };
}

test('the admin list filters by category and batch, and by "no batch"', async () => {
    const one = storeWith([]);
    await one.store.getAdminResources({ category: 'lectureVideo', batch: '20/21' });
    assert.match(one.queries[0].sql, /resource\.category = \$1/);
    assert.match(one.queries[0].sql, /resource\.batch = \$2/);
    assert.deepEqual(one.queries[0].params, ['lectureVideo', '20/21']);

    const none = storeWith([]);
    await none.store.getAdminResources({ category: 'lectureVideo', batch: NO_BATCH });
    assert.match(none.queries[0].sql, /resource\.batch IS NULL/);
    assert.deepEqual(none.queries[0].params, ['lectureVideo']);

    const alone = storeWith([]);
    await alone.store.getAdminResources({ batch: '24' });
    assert.doesNotMatch(alone.queries[0].sql, /resource\.batch = /, 'a batch without a category is ignored');
    assert.match(alone.queries[0].sql, /resource\.batch,/, 'the batch is part of every row');
});

test('the Batch filter lists only the batches that exist in the category, newest first, with counts', async () => {
    const made = storeWith([{ batch: '2021', total: 3 }, { batch: '24', total: 1 }, { batch: null, total: 2 }, { batch: '23', total: 4 }]);
    const answer = await made.store.getResourceBatches('lectureVideo');
    assert.deepEqual(answer.batches, [{ batch: '24', total: 1 }, { batch: '23', total: 4 }, { batch: '2021', total: 3 }]);
    assert.equal(answer.withoutBatch, 2);
    assert.deepEqual(await made.store.getResourceBatches(''), { batches: [], withoutBatch: 0 });
});

test('editing a link can set, keep or clear its batch', async () => {
    const made = storeWith([{ id: 1 }]);
    await made.store.updateResourceDetails(1, { subjectTitle: 'A', linkType: 'yt', linkLabel: 'B', linkUrl: 'https://x.y/a', batch: '24' });
    assert.deepEqual(made.queries[0].params.slice(-2), [true, '24']);
    await made.store.updateResourceDetails(1, { subjectTitle: 'A', linkType: 'yt', linkLabel: 'B', linkUrl: 'https://x.y/a', batch: '' });
    assert.deepEqual(made.queries[1].params.slice(-2), [true, null], 'an empty box clears it');
    await made.store.updateResourceDetails(1, { subjectTitle: 'A', linkType: 'yt', linkLabel: 'B', linkUrl: 'https://x.y/a' });
    assert.equal(made.queries[2].params.at(-2), false, 'not sent at all: it stays as it is');
    await assert.rejects(() => made.store.updateResourceDetails(1, { subjectTitle: 'A', linkType: 'yt', linkLabel: 'B', linkUrl: 'https://x.y/a', batch: '<b>' }));
});

const page = filters => renderLinksPage({
    categories: [{ slug: 'lectureVideo', label: 'Lecture videos' }, { slug: 'pastPaper', label: 'Past papers' }],
    resources: [{ id: 1, category: 'lectureVideo', semester: 1, subject_title: 'Intro', link_type: 'yt', link_label: 'Part 1', link_url: 'https://youtu.be/a', active: true, visible_to_all_departments: true, batch: '20/21', department_names: [] }],
    departments: [], pickableCourses: [], base: '/team/admin/links',
    filters: { search: '', visibility: 'all', status: 'all', category: '', batch: '', batchChoices: { batches: [], withoutBatch: 0 }, page: 1, pageSize: 25, total: 1, pageCount: 1, ...filters }
});

test('the Batch box appears only after a category is chosen and lists only existing batches', () => {
    const without = page({});
    assert.match(without, /name="resourceCategory"/);
    assert.doesNotMatch(without, /data-filter-batch/);
    const withCategory = page({ category: 'lectureVideo', batchChoices: { batches: [{ batch: '24', total: 1 }, { batch: '20/21', total: 5 }], withoutBatch: 2 } });
    assert.match(withCategory, /data-filter-batch/);
    assert.match(withCategory, /Batch 24 \(1\)/);
    assert.match(withCategory, /Batch 20\/21 \(5\)/);
    assert.match(withCategory, /No batch recorded \(2\)/);
    assert.doesNotMatch(withCategory, /Batch 2022/);
    assert.doesNotMatch(page({ category: 'lectureVideo', batchChoices: { batches: [], withoutBatch: 4 } }), /data-filter-batch/, 'nothing to choose between');
});

test('the filters survive paging, the status chips and every drawer form; the row and edit form show the batch', () => {
    const html = page({ category: 'lectureVideo', batch: '20/21', batchChoices: { batches: [{ batch: '20/21', total: 1 }], withoutBatch: 0 }, pageCount: 3, total: 60 });
    assert.match(html, /resourceCategory=lectureVideo/);
    assert.match(html, /resourceBatch=20%2F21/);
    assert.match(html, /name="resourceBatch" value="20\/21"/, 'hidden copy in the drawer forms');
    assert.match(html, /Batch 20\/21 · Part 1/, 'the row shows the batch');
    assert.match(html, /name="batch" maxlength="20"/, 'the edit form has a Batch box');
    assert.match(html, /href="\/team\/admin\/links">Clear/, 'Clear shows while a filter is on');
});

test('the admin page reads and checks the category and batch before using them', () => {
    const source = read('pages/team/admin/settings.jsx');
    assert.match(source, /resourceCategory/);
    assert.match(source, /getResourceBatches/);
    assert.match(source, /readBatch\(req\.body\?\.batch\)/);
});
