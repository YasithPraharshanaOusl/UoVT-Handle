// Tests for: friendly empty states on the admin pages (ADM-11, text only) — each says what is true and what to do next.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const EMPTY = [
    ['pages/js/admin-shell.js', 'You are all caught up. Nothing needs your attention.'],
    ['pages/team/admin/announcements.jsx', 'No announcements yet. Use <b>New announcement</b> to write the first one.'],
    ['pages/team/admin/sessions.jsx', 'Nothing here yet. Active sign-ins will show up in this list.'],
    ['lib/admin-org-pages.js', 'No universities yet. Use <b>Add university</b> to create the first one.'],
    ['lib/admin-org-pages.js', 'No faculties yet. Use <b>Add faculty</b> to create the first one.'],
    ['lib/admin-org-pages.js', 'No campus requests are waiting. You are all caught up.'],
    ['lib/admin-org-pages.js', 'No departments yet. <a href="/team/admin/faculties">Add a faculty</a> first, then its departments.'],
    ['lib/admin-links-page.js', 'No resource links yet. Use <b>Add resource</b> to share the first one.'],
    ['pages/team/admin/users.jsx', 'No student accounts match these filters. Try a different search, or clear the filters.'],
];

test('each empty list says what is true and what to do next', () => {
    for (const [file, text] of EMPTY) assert.ok(read(file).includes(text), `${file}: ${text}`);
});

test('the old bare sentences are gone', () => {
    for (const [file, text] of [['pages/team/admin/sessions.jsx', 'No active sessions found.'], ['pages/team/admin/users.jsx', 'No student accounts match these filters.</td>']]) {
        assert.ok(!read(file).includes(text), `${file}: ${text}`);
    }
});

test('the empty lists of the new admin pages use the shared empty-state box', () => {
    for (const file of ['lib/admin-org-pages.js', 'lib/admin-links-page.js']) assert.match(read(file), /class="am-empty/, file);
});

test('the empty-state box follows the tokens and is not a hard-coded colour', () => {
    const css = read('pages/css/admin-calm.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(css, /\.admin-empty-state \{[^}]*border: 1px dashed var\(--t-border,[^}]*background: var\(--t-surface-muted,[^}]*color: var\(--t-muted,/);
});

test('no empty sentence blames the person or uses an exclamation mark', () => {
    for (const [, text] of EMPTY) assert.ok(!/!|error|failed|wrong/i.test(text), text);
});
