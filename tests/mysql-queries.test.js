// Tests for: the hand-written MySQL / MariaDB forms of statements that cannot be translated (lib/mysql-queries.js) and the `/*mysql:name*/` markers that select them.
// UNIT tests (no server). That each hand-written form gives the same answer as the PostgreSQL statement is checked on real servers by tests/real-database.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mysqlOverrides, mysqlOverrideNames } from '../lib/mysql-queries.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceFiles = [];
(function walk(dir) {
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'tests' || name.startsWith('.')) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(js|jsx)$/.test(name)) sourceFiles.push(full);
    }
})(root);

const markersUsed = () => {
    const used = new Map();
    for (const file of sourceFiles) {
        if (file.endsWith('lib/mysql-queries.js')) continue;
        for (const match of readFileSync(file, 'utf8').matchAll(/\/\*mysql:([a-z0-9-]+)\*\//g)) used.set(match[1], [...(used.get(match[1]) || []), file.slice(root.length + 1)]);
    }
    return used;
};

test('every /*mysql:name*/ marker in the app names a hand-written MySQL form that exists', () => {
    const names = new Set(mysqlOverrideNames());
    const used = markersUsed();
    assert.ok(used.size >= 15, 'the app uses a good number of hand-written forms');
    for (const [name, files] of used) assert.ok(names.has(name), `marker "${name}" (${files.join(', ')}) has no form in lib/mysql-queries.js`);
});

test('every hand-written MySQL form is used by some statement (no dead code)', () => {
    const used = markersUsed();
    for (const name of mysqlOverrideNames()) assert.ok(used.has(name), `lib/mysql-queries.js has "${name}", but no statement carries /*mysql:${name}*/`);
});

test('the forms are functions, with plain lower-case dashed names', () => {
    for (const [name, handler] of Object.entries(mysqlOverrides)) {
        assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, name);
        assert.equal(typeof handler, 'function', name);
    }
});

test('a marker comes first in its statement (the database module reads it from the start of the text)', () => {
    for (const file of sourceFiles) {
        const text = readFileSync(file, 'utf8');
        for (const match of text.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*?)\/\*mysql:([a-z0-9-]+)\*\//g)) {
            if (file.endsWith('lib/mysql-queries.js')) continue;
            assert.equal(match[2].trim(), '', `${file.slice(root.length + 1)}: /*mysql:${match[3]}*/ must be the first thing in the statement text`);
        }
    }
});

test('only the PostgreSQL side of the app ever needs the marker: it is an ordinary comment there', () => {
    // a /* ... */ comment is valid PostgreSQL at the start of a statement, so the same text runs on both engines
    assert.ok(markersUsed().size > 0);
    assert.ok(!/\/\*mysql:[^*]*\*\/\s*\/\*mysql:/.test(sourceFiles.map(file => readFileSync(file, 'utf8')).join('\n')), 'one marker per statement');
});
