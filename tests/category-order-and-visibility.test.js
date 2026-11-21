import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createResourceMetaStore } from '../lib/resource-meta-store.js';
import { renderOrgPage } from '../lib/admin-org-pages.js';
import { auditEntryFor, AUDIT_EVENTS } from '../lib/admin-audit.js';
import { ORG_KINDS } from '../lib/org-bulk-actions.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function setup(...results) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return results.shift() || { rows: [], rowCount: 0 }; } };
    const store = createResourceMetaStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, clearMemo: () => {} });
    return { store, queries };
}

test('the new order is saved as 10, 20, 30 ... by the order of the list, and bad lists never reach the database', async () => {
    const made = setup({ rowCount: 3 });
    assert.equal(await made.store.reorderResourceCategories(['timetable', 'lectureVideo', 'pastPaper']), true);
    assert.deepEqual(made.queries[0].params, [['timetable', 'lectureVideo', 'pastPaper']]);
    assert.match(made.queries[0].sql, /unnest\(\$1::TEXT\[\]\) WITH ORDINALITY/);
    assert.match(made.queries[0].sql, /wanted\.position \* 10/);
    for (const bad of [[], 'a,b', null, undefined, ['a', 'a'], ['a b'], ['a;drop'], [''], [5], ['x'.repeat(81)], Array.from({ length: 201 }, (_, i) => 'c' + i)]) {
        assert.equal(await made.store.reorderResourceCategories(bad), false, JSON.stringify(bad)?.slice(0, 40));
    }
    assert.equal(made.queries.length, 1, 'only the good list was asked');
    assert.equal(await setup({ rowCount: 0 }).store.reorderResourceCategories(['gone']), false, 'nothing changed: the answer is false');
});

test('the student menu reads the categories in this order', () => {
    const sql = (() => { const made = setup(); return made; })();
    return sql.store.getResourceCategories().then(() => {
        assert.match(sql.queries[0].sql, /ORDER BY category\.sort_order, LOWER\(category\.label\), category\.slug/);
    });
});

const category = (slug, extra = {}) => ({ slug, label: slug, icon: '▤', active: true, system_category: false, link_count: 0, ...extra });
const page = categories => renderOrgPage({ id: 'categories', title: 'Document categories', path: '/team/admin/categories', nav: 'categories' }, {
    categories, universities: [], faculties: [], departments: [], degreeRows: [], pendingRequests: [], message: '', messageType: '', query: {}
});

test('the Document categories page: a handle on every row, Hide / Show for built-in ones too, delete only when no link uses it', () => {
    const html = page([category('lectureVideo', { system_category: true, link_count: 4 }), category('timetable'), category('old', { active: false })]);
    assert.equal((html.match(/data-drag-handle/g) || []).length, 3);
    assert.match(html, /<ul class="am-list" data-list data-page-size="1000" data-reorder="\/team\/admin\/categories">/);
    assert.match(html, /data-reorder-id="lectureVideo"/);
    assert.match(html, /<script src="\/js\/admin-reorder\.js" defer><\/script>/);
    const rows = html.split('<li class="am-row').slice(1);
    const builtIn = rows.find(row => row.includes('data-reorder-id="lectureVideo"'));
    assert.match(builtIn, /name="action" value="toggle-resource-category"/, 'a built-in category can be hidden');
    assert.match(builtIn, /Built-in/);
    assert.match(builtIn, /4 links/);
    assert.doesNotMatch(builtIn, /name="action" value="delete-resource-category"/, 'a category with links has no delete button');
    const free = rows.find(row => row.includes('data-reorder-id="timetable"'));
    assert.match(free, /name="action" value="delete-resource-category"/);
    assert.match(rows.find(row => row.includes('data-reorder-id="old"')), /value="toggle-resource-category"[\s\S]*Show/);
    assert.match(html, /4 links use this category, so it cannot be deleted/);
});

test('the page script: pointer and keyboard moves, one save request with the whole order, a status line', () => {
    const script = read('pages/js/admin-reorder.js');
    assert.match(script, /pointerdown/);
    assert.match(script, /ArrowUp/);
    assert.match(script, /action: 'reorder-resource-categories'/);
    assert.match(script, /data-reorder-status|\[data-reorder-status\]/);
    assert.doesNotMatch(script, /localStorage|sessionStorage/);
});

test('the server action answers JSON for the page script, keeps a log line, and the bulk bar explains a refusal', () => {
    const settings = read('pages/team/admin/settings.jsx');
    assert.match(settings, /action === 'reorder-resource-categories'/);
    assert.match(settings, /store\.reorderResourceCategories\(order\)/);
    assert.match(settings, /res\.status\(saved \? 200 : 400\)\.json/);
    assert.ok(AUDIT_EVENTS.category_reordered);
    assert.equal(auditEntryFor('settings', { action: 'reorder-resource-categories', order: 'a,b' }, { messageType: 'success', message: 'Saved.' }).eventType, 'category_reordered');
    assert.match(ORG_KINDS.category.why, /links/);
});

test('deleting a category is remembered so the start-up seed does not bring it back; restoring it forgets that', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        const text = read(file).replace(/\s+/g, ' ');
        assert.match(text, /CREATE TABLE IF NOT EXISTS public\.portal_removed_categories/, file);
        assert.match(text, /NOT EXISTS \(SELECT 1 FROM public\.portal_removed_categories AS removed WHERE removed\.slug = seed\.slug\)/, file);
    }
    assert.match(read('lib/trash-store.js'), /DELETE FROM portal_removed_categories WHERE slug = \$1/);
    assert.match(read('api/representative.js'), /"Lecture videos" category is hidden or deleted/);
});
