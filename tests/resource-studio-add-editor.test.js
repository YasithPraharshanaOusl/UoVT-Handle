import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('resource descriptions are optional, bounded, persisted and preserved when left blank', () => {
    const form = read('pages/team/admin/submit.jsx');
    const store = read('lib/resource-store.js');
    assert.match(form, /name="description"[^>]*maxlength="600"/);
    assert.match(form, /description\.trim\(\)\.length <= 600/);
    assert.match(form, /description: String\(description \|\| ''\)\.trim\(\)/);
    assert.match(store, /resource\.description/);
    assert.match(store, /description = COALESCE\(EXCLUDED\.description, portal_resources\.description\)/);
});

test('student library cards render the saved description as text', () => {
    const store = read('lib/resource-store.js');
    const card = read('pages/js/library-card.js');
    assert.match(store, /row\.description && !subject\.description/);
    assert.match(card, /subject-card-description/);
    assert.match(card, /textNode\('p', 'subject-card-description'/);
});

test('Resource Studio Add Resource navigation opens the dedicated page, not the legacy dialog', () => {
    const script = read('pages/js/resource-studio.js');
    assert.match(script, /a\[data-rs-modal\]\[href=/);
    const studio = read('lib/resource-studio.js');
    assert.match(studio, /const popup = slug === 'create' \? ''/);
    const submit = read('pages/team/admin/submit.jsx');
    assert.match(submit, /Continue to Academic access/);
    assert.match(submit, /resource-studio\/access\?q=\$\{encodeURIComponent\(title\.trim\(\)\.slice\(0, 80\)\)\}/);
});
