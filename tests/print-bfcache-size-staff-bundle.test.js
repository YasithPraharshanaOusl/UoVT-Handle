// Tests for: print stylesheet (THM-15), back/forward cache friendliness (LOAD-14), the file-size ratchet (NFR-10)
// and staff pages carrying none of the student scripts (TST-14, with the real server and no database).
// Run with:  npm test      (no database, no browser)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const SKIP = new Set(['node_modules', '.git', 'tests']);

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(rel, out); else out.push(rel);
    }
    return out;
}
const sourceFiles = ['lib', 'api', 'pages', 'component', 'scripts'].flatMap((d) => walk(d)).concat('server.js')
    .filter((f) => /\.(js|jsx|css)$/.test(f));
const lineCount = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

// ---------- THM-15: print ----------
test('print.css is linked for print only, so a screen visitor never waits for it', () => {
    assert.match(read('server.js'), /<link rel=\\?"stylesheet\\?" href=\\?"\/css\/print\.css\\?" media=\\?"print\\?">/);
});

test('print.css: light paper, no controls, no cut rows, outside addresses shown, no hex colours', () => {
    const css = read('pages/css/print.css');
    assert.match(css, /@page\s*\{\s*margin:\s*16mm/);
    assert.match(css, /html, body \{ background: white !important; color: black !important; \}/);
    assert.match(css, /a\[href\^="http"\]::after \{ content: " \(" attr\(href\) "\)"/);
    assert.match(css, /thead \{ display: table-header-group; \}/);
    assert.match(css, /tr, li, figure[^{]*\{ break-inside: avoid; \}/);
    assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/);
});

test('every control the print sheet hides is a real class somewhere in the code (no typos)', () => {
    const css = read('pages/css/print.css');
    const hidden = css.match(/\.app-loading-screen[^{]*\{\s*display: none !important;/)[0];
    const classes = [...hidden.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]);
    assert.ok(classes.length >= 12, classes.join(', '));
    const code = sourceFiles.filter((f) => !f.endsWith('print.css')).map(read).join('\n');
    for (const name of classes) assert.ok(code.includes(name), `no code uses the class ${name}`);
});

// ---------- LOAD-14: back/forward cache ----------
test('no page script listens for unload (it switches off the back/forward cache)', () => {
    const hits = [];
    for (const file of sourceFiles.filter((f) => /\.(js|jsx)$/.test(f))) {
        read(file).split('\n').forEach((line, i) => {
            if (/addEventListener\(\s*['"]unload['"]|\bonunload\s*=/.test(line)) hits.push(`${file}:${i + 1}`);
        });
    }
    assert.deepEqual(hits, []);
});

test('beforeunload is limited to content editors and guards unsaved text', () => {
    const hits = [];
    for (const file of sourceFiles.filter((f) => /\.(js|jsx)$/.test(f))) {
        if (/beforeunload/.test(read(file))) hits.push(file);
    }
    assert.deepEqual(hits.sort(), ['admin-phrase-library.js', 'admin-priority.js', 'resource-access.js', 'resource-studio.js', 'studio-composer.js', 'translator-phrases.js', 'translator-resources.js', 'translator-studio.js'].map(name => path.join('pages', 'js', name)));
    assert.match(read('pages/js/translator-resources.js'), /if \(edits.some\(changed\)\) window.addEventListener/);
    assert.match(read('pages/js/resource-access.js'), /if \(!dirty.size\) window.removeEventListener/);
    const composer = read('pages/js/studio-composer.js');
    assert.match(composer, /if \(dirty \|\| busy\) window.addEventListener\('beforeunload', warnUnsaved\)/);
    assert.match(composer, /else window.removeEventListener\('beforeunload', warnUnsaved\)/);
    assert.match(composer, /busy = false;\s*updateGuard\(\)/);
    assert.match(composer, /sessionStorage.setItem\(storageKey, JSON.stringify\(data\)\);\s*setDirty\(false\)/);
    const studio = read('pages/js/resource-studio.js');
    assert.match(studio, /if [(]value[)] window.addEventListener[(]'beforeunload', warn[)]/);
    assert.match(studio, /else window.removeEventListener[(]'beforeunload', warn[)]/);
    assert.match(studio, /saved = true;\s*dirty[(]false[)]/);
    const adminPhrase = read('pages/js/admin-phrase-library.js');
    assert.match(adminPhrase, /if \(!dirty\(\)\) return;/);
    assert.match(adminPhrase, /if \(dirty\(\)\) window.addEventListener\('beforeunload', warnUnsaved\)/);
    assert.match(adminPhrase, /removeEventListener\('beforeunload', warnUnsaved\)/);
    const site = read('pages/js/admin-priority.js');
    assert.match(site, /if \(!dirty\) window.addEventListener\('beforeunload', warnUnsaved\)/);
    assert.match(site, /removeEventListener\('beforeunload', warnUnsaved\)/);
    const source = read('pages/js/translator-phrases.js');
    assert.match(source, /const warnUnsaved = event => \{\s*if \(!dirty\(\)\) return;/);
    assert.match(read('pages/js/translator-studio.js'), /if \(dirty\.size && !submitting\)/);
});

test('the loader script handles a page that comes back from the cache (pageshow persisted)', () => {
    assert.match(read('pages/js/loading.js'), /addEventListener\('pageshow', event => \{\s*if \(event\.persisted\)/);
});

// ---------- NFR-10: file-size ratchet ----------
const SIZE_LIMIT = 800;
const baseline = JSON.parse(read('tests/file-size-baseline.json'));

test('no new file goes over 800 lines, and a long file never grows past its baseline', () => {
    const problems = [];
    const lowerable = [];
    for (const file of sourceFiles) {
        const lines = lineCount(read(file));
        const key = file.split(path.sep).join('/');
        const limit = baseline[key];
        if (limit === undefined) { if (lines > SIZE_LIMIT) problems.push(`${key}: ${lines} lines, new files stay under ${SIZE_LIMIT} (split it)`); }
        else if (lines > limit) problems.push(`${key}: ${lines} lines, baseline ${limit} (split it, do not grow it)`);
        else if (lines < limit) lowerable.push(`${key} ${limit} -> ${lines}`);
    }
    if (lowerable.length) console.log('# file-size baseline can be lowered: ' + lowerable.join(', '));
    assert.deepEqual(problems, []);
});

test('the baseline lists only files that exist and are still over the limit', () => {
    for (const [file, limit] of Object.entries(baseline)) {
        assert.ok(fs.existsSync(path.join(root, file)), `${file} no longer exists, remove it from the baseline`);
        assert.ok(limit > SIZE_LIMIT, `${file} is within the limit now, remove it from the baseline`);
        assert.ok(lineCount(read(file)) > SIZE_LIMIT, `${file} is within the limit now, remove it from the baseline`);
    }
});

// ---------- TST-14: staff pages carry no student scripts ----------
let child; let base = '';
before(async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: root, env: { PATH: process.env.PATH, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    base = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('server did not start in 20 s')), 20000);
        let text = '';
        child.stdout.on('data', (chunk) => {
            text += chunk;
            const match = /Server running on (http:\/\/localhost:\d+)/.exec(text);
            if (match) { clearTimeout(timer); resolve(match[1]); }
        });
        child.on('exit', (code) => { clearTimeout(timer); reject(new Error('server exited with ' + code)); });
    });
});
after(() => { child?.kill(); });

for (const page of ['/team', '/team/admin/login', '/team/support/login', '/team/support/signup', '/team/develop/login']) {
    test(`staff page ${page} has no student preferences script, chat button or language list; it keeps the loader`, async () => {
        const response = await fetch(base + page, { redirect: 'manual' });
        // the developer sign-in answers 503 (with its form) when there is no database, by design
        assert.ok([200, 503].includes(response.status), String(response.status));
        const html = await response.text();
        assert.doesNotMatch(html, /<script[^>]+src="[^"]*site-preferences\.js/, 'the student preferences script is not loaded');
        assert.doesNotMatch(html, /support-widget|support-bot-trigger|site-translator|site-languages/);
        assert.match(html, /<script[^>]+src="\/js\/loading\.js/);
        assert.match(html, /<script[^>]+src="\/js\/app-runtime\.js/);
        assert.match(html, /\/css\/print\.css[^"]*" media="print"/);
    });
}

test('a public page does carry the preferences script (the check above is not passing for the wrong reason)', async () => {
    const response = await fetch(base + '/about', { redirect: 'manual' });
    const html = await response.text();
    assert.match(html, /<script[^>]+src="[^"]*site-preferences\.js/);
});
