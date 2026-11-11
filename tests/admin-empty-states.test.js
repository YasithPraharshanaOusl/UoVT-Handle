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
    ['pages/team/admin/dashboard.jsx', 'All quiet. New alerts will appear here.'],
    ['pages/team/admin/dashboard.jsx', 'No announcements yet. Write one above and students will see it on their dashboard.'],
    ['pages/team/admin/sessions.jsx', 'Nothing here yet. Active sign-ins will show up in this list.'],
    ['pages/team/admin/settings.jsx', 'No universities yet. Add the first one to get started.'],
    ['pages/team/admin/settings.jsx', 'No faculties yet. Add the first one above, and its departments can follow.'],
    ['pages/team/admin/settings.jsx', 'No campus requests are waiting. You are all caught up.'],
    ['pages/team/admin/settings.jsx', 'No departments yet. Add a faculty first, then its departments.'],
    ['pages/team/admin/users.jsx', 'No student accounts match these filters. Try a different search, or clear the filters.'],
];

test('each empty list says what is true and what to do next', () => {
    for (const [file, text] of EMPTY) assert.ok(read(file).includes(text), `${file}: ${text}`);
});

test('the old bare sentences are gone', () => {
    for (const [file, text] of [['pages/team/admin/dashboard.jsx', '<li>No notifications yet.</li>'], ['pages/team/admin/dashboard.jsx', '<li>No announcements yet.</li>'], ['pages/team/admin/sessions.jsx', 'No active sessions found.'], ['pages/team/admin/users.jsx', 'No student accounts match these filters.</td>']]) {
        assert.ok(!read(file).includes(text), `${file}: ${text}`);
    }
});

test('the two Overview lists use the shared empty-state box', () => {
    const page = read('pages/team/admin/dashboard.jsx');
    assert.equal((page.match(/<li class="admin-empty-state">/g) || []).length, 2);
});

test('the empty-state box follows the tokens and is not a hard-coded colour', () => {
    const css = read('pages/css/admin-calm.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(css, /\.admin-empty-state \{[^}]*border: 1px dashed var\(--t-border,[^}]*background: var\(--t-surface-muted,[^}]*color: var\(--t-muted,/);
});

test('no empty sentence blames the person or uses an exclamation mark', () => {
    for (const [, text] of EMPTY) assert.ok(!/!|error|failed|wrong/i.test(text), text);
});
