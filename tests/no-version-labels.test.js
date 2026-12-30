// The build number of the improvement plan lives only in plan.md. No other file of the project may carry it
// (code, tests, package files, documents). Words such as "schema version 3" are not that label.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git']);
const SKIP_FILES = new Set(['plan.md', 'package-lock.json', 'no-version-labels.test.js']);
const TEXT = /\.(js|jsx|css|md|json|sql|yml|yaml|txt|webmanifest|example)$|^\.(nvmrc|gitignore)$/;
const LABEL = new RegExp('\\b' + 'versions?' + '\\s+\\d+', 'i');

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        // Third-party font licences (*-OFL.txt) must stay word for word.
        else if (!SKIP_FILES.has(entry.name) && !entry.name.endsWith('-OFL.txt') && TEXT.test(entry.name)) out.push(full);
    }
    return out;
}

test('no file outside plan.md carries a build number', () => {
    const hits = [];
    for (const file of walk(root)) {
        fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, index) => {
            if (!LABEL.test(line)) return;
            if (/schema version|MongoDB schema|platform-schema|node version|npm version/i.test(line)) return;
            hits.push(`${path.relative(root, file)}:${index + 1}`);
        });
    }
    assert.deepEqual(hits, []);
});

test('the status document uses only the words DONE, PARTIAL and TODO for its audit lines', () => {
    const text = fs.readFileSync(path.join(root, 'ROADMAP_STATUS.md'), 'utf8');
    const audit = text.slice(text.indexOf('## Audit against the code'));
    assert.ok(audit.length > 200);
    const lines = audit.split(/\r?\n/).filter((line) => line.startsWith('- '));
    assert.ok(lines.length >= 8);
    for (const line of lines) assert.ok(/\b(DONE|PARTIAL|TODO)\b/.test(line), line);
    // every file named in the audit exists
    for (const match of audit.matchAll(/`([\w./-]+\.(?:js|jsx|md|css))`/g)) {
        assert.ok(fs.existsSync(path.join(root, match[1])), match[1]);
    }
});
