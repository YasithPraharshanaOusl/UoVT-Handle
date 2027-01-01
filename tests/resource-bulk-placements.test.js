import test from 'node:test';
import { searchResources, choices, detailsCard, mapImportedCard } from '../lib/resource-access-page.js';
import { buildResourceFilter } from '../lib/resource-admin-store.js';
import assert from 'node:assert/strict';
import { periodError, revisionOf, savePlacements } from '../lib/resource-placements.js';
import { addToMany } from '../lib/resource-bulk-placements.js';

test('bulk mapping never picks among duplicate links', async () => {
    let inserted;
    const pool = { query: async (sql, values) => {
        if (sql.startsWith('INSERT')) { inserted = values[0]; return { rowCount: 1 }; }
        if (sql.includes('portal_departments')) return { rows: [{ department_id: 3, active: true }] };
        if (sql.includes('FROM portal_resources')) return { rows: [{ link_url: 'a', copies: 1, id: 1 }, { link_url: 'b', copies: 2, id: 2 }] };
        if (sql.includes('portal_resource_placements')) return { rows: [] };
        throw new Error('Unexpected query');
    } };
    const done = await addToMany(pool, { links: 'a b c', target: '3:', year: '1', semester: '1' });
    assert.deepEqual(inserted, [1]);
    assert.deepEqual([done.added, done.skipped, done.ambiguous, done.missing], [1, 0, ['b'], 1]);
});

test('bulk preview lists exact additions, existing mappings, ambiguous and missing URLs without writing', async () => {
    const pool = { query: async sql => {
        assert.ok(!sql.startsWith('INSERT'));
        if (sql.includes('portal_departments')) return { rows: [{ department_id: 3, active: true }] };
        if (sql.includes('FROM portal_resources')) return { rows: [
            { link_url: 'add', copies: 1, id: 1, subject_title: 'Added item' },
            { link_url: 'already', copies: 1, id: 2, subject_title: 'Existing item' },
            { link_url: 'ambiguous', copies: 2, id: 3, subject_title: 'Duplicate item' }
        ] };
        if (sql.includes('portal_resource_placements')) return { rows: [{ resource_id: 2 }] };
        throw new Error('Unexpected query');
    } };
    const result = await addToMany(pool, {
        links: 'add already ambiguous missing', target: '3:', year: '1', semester: '1'
    }, { preview: true });
    assert.deepEqual(result.toAdd.map(item => item.link_url), ['add']);
    assert.deepEqual(result.alreadyMapped.map(item => item.link_url), ['already']);
    assert.deepEqual(result.ambiguous, ['ambiguous']);
    assert.deepEqual(result.missingLinks, ['missing']);
    assert.equal(result.add, 1);
    assert.equal(result.skipped, 1);
});

test('year and semester must fit the degree', () => {
    const degree = { duration_years: 3, semesters_per_year: 3 };
    assert.equal(periodError({ study_year: 2, semester: 6 }, degree), null);
    assert.match(periodError({ study_year: 2, semester: 7 }, degree), /not in year/);
    assert.match(periodError({ study_year: 4, semester: 10 }, degree), /past the end/);
});

test('a save from an out-of-date page changes nothing', async () => {
    const seen = [];
    const client = { release() {}, query: async sql => { seen.push(sql); return { rows: sql.includes('FOR UPDATE') ? [{ id: 1 }] : [{ id: 9 }] }; } };
    const done = await savePlacements({ connect: async () => client }, 1, [], null, '8');
    assert.match(done.error, /changed/);
    assert.ok(!seen.some(sql => sql.startsWith('DELETE')));
});

test('placement revisions detect metadata edits even when row IDs stay the same', async () => {
    const original = { id: 9, department_id: 3, degree_course_id: 7, study_year: 1, semester: 1, subject_title: 'Old title' };
    const current = { ...original, subject_title: 'Updated title' };
    assert.notEqual(revisionOf([original]), revisionOf([current]));

    const seen = [];
    const client = {
        release() {},
        query: async sql => {
            seen.push(sql);
            if (sql.includes('FOR UPDATE')) return { rows: [{ id: 1 }] };
            if (sql.includes('portal_resource_placements')) return { rows: [current] };
            return { rows: [] };
        }
    };
    const done = await savePlacements({ connect: async () => client }, 1, [], null, revisionOf([original]));
    assert.match(done.error, /changed/);
    assert.ok(seen.includes('ROLLBACK'));
    assert.ok(!seen.some(sql => sql.startsWith('DELETE')));
});

test('a bulk preview writes nothing', async () => {
    const pool = { query: async sql => {
        assert.ok(!sql.startsWith('INSERT'));
        if (sql.includes('portal_departments')) return { rows: [{ department_id: 3, active: true }] };
        return sql.includes('COUNT(*)::INT AS total') ? { rows: [{ total: 0 }] } : { rows: [{ link_url: 'a', copies: 1, id: 1 }] };
    } };
    const done = await addToMany(pool, { links: 'a', target: '3:', year: '1', semester: '1' }, { preview: true });
    assert.equal(done.add, 1);
});
test('resource search escapes wildcards and reports another page', async () => {
    const pool = { query: async (sql, values) => { assert.equal(values[1], '%50\\%%'); return { rows: Array(51).fill({}) }; } };
    const found = await searchResources(pool, { q: '50%' });
    assert.deepEqual([found.resources.length, found.more], [50, true]);
});

test('degree choices are grouped and escaped', () => {
    const html = choices([['1:', 'All <degrees>', 'Uni A'], ['1:2', 'BST', 'Uni A']], '1:2');
    assert.equal(html.match(/<optgroup/g).length, 1);
    assert.match(html, /All &lt;degrees&gt;/);
    assert.match(html, /value="1:2" selected/);
});

test('the details card posts to the existing save action and escapes text', () => {
    const html = detailsCard({ id: 4, subject_title: '<b>', link_label: 'L', link_url: 'javascript:alert(1)', link_type: 'default', category: 'x', semester: 2, active: true }, [{ slug: 'x', label: 'Notes' }]);
    assert.match(html, /value="update-resource-details"/);
    assert.match(html, /&lt;b&gt;/);
    assert.ok(!html.includes('href="javascript:'));
    assert.match(html, /Notes, Semester 2, Visible/);
});

test('duplicate filter and the hand-over from import', () => {
    assert.match(buildResourceFilter({ status: 'duplicate' }).whereSql, /twin/);
    process.env.RESOURCE_PLACEMENTS = 'on';
    assert.match(mapImportedCard(['https://a', 'https://a']), /Add 1 imported/);
    delete process.env.RESOURCE_PLACEMENTS;
    assert.equal(mapImportedCard(['https://a']), '');
});
