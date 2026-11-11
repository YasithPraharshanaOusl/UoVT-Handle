// Tests for: SPA-15 (friendly empty states in the support inbox, English and Sinhala).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inboxEmptyState, INBOX_EMPTY_FILTERS } from '../lib/inbox-empty.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('every inbox filter has its own message, in English and in Sinhala', () => {
    const filters = [...read('pages/team/support/index.jsx').matchAll(/\['(\w+)', '[^']+'\]/g)].map(m => m[1]);
    assert.deepEqual([...INBOX_EMPTY_FILTERS].sort(), [...filters].sort(), 'the page filters and the messages match');
    const seen = new Set();
    for (const filter of filters) {
        const html = inboxEmptyState({ filter });
        assert.match(html, /<strong>[^<]+<\/strong>/);
        assert.match(html, /<p lang="si" class="team-empty-si">[඀-෿][^<]+<\/p>/, filter + ' has Sinhala text');
        seen.add(html);
    }
    assert.equal(seen.size, filters.length, 'no two filters share a message');
});

test('the default is the "Inbox zero" message; an unknown filter falls back to it', () => {
    assert.match(inboxEmptyState({ filter: 'all' }), /Inbox zero — nice work/);
    assert.equal(inboxEmptyState({ filter: 'nonsense' }), inboxEmptyState({ filter: 'all' }));
    assert.equal(inboxEmptyState(), inboxEmptyState({ filter: 'all' }));
});

test('a search with no result says so and shows the escaped words, in both languages', () => {
    const html = inboxEmptyState({ filter: 'mine', search: '  <img src=x onerror=alert(1)> & "q"  ' });
    assert.ok(!html.includes('<img'), 'the markup is escaped');
    assert.match(html, /No chats match “&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;q&quot;”/);
    assert.match(html, /lang="si"[^>]*>“&lt;img/);
    assert.ok(!/Inbox zero/.test(html));
    assert.match(inboxEmptyState({ search: '   ' }), /Inbox zero/, 'blank search is not a search');
});

test('the inbox page uses it and the styles use tokens only', () => {
    const page = read('pages/team/support/index.jsx');
    assert.match(page, /inboxEmptyState\(\{ filter, search \}\)/);
    assert.ok(!page.includes('Nothing here right now'));
    const css = read('pages/css/team.css');
    const rule = /\.team-empty-state \{[^}]*\}/.exec(css)[0];
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(/i.test(rule));
    assert.match(css, /\.team-empty-si \{[^}]*Noto Sans Sinhala/);
});
