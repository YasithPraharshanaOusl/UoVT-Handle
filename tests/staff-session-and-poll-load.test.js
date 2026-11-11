// Tests for: remembered staff session lookup, the poll load model, platform schema check already cheap.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simulate } from './load/poll-load.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('load model: 150 open panels stay within 15 requests per second on average, and the session memory cuts Postgres lookups', () => {
    const typical = simulate({ widgets: 150, seconds: 600 });
    assert.ok(typical.meanPerSecond <= 15, `mean ${typical.meanPerSecond}`);
    assert.ok(typical.sessionLookups < typical.polls / 3, 'far fewer Postgres lookups than polls');
    assert.ok(typical.sessionLookupsPerSecond <= 4, `lookups per second ${typical.sessionLookupsPerSecond}`);
    const again = simulate({ widgets: 150, seconds: 600 });
    assert.deepEqual(again, typical, 'same numbers every run');
});

test('staff pages use the remembered session; the staff row is still read fresh; disable and password change clear the memory', () => {
    const team = read('lib/team.js');
    assert.match(team, /store\.getSessionCached \|\| store\.getSession/);
    assert.ok(team.indexOf("lookup(token, 'staff')") < team.indexOf('support.findStaff(username)'), 'the staff row is read after, fresh');
    assert.match(team, /!row \|\| !row\.active/, 'a disabled member is refused even if the session answer is remembered');
    const support = read('lib/support-store.js');
    for (const name of ['setStaffActive', 'setStaffPassword']) {
        const start = support.indexOf(`async function ${name}(`);
        const body = support.slice(start, support.indexOf('\n    }\n', start));
        assert.match(body, /clearSessionCache/, `${name} clears the memory`);
    }
    assert.match(read('lib/portal-store.js'), /clearSessionCache: \(\) => sessionCache\.clear\(\)/);
});

test('admin and developer sessions are never remembered', () => {
    assert.match(read('lib/admin-auth.js'), /store\.getSession\(token, 'admin'\)/);
    assert.match(read('lib/developer-auth.js'), /store\.getSession\(token, 'developer'\)/);
});

test('platform schema check is already a remembered promise that resets after a failure', () => {
    const store = read('lib/platform-schema.js');
    assert.match(store, /if \(!platformSchemaPromise\) \{/);
    assert.ok((store.match(/platformSchemaPromise = null;/g) || []).length >= 2, 'reset when preparing fails');
});
