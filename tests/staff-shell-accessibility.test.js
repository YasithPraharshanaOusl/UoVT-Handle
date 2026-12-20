// Tests for: skip link, main target and table captions in the developer shell and the support shell (follows ADM-13).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout } from '../lib/developer-ui.js';
import { Page } from '../component/team-ui.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const dir = (d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.jsx')).map((f) => `${d}/${f}`);

test('developer shell: skip link first in the body, one focusable main target, labelled navigation, helper stylesheet', () => {
    const html = layout({ title: 'Overview', active: 'dashboard', username: 'dev', body: '<p>x</p>' });
    assert.match(html, /<link href="\/css\/admin-a11y\.css" rel="stylesheet">/);
    assert.ok(/<body class="dev-body">\s*<a class="admin-skip-link" href="#dev-main">Skip to main content<\/a>/.test(html));
    assert.equal((html.match(/<main\b/g) || []).length, 1);
    assert.match(html, /<main id="dev-main" tabindex="-1" class="dev-content">/);
    assert.match(html, /<nav class="dev-nav" aria-label="Developer navigation">/);
});

test('support shell: skip link, focusable main target, labelled navigation, helper stylesheet', () => {
    const html = Page({ title: 'Inbox', staff: { name: 'Sam', role: 'support' }, active: 'inbox', body: '<p>x</p>' });
    assert.match(html, /<link href="\/css\/admin-a11y\.css" rel="stylesheet">/);
    assert.ok(/<body><a class="team-skip" href="#main">Skip to content<\/a>/.test(html));
    assert.match(html, /<main id="main" tabindex="-1" class="admin-container team-container">/);
    assert.match(html, /<nav class="admin-topnav" aria-label="Support pages">/);
});

test('every developer and support table has a caption and scoped column headings (no bare or empty <th>)', () => {
    let tables = 0;
    for (const file of [...dir('pages/team/develop'), ...dir('pages/team/support')]) {
        const source = read(file);
        for (const match of source.matchAll(/<table\b[^>]*>(.*?)<\/thead>/gs)) {
            tables += 1;
            assert.match(match[1], /^<caption class="admin-sr-only">[^<]+<\/caption>/, `${file}: table without a caption`);
            const heads = match[1].match(/<th\b[^>]*>.*?<\/th>/g) || [];
            assert.ok(heads.length > 0, file);
            for (const th of heads) {
                assert.match(th, /^<th scope="col">/, `${file}: ${th}`);
                assert.ok(!/^<th scope="col"><\/th>$/.test(th), `${file}: empty heading`);
            }
        }
    }
    assert.equal(tables, 13); // developer 9, support 4; pending requests and staff members are accessible cards, not tables
});
