// Tests for: the floating Display settings / Support / Scroll-to-top buttons sit in a named landmark, so a screen reader (and axe's
// "region" rule) does not meet loose buttons outside every landmark. Run with:  npm test   (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the floating buttons are a named region, not a bare group', () => {
    const js = fs.readFileSync(path.join(root, 'pages/js/site-preferences.js'), 'utf8');
    assert.match(js, /controls\.setAttribute\('role', 'region'\);/);
    assert.match(js, /controls\.setAttribute\('aria-label', 'Display settings'\);/, 'a region needs a name to count as a landmark');
    assert.doesNotMatch(js, /controls\.setAttribute\('role', 'group'\)/);
});
