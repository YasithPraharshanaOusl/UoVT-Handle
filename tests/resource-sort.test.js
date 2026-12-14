// Admin > Resource links "Sort by": a fixed list of orders, an unknown word is the default, and the word never reaches the query text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESOURCE_SORTS, DEFAULT_SORT, readSort, orderBySql } from '../lib/resource-sort.js';
import { createResourceAdminStore } from '../lib/resource-admin-store.js';
import { renderLinksPage } from '../lib/admin-links-page.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

test('five orders, the old one is the default, and every order ends with the id', () => {
    assert.deepEqual(Object.keys(RESOURCE_SORTS), ['category', 'subject', 'newest', 'oldest', 'problems']);
    assert.equal(DEFAULT_SORT, 'category');
    assert.match(orderBySql('category'), /^resource\.category, resource\.semester, LOWER\(resource\.subject_title\), resource\.id$/, 'the order the page always had');
    for (const sort of Object.values(RESOURCE_SORTS)) assert.match(sort.sql, /resource\.id( DESC| ASC)?$/, sort.id);
    assert.match(orderBySql('newest'), /^resource\.created_at DESC/);
    assert.match(orderBySql('problems'), /^COALESCE\(resource\.link_status = 'broken', FALSE\) DESC, \(SELECT COUNT\(\*\) FROM portal_link_reports[\s\S]*status IN \('open', 'reviewing'\)/);
});

test('an unknown word, a trick or a non-text value is the default; the word is never put in the query', () => {
    for (const value of ['', 'x', 'constructor', '__proto__', 'toString', 'subject; DROP TABLE portal_resources', null, undefined, 5, ['subject']]) {
        assert.equal(readSort(value), DEFAULT_SORT, String(value));
        assert.equal(orderBySql(value), RESOURCE_SORTS.category.sql);
    }
    assert.equal(readSort('subject'), 'subject');
});

test('the store orders by the chosen text in both the plain list and the paged list', async () => {
    const seen = [];
    const pool = { async query(sql) { seen.push(sql); return { rows: [{ total: 0 }] }; } };
    const store = createResourceAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => {} });
    await store.getAdminResources({ sort: 'oldest' });
    await store.getAdminResources({ sort: 'subject', paged: true });
    await store.getAdminResources({ sort: 'DROP TABLE x', paged: true });
    assert.ok(seen[0].includes('ORDER BY resource.created_at ASC, resource.id ASC'));
    assert.ok(seen.find(sql => sql.includes('ORDER BY LOWER(resource.subject_title), LOWER(resource.link_label), resource.id')), 'paged list');
    assert.ok(seen[seen.length - 1].includes('ORDER BY ' + RESOURCE_SORTS.category.sql), 'unknown word: the default order');
    assert.doesNotMatch(seen.join('\n'), /DROP TABLE/);
});

const baseContext = patch => ({ categories: [], resources: [], departments: [], pickableCourses: [], universities: [], faculties: [], base: '/team/admin/links', message: '', messageType: 'success',
    filters: { search: '', visibility: 'all', status: 'all', category: '', batch: '', batchChoices: { batches: [], withoutBatch: 0 }, audience: null, semester: '', sort: 'category', page: 1, pageSize: 25, total: 0, pageCount: 1, ...patch } });

test('the page has a Sort by box with the chosen order selected, and the order is kept by the other links and forms', () => {
    const html = renderLinksPage(baseContext({ sort: 'newest', status: 'broken' }));
    assert.match(html, /<span>Sort by<\/span><select name="resourceSort" onchange="this\.form\.requestSubmit\(\)">/);
    assert.match(html, /<option value="newest" selected>Newest added<\/option>/);
    assert.match(html, /<option value="category">Category and semester<\/option>/);
    assert.match(html, /href="\/team\/admin\/links\?[^"]*resourceSort=newest/, 'the status chips keep the order');
    assert.match(html, /<input type="hidden" name="resourceSort" value="newest">/, 'a save from the panel comes back to the same order');
    const normal = renderLinksPage(baseContext({}));
    assert.doesNotMatch(normal, /href="[^"]*resourceSort=category/, 'the default order is not written into the address');
    assert.doesNotMatch(normal, /Clear<\/a>/, 'a sort alone is not a filter');
});

test('the page reads the word through readSort', () => {
    const page = read('pages/team/admin/settings.jsx');
    assert.match(page, /const resourceSort = readSort\(filters\?\.resourceSort\)/);
    assert.match(page, /sort: resourceSort,\n\s+page: resourcePage/);
});
