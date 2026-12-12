import test from 'node:test';
import assert from 'node:assert/strict';
import { filterShared, renderShared } from '../lib/public-resources.js';

const rows = [
    { category: 'notes', category_label: 'Notes', subject_title: 'Maths', link_label: 'Drive', link_url: 'https://a.example', universities: [{ id: 1, name: 'UoVT' }, { id: 2, name: 'OUSL' }] },
    { category: 'video', category_label: 'Video', subject_title: '<b>Intro', link_label: 'Play', link_url: 'javascript:alert(1)', universities: [] }
];

test('the Public page filters by university, category and keyword', () => {
    assert.equal(filterShared(rows, { university: '2' }).length, 1);
    assert.equal(filterShared(rows, { category: 'video' }).length, 1);
    assert.equal(filterShared(rows, { q: 'math' }).length, 1);
    assert.equal(filterShared(rows, { q: ['x'] }).length, 2);
});

test('the Public page escapes titles and links only https addresses', () => {
    const html = renderShared(rows);
    assert.ok(html.includes('&lt;b&gt;Intro'));
    assert.ok(!html.includes('javascript:'));
});
