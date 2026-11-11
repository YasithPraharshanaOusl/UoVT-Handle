// Tests for: the sign-in session table in ARCHITECTURE.md (IMP-15) and the developer live-check card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const arch = read('ARCHITECTURE.md');
const rows = arch.split('\n').filter(line => /^\| (Student|Admin|Support staff|Developer) \|/.test(line));

function row(who) { return rows.find(line => line.startsWith(`| ${who} |`)); }

test('the table has the four rows', () => assert.equal(rows.length, 4));

test('cookie names match the code', () => {
    assert.ok(row('Student').includes('`sessionToken`') && read('lib/student-signin.js').includes('sessionToken='));
    assert.ok(row('Admin').includes('`adminSessionToken`') && read('pages/team/admin/login.jsx').includes('adminSessionToken='));
    assert.ok(row('Support staff').includes('`staffSessionToken`') && /STAFF_COOKIE = 'staffSessionToken'/.test(read('lib/team.js')));
    assert.ok(row('Developer').includes('`devSessionToken`') && /SESSION_COOKIE = 'devSessionToken'/.test(read('lib/developer-auth.js')));
});

test('cookie paths match the code', () => {
    assert.match(read('lib/team.js'), /Path=\/team\/support;/);
    assert.match(read('lib/developer-auth.js'), /Path=\/team\/develop;/);
    assert.match(read('pages/team/admin/login.jsx'), /adminSessionToken=\$\{token\}; HttpOnly; Path=\/;/);
    assert.match(read('lib/student-signin.js'), /sessionToken=\$\{token\}; HttpOnly; Path=\/;/);
    assert.ok(row('Support staff').includes('`/team/support`') && row('Developer').includes('`/team/develop`'));
});

test('lifetimes match the code', () => {
    assert.match(read('lib/student-signin.js'), /const SESSION_TTL_SECONDS = 86400;/);
    assert.ok(row('Student').includes('24 hours') && row('Student').includes('30 days'));
    assert.match(read('pages/team/admin/login.jsx'), /const SESSION_TTL_SECONDS = 8 \* 60 \* 60;|const SESSION_TTL_SECONDS = 28800;|const SESSION_TTL_SECONDS = 8 \* 3600;/);
    assert.ok(row('Admin').includes('8 hours') && row('Admin').includes('30 days'));
    assert.match(read('lib/team.js'), /const STAFF_TTL = 8 \* 3600;/);
    assert.ok(row('Support staff').includes('8 hours'));
    assert.match(read('lib/developer-auth.js'), /const SESSION_TTL_SECONDS = 7200;/);
    assert.ok(row('Developer').includes('2 hours'));
});

test('developer system page: live check card calls the health route and writes text, not HTML', () => {
    const page = read('pages/team/develop/system.jsx');
    assert.match(page, /fetch\('\/team\/develop\/health'/);
    assert.match(page, /data-health="postgres"/);
    assert.match(page, /data-health="mongo"/);
    assert.match(page, /data-health="redis"/);
    const script = page.slice(page.indexOf('const script = `<script>'));
    assert.ok(!/innerHTML/.test(script), 'the script must use textContent only');
    assert.match(page, /body, script\s*\}\)\)/);
});
