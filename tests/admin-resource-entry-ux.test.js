// Tests for the resource-entry and bulk-import usability enhancements.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvTable, normalizeCsvHeader } from '../pages/js/admin-resource-csv.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('pages/team/admin/submit.jsx');
const script = read('pages/js/admin-resource-form.js');
const styles = read('pages/css/admin-calm.css');

test('single-link entry has jump links and live readiness for each step', () => {
    assert.match(page, /aria-label="Resource form progress" data-form-progress/);
    for (const id of ['stepWhat', 'stepLink', 'stepWho', 'stepSave']) {
        assert.ok(page.includes(`['${id}'`), id);
    }
    assert.match(page, /href="#\$\{id\}"/);
    assert.match(page, /data-progress-count aria-live="polite"/);
    assert.match(script, /function stepReady\(index\)/);
    assert.match(script, /aria-current', 'step'/);
});

test('student preview reflects the title, category, study period, batch, and safe link destination', () => {
    assert.match(page, /aria-label="Student card preview"/);
    for (const marker of ['data-preview-title', 'data-preview-meta', 'data-preview-batch', 'data-preview-link', 'data-preview-audience']) {
        assert.ok(page.includes(marker), marker);
        assert.ok(script.includes(marker), marker);
    }
    assert.match(script, /parsed\.protocol === 'https:'/);
    assert.match(script, /previewLink\.textContent = label \|\|/);
});

test('bulk import supports keyboard-accessible file selection, drag and drop, and CSV preflight', () => {
    assert.match(page, /data-upload-zone/);
    assert.match(page, /id="bulkFile" type="file" name="file" accept="\.csv,\.xlsx"/);
    assert.match(page, /data-upload-feedback role="status" aria-live="polite"/);
    assert.match(script, /MAX_BYTES = 5 \* 1024 \* 1024/);
    assert.match(script, /MAX_ROWS = 2000/);
    assert.match(script, /parseCsvTable\(contents/);
    assert.match(script, /Required headers: title, label, url/);
    assert.match(script, /new URL\(urlValue \|\| ''\)\.protocol === 'https:'/);
    assert.match(script, /event\.dataTransfer\?\.files\?\.\[0\]/);
    assert.match(script, /item\.textContent = message/);
});

test('CSV preflight parser respects quoted commas, escaped quotes, line breaks, and malformed input', () => {
    assert.deepEqual(parseCsvTable('title,label,url\r\n"Math, advanced","The ""best"" notes",https://example.test/a\r\n"Line one\nLine two",Read,https://example.test/b'), [
        ['title', 'label', 'url'],
        ['Math, advanced', 'The "best" notes', 'https://example.test/a'],
        ['Line one\nLine two', 'Read', 'https://example.test/b']
    ]);
    assert.equal(parseCsvTable('title,label,url\n"unfinished,Read,https://example.test'), null);
    assert.equal(normalizeCsvHeader(' Link_Type '), 'linktype');
});

test('new form styling stays theme-token based and adapts to narrow screens', () => {
    const uxStyles = styles.slice(styles.indexOf('.admin-resource-progress ol'), styles.indexOf('/* Degree courses under a department'));
    assert.match(uxStyles, /@media \(max-width: 700px\)/);
    assert.match(uxStyles, /\.admin-period-choice:has\(input:checked\)/);
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(uxStyles));
    assert.match(uxStyles, /var\(--t-surface\)/);
    assert.match(uxStyles, /var\(--t-border\)/);
});
