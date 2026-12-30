import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

// A page that imports a file which is not in the project does not fail until somebody opens it (a bare 500). This walks every .js / .jsx file
// of the app and checks that each relative import points at a file that exists.
const root = path.resolve(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'tests', 'public', '.git']);
const files = [];
(function walk(dir) {
    for (const name of readdirSync(dir)) {
        if (SKIP.has(name)) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(js|jsx|mjs)$/.test(name)) files.push(full);
    }
})(root);

test('every relative import in the app points at a file that exists', () => {
    const missing = [];
    for (const file of files) {
        const source = readFileSync(file, 'utf8');
        for (const match of source.matchAll(/(?:^|\n)\s*(?:import\s[^'"`\n]*?from\s*|import\s*\(\s*|export\s[^'"`\n]*?from\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
            // A "?v=..." after the file name only refreshes browser caches; it is not part of the file name.
            const target = path.resolve(path.dirname(file), match[1].split('?')[0]);
            if (!existsSync(target)) missing.push(`${path.relative(root, file)} -> ${match[1]}`);
        }
    }
    assert.deepEqual(missing, []);
    assert.ok(files.length > 100, 'the walk found the app files');
});
