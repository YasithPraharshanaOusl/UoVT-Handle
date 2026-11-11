// Small clean-ups that need no database and no browser:
//  1. what the page-local escapeHtml in pages/account.jsx does today (pinned before anyone moves it),
//  2. the admin users page uses the one normalizeUsername (the old private copy had the same rule),
//  3. the header comment of lib/support-store.js matches the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escapeHtml as sharedEscapeHtml } from '../lib/html.js';
import { normalizeUsername } from '../lib/student-profile.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function pageEscapeHtml() {
    const source = read('pages/account.jsx');
    const match = source.match(/^function escapeHtml\(value\) \{[\s\S]*?^\}/m);
    assert.ok(match, 'pages/account.jsx still has its own escapeHtml');
    return new Function(`${match[0]}; return escapeHtml;`)();
}

test('page escapeHtml: escapes the five characters in a string', () => {
    const escape = pageEscapeHtml();
    assert.equal(escape(`<a href="x" title='y'>Tom & Jerry</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;Tom &amp; Jerry&lt;/a&gt;');
    assert.equal(escape(''), '');
    assert.equal(escape('plain text'), 'plain text');
    assert.equal(escape('&amp;'), '&amp;amp;', 'an already escaped text is escaped again (no double-decode)');
});

test('page escapeHtml: a number, undefined, null or an object THROWS (it only takes strings)', () => {
    const escape = pageEscapeHtml();
    for (const bad of [5, 0, undefined, null, {}, [], true]) {
        assert.throws(() => escape(bad), TypeError, String(bad));
    }
});

test('shared escapeHtml turns the same values into text instead of throwing, so the two are NOT interchangeable', () => {
    assert.equal(sharedEscapeHtml(5), '5');
    assert.equal(sharedEscapeHtml(undefined), '');
    assert.equal(sharedEscapeHtml(null), '');
    const page = pageEscapeHtml();
    for (const text of ['<b>', 'a & b', `"q"`, `it's`, 'none']) assert.equal(page(text), sharedEscapeHtml(text));
});

test('admin users page uses the shared normalizeUsername and has no private copy', () => {
    const page = read('pages/team/admin/users.jsx');
    assert.match(page, /import \{ normalizeUsername \} from '\.\.\/\.\.\/\.\.\/lib\/student-profile\.js';/);
    assert.doesNotMatch(page, /function normalizeUsername/);
});

test('the shared normalizeUsername keeps the rule the admin page had (3 to 32 of a-z 0-9 . _ -, trimmed, lower case)', () => {
    // The old private copy, pinned as it was.
    const old = value => {
        if (typeof value !== 'string') return null;
        const username = value.trim().toLowerCase();
        return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null;
    };
    const samples = ['kasun_01', '  Kasun.Perera ', 'AB', 'abc', 'a'.repeat(32), 'a'.repeat(33), 'a b', 'a@b.lk', 'ශ්‍රී', '', '   ', 'x-y_z.1',
        5, null, undefined, {}, ['abc'], true];
    for (const value of samples) assert.equal(normalizeUsername(value), old(value), JSON.stringify(value));
});

test('support-store header comment: no stale line count, and it names the schema file that exists', () => {
    const header = read('lib/support-store.js').split('\n').slice(0, 8).join('\n');
    assert.doesNotMatch(header, /~3,000 lines/);
    assert.match(header, /lib\/support-schema\.js/);
    assert.ok(readFileSync(new URL('../lib/support-schema.js', import.meta.url), 'utf8').length > 0);
});
