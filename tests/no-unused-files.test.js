// Tests for: IMP-04 (no dead files). Every file in lib/, component/, pages/js/ and pages/css/ must be used by something else.
// A component is used by its tag (<name.comp></name.comp>); other files by their file name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const SKIP = new Set(['node_modules', '.git', 'tests']);
const CODE = /\.(js|jsx|json|css|html|webmanifest)$/;

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (SKIP.has(name)) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full, out); else if (CODE.test(name)) out.push(full);
    }
    return out;
}
const files = walk(root).filter(file => !/package-lock\.json$/.test(file));
const sources = new Map(files.map(file => [file, readFileSync(file, 'utf8')]));
const testSources = readdirSync(path.join(root, 'tests')).filter(n => n.endsWith('.js')).map(n => readFileSync(path.join(root, 'tests', n), 'utf8')).join('\n');

function used(file) {
    const base = path.basename(file);
    const tag = base.endsWith('.comp.jsx') ? `<${base.replace('.comp.jsx', '')}.comp>` : null;
    for (const [other, text] of sources) {
        if (other === file) continue;
        if (text.includes(base) || (tag && text.includes(tag))) return true;
    }
    return testSources.includes(base);
}

test('no file in lib/, component/, pages/js/, pages/css/ is unused', () => {
    const dead = ['lib', 'component', 'pages/js', 'pages/css']
        .flatMap(dir => readdirSync(path.join(root, dir)).map(name => path.join(root, dir, name)))
        .filter(file => statSync(file).isFile() && !used(file))
        .map(file => path.relative(root, file));
    assert.deepEqual(dead, [], 'remove these files or use them');
});
