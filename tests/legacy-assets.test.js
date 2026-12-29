// The Smart TV layer: lib/legacy-css.js and lib/legacy-assets.js (the files are lowered when they are served), pages/js/tv-polyfills.js
// (browser features a 2020-2021 TV does not have yet, and the keys of a remote control) and how server.js puts them in the pages.
// 2020 Samsung and LG sets run Chromium 68-69: a script that uses `?.` does not even parse there, so the TV mode never started.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import esbuild from 'esbuild';
import { lowerCss, expandSelectorList, mathFallback, splitTopLevel } from '../lib/legacy-css.js';
import { createLegacyAssets, lowerJs, LEGACY_ASSET_REVISION } from '../lib/legacy-assets.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const jsFiles = fs.readdirSync(path.join(root, 'pages/js')).filter(name => name.endsWith('.js'));
const cssFiles = fs.readdirSync(path.join(root, 'pages/css')).filter(name => name.endsWith('.css'));

// ---------- CSS ----------
test('selector lists: a comma inside (), [] or a string does not split', () => {
    assert.deepEqual(splitTopLevel('a, :is(b, c), [x="1,2"], d', ','), ['a', ' :is(b, c)', ' [x="1,2"]', ' d']);
});

test(':is(), :where() and :not(a, b) become plain selectors an old browser keeps', () => {
    assert.deepEqual(expandSelectorList(':is(a, b) c'), ['a c', 'b c']);
    assert.deepEqual(expandSelectorList('.x :where(.a, .b) > p'), ['.x .a > p', '.x .b > p']);
    assert.deepEqual(expandSelectorList('.x :not(.a, .b)'), ['.x :not(.a):not(.b)']);
    assert.deepEqual(expandSelectorList('.public-filters :is(select, input, button)'), ['.public-filters select', '.public-filters input', '.public-filters button']);
    assert.deepEqual(expandSelectorList('p:not(.a)'), ['p:not(.a)'], 'a single :not() is already plain CSS');
    // the tone rules of the banners multiply (7 x 3 x 6): they must still be expanded, not dropped
    const tones = 'html:is([data-tone=a], [data-tone=b], [data-tone=c], [data-tone=d], [data-tone=e], [data-tone=f], [data-tone=g]) :is(.x, .y, .z) :is(h1, h2, p, .e, .f, .g)';
    assert.equal(expandSelectorList(tones).length, 126);
    assert.throws(() => expandSelectorList(Array.from({ length: 201 }, (_, i) => '.a' + i + ' :is(.x)').join(',')), /too long/);
});

test('min(), max() and clamp() get a plain length first, for a browser before Chromium 79', () => {
    assert.equal(mathFallback('min(100%, 17rem)'), '17rem');
    assert.equal(mathFallback('clamp(16px, 1.25vw, 20px)'), '20px', '1.25vw is 24px on a 1920 px screen, so the top of the range');
    assert.equal(mathFallback('clamp(16px, 0.5vw, 20px)'), '16px');
    assert.equal(mathFallback('max(2rem, 3vh)'), '3vh');
    assert.equal(mathFallback('calc(100% - 32px)'), null, 'nothing to replace');
    assert.equal(mathFallback('min(100%, var(--w))'), null, 'a variable cannot be resolved here');
    const css = lowerCss('.c{width:min(100%,20rem);padding:clamp(24px,3.5vw,56px)}');
    assert.match(css, /\.c\{width:20rem;width: ?min\(100%, ?20rem\);padding:56px;padding: ?clamp\(/, 'the fallback line comes first, the modern line after it wins where it is understood');
});

test('flex gap: spacing rules for a browser that ignores it (the class is set by tv-polyfills.js)', () => {
    const row = lowerCss('.a{display:flex;gap:8px}');
    assert.match(row, /html\.no-flex-gap \.a > \* \+ \*\{margin-left:8px\}/);
    const wrap = lowerCss('.d{display:flex;flex-wrap:wrap;gap:4px 8px}');
    assert.match(wrap, /html\.no-flex-gap \.d > \* \+ \*\{margin-left:8px\}/);
    assert.match(wrap, /html\.no-flex-gap \.d > \*\{margin-bottom:4px\}/);
    assert.match(lowerCss('.e{display:flex;flex-direction:column;gap:6px}'), /html\.no-flex-gap \.e > \* \+ \*\{margin-top:6px\}/);
    assert.match(lowerCss('.r{display:flex;flex-direction:row-reverse;gap:6px}'), /margin-right:6px/);
    assert.doesNotMatch(lowerCss('.g{display:grid;gap:8px}'), /no-flex-gap/, 'grid gap works in Chromium 68');
    // a later rule that only changes the gap (inside @media) uses the direction of the first one
    assert.match(lowerCss('.a{display:flex;gap:8px}@media (min-width:600px){.a{gap:12px}}'), /@media[^{]*\{\.a\{gap: ?12px\}html\.no-flex-gap \.a > \* \+ \*\{margin-left:12px\}\}/);
    // `margin-left:auto` (push to the far edge) must still win over the spacing rule
    const pushed = lowerCss('.bar{display:flex;gap:8px}.bar .end{margin-left:auto}');
    assert.ok(pushed.indexOf('html.no-flex-gap .bar .end{margin-left:auto}') > pushed.indexOf('html.no-flex-gap .bar > * + *'));
});

test('newer CSS is lowered, strings with a brace do not break a rule, and a bad rule is left as it is', () => {
    assert.match(lowerCss('.f{position:absolute;inset:0}'), /top: ?0;right: ?0;bottom: ?0;left: ?0/);
    assert.match(lowerCss('.a{inset:0 auto 0 0}'), /\.a\{top:0;right:auto;bottom:0;left:0;inset: ?0 auto 0 0\}/, 'a list esbuild leaves is written out, the original line follows');
    assert.match(lowerCss('.b{inset:auto var(--sp-3) 0}'), /top:auto;right:var\(--sp-3\);bottom:0;left:var\(--sp-3\)/, 'three values: top, left and right, bottom');
    assert.match(lowerCss('.c{inset:1px 2px !important}'), /top: ?1px !important;right: ?2px !important;bottom: ?1px !important;left: ?2px !important/);
    assert.match(lowerCss('.q::after{content:"}{";display:flex;gap:4px}'), /content: ?"}\{"/);
    assert.equal(typeof lowerCss('a{color:red}'), 'string');
    assert.equal(typeof lowerCss('a{color:red'), 'string', 'a half-written rule does not stop the conversion');
});

// The stylesheets that student, public and sign-in pages link.
function studentStyles() {
    const sources = [];
    for (const dir of ['pages', 'component']) for (const name of fs.readdirSync(path.join(root, dir))) if (/\.(?:jsx|js)$/.test(name)) sources.push(dir + '/' + name);
    sources.push('lib/public-resources.js', 'lib/legal-page.js', 'server.js');
    const found = new Set();
    for (const file of sources) for (const match of read(file).matchAll(/\/css\/([A-Za-z0-9._-]+\.css)/g)) if (cssFiles.includes(match[1])) found.add(match[1]);
    return [...found].sort();
}

test('every stylesheet converts, and none keeps a selector or value that Chromium 68 throws away', () => {
    const student = studentStyles();
    for (const name of ['theme.css', 'student-responsive.css', 'public-resources.css', 'student-kit.css', 'library-cards.css', 'dashboard-calm.css', 'banners.css']) assert.ok(student.includes(name), name + ' is linked by a student page');
    for (const name of cssFiles) {
        const out = lowerCss(read('pages/css/' + name));
        assert.doesNotMatch(out, /:(?:is|where)\(/, name + ': :is()/:where() left in a selector');
        assert.doesNotMatch(out, /:not\([^()]*,/, name + ': a :not() list left');
        const insets = (out.match(/[{;]\s*inset\s*:/g) || []).length;
        const written = (out.match(/top:[^;}]*;right:[^;}]*;bottom:[^;}]*;left:[^;}]*;\s*inset\s*:/g) || []).length;
        assert.equal(written, insets, name + ': an inset line has no top, right, bottom and left before it');
    }
});

// ---------- JavaScript ----------
test('every script converts to code Chromium 68 can read, and converting twice changes nothing', () => {
    for (const name of jsFiles) {
        const once = lowerJs(read('pages/js/' + name));
        assert.equal(lowerJs(once), once, name + ': a second conversion still found something to lower');
    }
    assert.equal(lowerJs('var a = b?.c ?? 1;').includes('?.'), false);
    assert.equal(lowerJs('var a = b?.c ?? 1;').includes('??'), false);
    assert.ok(jsFiles.length >= 40, 'the scripts were found');
});

// The scripts that student, public and sign-in pages load. (Staff pages are used on computers.)
function studentScripts() {
    const sources = [];
    const add = dir => { for (const name of fs.readdirSync(path.join(root, dir))) { const stat = fs.statSync(path.join(root, dir, name)); if (stat.isFile() && /\.(?:jsx|js)$/.test(name)) sources.push(dir + '/' + name); } };
    add('pages'); add('component');
    sources.push('lib/public-resources.js', 'server.js');
    const found = new Set();
    for (const file of sources) for (const match of read(file).matchAll(/\/js\/([A-Za-z0-9._-]+\.js)/g)) if (jsFiles.includes(match[1])) found.add(match[1]);
    return [...found].sort();
}

test('the scripts of the student pages are found (the audits below depend on it)', () => {
    const scripts = studentScripts();
    for (const name of ['tv-dpad.js', 'portal-menu.js', 'library.js', 'dashboard.js', 'public-page.js', 'student-kit.js', 'tv-keypad.js', 'tv-polyfills.js']) {
        assert.ok(scripts.includes(name), name + ' is loaded by a student page');
    }
});

// Browser features that arrived after Chromium 68: either tv-polyfills.js adds them, or the student scripts must not use them.
const POLYFILLED = {
    'Object.fromEntries': /\bObject\.fromEntries\b/, 'Object.hasOwn': /\bObject\.hasOwn\b/, 'Array flat': /\.flat\(/, 'Array flatMap': /\.flatMap\(/,
    'at()': /\.at\(\s*-?[\w.]+\s*\)/, 'replaceAll': /\.replaceAll\(/, 'matchAll': /\.matchAll\(/, 'Promise.allSettled': /\bPromise\.allSettled\b/,
    'replaceChildren': /\.replaceChildren\(/, 'toggleAttribute': /\.toggleAttribute\(/, 'requestSubmit': /\.requestSubmit\(/,
    'Intl.RelativeTimeFormat': /\bIntl\.RelativeTimeFormat\b/, 'globalThis': /\bglobalThis\b/, 'queueMicrotask': /\bqueueMicrotask\(/
};
const NOT_AVAILABLE = {
    structuredClone: /\bstructuredClone\(/, 'AbortSignal.timeout': /\bAbortSignal\.timeout\b/, findLast: /\.findLast(?:Index)?\(/,
    'toSorted/toReversed': /\.(?:toSorted|toReversed|toSpliced)\(/, 'Object.groupBy': /\bObject\.groupBy\b/, randomUUID: /\.randomUUID\(/,
    'Array.fromAsync': /\bArray\.fromAsync\b/, 'structured Error cause': /new Error\([^)]*\{\s*cause\b/, 'top-level await': /^await\s/m
};

test('student scripts use only browser features a 2020 TV has, or that tv-polyfills.js adds', () => {
    const polyfills = read('pages/js/tv-polyfills.js');
    const defined = {
        'Object.fromEntries': "define(Object, 'fromEntries'", 'Object.hasOwn': "define(Object, 'hasOwn'", 'Array flat': "define(Array.prototype, 'flat'", 'Array flatMap': "define(Array.prototype, 'flatMap'",
        'at()': "define(Array.prototype, 'at'", replaceAll: "'replaceAll'", matchAll: "'matchAll'", 'Promise.allSettled': "define(Promise, 'allSettled'",
        replaceChildren: "'replaceChildren'", toggleAttribute: "'toggleAttribute'", requestSubmit: "'requestSubmit'", 'Intl.RelativeTimeFormat': 'Intl.RelativeTimeFormat =',
        globalThis: 'root.globalThis = root', queueMicrotask: 'root.queueMicrotask'
    };
    assert.deepEqual(Object.keys(defined).sort(), Object.keys(POLYFILLED).sort(), 'every feature in the list has a matching definition to look for');
    for (const [feature, marker] of Object.entries(defined)) assert.ok(polyfills.includes(marker), feature + ' is in tv-polyfills.js');
    for (const name of studentScripts()) {
        const code = read('pages/js/' + name).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        for (const [feature, pattern] of Object.entries(NOT_AVAILABLE)) assert.doesNotMatch(code, pattern, `${name} uses ${feature}, which a 2020 TV browser does not have and tv-polyfills.js does not add`);
    }
});

test('inline scripts of the student and public pages need no newer syntax (they are written into the page, so nothing converts them)', () => {
    const files = [];
    for (const dir of ['pages', 'component']) for (const name of fs.readdirSync(path.join(root, dir))) if (/\.(?:jsx|js)$/.test(name)) files.push(dir + '/' + name);
    files.push('lib/public-resources.js', 'lib/legal-page.js', 'pages/js/theme-boot.js');
    let blocks = 0;
    for (const file of files) {
        const text = file.endsWith('theme-boot.js') ? '<script>' + read(file) + '</script>' : read(file);
        for (const match of text.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="(?:application\/(?:ld\+)?json|importmap|speculationrules)")[^>]*>([\s\S]*?)<\/script>/g)) {
            // a ${...} placeholder of the page template becomes a plain value
            let body = '', i = 0;
            const source = match[1];
            while (i < source.length) {
                if (source[i] === '$' && source[i + 1] === '{') {
                    let depth = 0, j = i + 1;
                    for (; j < source.length; j += 1) { if (source[j] === '{') depth += 1; else if (source[j] === '}') { depth -= 1; if (depth === 0) break; } }
                    body += '0'; i = j + 1;
                } else body += source[i++];
            }
            const modern = esbuild.transformSync(body, { loader: 'js', minify: true, target: 'esnext' }).code;
            const old = esbuild.transformSync(body, { loader: 'js', minify: true, target: 'chrome68' }).code;
            assert.equal(old, modern, `${file}: an inline script uses syntax that Chromium 68 cannot read (write it with plain checks)`);
            blocks += 1;
        }
    }
    assert.ok(blocks >= 5, 'the inline scripts were found: ' + blocks);
});

// ---------- the middleware ----------
async function serve(pagesDir, options, extra) {
    const app = express();
    app.use(createLegacyAssets({ pagesDir, ...options }));
    app.use((req, res) => res.status(200).send('NEXT:' + req.path)); // what express.static would answer when the middleware steps aside
    if (extra) extra(app);
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return { base: 'http://127.0.0.1:' + server.address().port, close: () => new Promise(resolve => server.close(resolve)) };
}

test('/js and /css files are served lowered, with a validator, and a repeat visit gets 304', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ullms-legacy-'));
    fs.mkdirSync(path.join(dir, 'js')); fs.mkdirSync(path.join(dir, 'css'));
    fs.writeFileSync(path.join(dir, 'js', 'a.js'), 'window.x = (window.y?.z ?? 5);');
    fs.writeFileSync(path.join(dir, 'js', 'broken.js'), 'var = ;');
    fs.writeFileSync(path.join(dir, 'css', 'a.css'), '.a{display:flex;gap:8px}:is(h1,h2){margin:0}');
    const { base, close } = await serve(dir, { cacheControl: req => (req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache') });
    try {
        const js = await fetch(base + '/js/a.js?v=abc');
        assert.equal(js.status, 200);
        assert.match(js.headers.get('content-type'), /^text\/javascript; charset=utf-8$/);
        assert.equal(js.headers.get('cache-control'), 'public, max-age=31536000, immutable');
        const body = await js.text();
        assert.doesNotMatch(body, /\?\.|\?\?/);
        const etag = js.headers.get('etag');
        assert.match(etag, /^"[0-9a-f]{20}"$/);
        assert.equal((await fetch(base + '/js/a.js', { headers: { 'If-None-Match': etag } })).status, 304);
        assert.equal((await fetch(base + '/js/a.js', { headers: { 'If-None-Match': '"other"' } })).status, 200);
        assert.equal((await fetch(base + '/js/a.js')).headers.get('cache-control'), 'no-cache');
        const head = await fetch(base + '/js/a.js', { method: 'HEAD' });
        assert.equal(head.status, 200);
        assert.equal(await head.text(), '');

        const css = await fetch(base + '/css/a.css');
        assert.match(css.headers.get('content-type'), /^text\/css; charset=utf-8$/);
        const cssText = await css.text();
        assert.match(cssText, /html\.no-flex-gap \.a > \* \+ \*\{margin-left:8px\}/);
        assert.match(cssText, /h1,h2\{margin: ?0\}|h1, ?h2\{margin: ?0\}/);

        // a file that cannot be converted, a file that is missing, other folders, other methods and a wrong extension: left to the static handler
        assert.equal(await (await fetch(base + '/js/broken.js')).text(), 'NEXT:/js/broken.js');
        assert.equal(await (await fetch(base + '/js/missing.js')).text(), 'NEXT:/js/missing.js');
        assert.equal(await (await fetch(base + '/js/sub/a.js')).text(), 'NEXT:/js/sub/a.js');
        assert.equal(await (await fetch(base + '/js/..%2Fa.js')).text().then(text => text.startsWith('NEXT:')), true);
        assert.equal(await (await fetch(base + '/images/a.js')).text(), 'NEXT:/images/a.js');
        assert.equal(await (await fetch(base + '/css/a.js')).text(), 'NEXT:/css/a.js');
        assert.equal(await (await fetch(base + '/js/a.js', { method: 'POST' })).text(), 'NEXT:/js/a.js');
    } finally { await close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a changed file is converted again (the copy in memory is kept per file version)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ullms-legacy-'));
    fs.mkdirSync(path.join(dir, 'js'));
    const file = path.join(dir, 'js', 'a.js');
    fs.writeFileSync(file, 'var a = 1;');
    const { base, close } = await serve(dir, {});
    try {
        const first = await fetch(base + '/js/a.js');
        const firstTag = first.headers.get('etag');
        assert.match(await first.text(), /var a = 1/);
        fs.writeFileSync(file, 'var a = 22;');
        fs.utimesSync(file, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
        const second = await fetch(base + '/js/a.js');
        assert.match(await second.text(), /var a = 22/);
        assert.notEqual(second.headers.get('etag'), firstTag);
    } finally { await close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('server.js uses the middleware before the static files, adds the revision to the asset hash, and loads the polyfills first on non-staff pages', () => {
    const server = read('server.js');
    assert.match(server, /import \{ createLegacyAssets, LEGACY_ASSET_REVISION \} from '\.\/lib\/legacy-assets\.js';/);
    assert.ok(server.indexOf('createLegacyAssets({') > 0 && server.indexOf('createLegacyAssets({') < server.indexOf('express.static(pagesDir'), 'the lowered copy is answered before the raw file');
    assert.match(server, /\.update\(LEGACY_ASSET_REVISION\)/, 'a change of the conversion rules changes every ?v= link');
    assert.match(server, /const head = \(staffPage \? '' : '<script src="\/js\/tv-polyfills\.js"><\/script>'\) \+ earlyStyle/, 'first in <head>, before the theme script and every other script');
    assert.equal(typeof LEGACY_ASSET_REVISION, 'string');
});

// ---------- tv-polyfills.js in a bare browser ----------
// A new context has its own Object, Array, String and Promise, so the features can be taken away before the file runs.
function oldBrowser({ gapWorks = false, panel = null } = {}) {
    const listeners = [];
    class Node { constructor() { this.children = []; this.attributes = {}; this.firstChild = null; } removeChild(child) { this.children = this.children.filter(item => item !== child); this.firstChild = this.children[0] || null; } append(...items) { for (const item of items) this.children.push(item); this.firstChild = this.children[0] || null; } hasAttribute(name) { return name in this.attributes; } setAttribute(name, value) { this.attributes[name] = String(value); } removeAttribute(name) { delete this.attributes[name]; } }
    class FakeElement extends Node { constructor() { super(); this.style = {}; this.classList = { added: [], add: name => this.classList.added.push(name) }; } appendChild(child) { this.append(child); return child; } get scrollHeight() { return gapWorks ? 1 : 0; } }
    class FakeFragment extends Node {}
    class FakeForm extends Node { constructor() { super(); this.valid = true; this.submitted = 0; this.events = []; this.prevent = false; } checkValidity() { return this.valid; } reportValidity() { this.reported = true; } dispatchEvent(event) { this.events.push(event); return !event.defaultPrevented; } submit() { this.submitted += 1; } }
    const documentElement = new FakeElement();
    const context = vm.createContext({});
    const document = {
        createElement: () => new FakeElement(), documentElement,
        querySelector: selector => { document.lastSelector = selector; return panel; }, activeElement: null,
        createEvent: () => ({ initEvent() {} })
    };
    Object.assign(context, {
        document, Element: FakeElement, DocumentFragment: FakeFragment, HTMLFormElement: FakeForm, listeners,
        Event: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
        KeyboardEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } }
    });
    vm.runInContext(`var window = this; window.addEventListener = function (type, handler, capture) { listeners.push({ type: type, handler: handler, capture: capture }); };
        delete Object.fromEntries; delete Object.hasOwn; delete Array.prototype.flat; delete Array.prototype.flatMap; delete Array.prototype.at;
        delete String.prototype.at; delete String.prototype.replaceAll; delete String.prototype.matchAll; delete Promise.allSettled; delete Intl.RelativeTimeFormat;
        delete this.globalThis; delete this.queueMicrotask;`, context);
    vm.runInContext(read('pages/js/tv-polyfills.js'), context);
    return { context, listeners, documentElement, FakeForm, FakeElement, document };
}

test('tv-polyfills.js adds the missing features, and the added ones behave like the real ones', async () => {
    const { context } = oldBrowser();
    const run = code => vm.runInContext(code, context);
    assert.equal(run('typeof globalThis'), 'object');
    assert.equal(run('typeof queueMicrotask'), 'function');
    assert.equal(run('JSON.stringify(Object.fromEntries([["a", 1], ["b", 2]]))'), '{"a":1,"b":2}');
    assert.equal(run('Object.hasOwn({ a: 1 }, "a") && !Object.hasOwn({ a: 1 }, "toString")'), true);
    assert.equal(run('JSON.stringify([1, [2, [3, [4]]]].flat())'), '[1,2,[3,[4]]]');
    assert.equal(run('JSON.stringify([1, [2, [3, [4]]]].flat(Infinity))'), '[1,2,3,4]');
    assert.equal(run('JSON.stringify([1, 2].flatMap(function (x) { return [x, x * 10]; }))'), '[1,10,2,20]');
    assert.equal(run('[10, 20, 30].at(-1)'), 30);
    assert.equal(run('[10, 20, 30].at(5)'), undefined);
    assert.equal(run('"abc".at(-2)'), 'b');
    assert.equal(run('"a-b-c".replaceAll("-", "+")'), 'a+b+c');
    assert.equal(run('"aXbx".replaceAll(/x/gi, "_")'), 'a_b_');
    assert.equal(run('"a.b.c".replaceAll(".", function () { return "!"; })'), 'a!b!c', 'a text with a dot is not read as a pattern');
    assert.throws(() => run('"a".replaceAll(/a/, "b")'), { name: 'TypeError' });
    assert.equal(run('JSON.stringify(Array.from("a1b22".matchAll(/\\d+/g), function (m) { return m[0]; }))'), '["1","22"]');
    assert.equal(run('JSON.stringify(Array.from("ab".matchAll(/x*/g)).length)'), '3', 'an empty match does not loop for ever');
    const settled = await run('Promise.allSettled([Promise.resolve(1), Promise.reject(new Error("no"))]).then(function (list) { return list.map(function (item) { return item.status + (item.value || (item.reason && item.reason.message)); }).join(); })');
    assert.equal(settled, 'fulfilled1,rejectedno');
    assert.equal(run('new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-1, "day")'), 'yesterday');
    assert.equal(run('new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(0, "day")'), 'today');
    assert.equal(run('new Intl.RelativeTimeFormat("en").format(3, "days")'), 'in 3 days');
    assert.equal(run('new Intl.RelativeTimeFormat("en").format(-2, "hour")'), '2 hours ago');
    assert.equal(run('new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-1, "month")'), 'last month');
});

test('tv-polyfills.js leaves a browser that has the features alone', () => {
    const context = vm.createContext({ queueMicrotask: () => {}, window: null, document: { createElement: () => ({ style: {}, appendChild() {}, scrollHeight: 1 }), documentElement: { appendChild() {}, removeChild() {}, classList: { add() { throw new Error('class added'); } } }, querySelector: () => null }, Element: class {} });
    context.window = context;
    context.addEventListener = () => {};
    const before = vm.runInContext('[Object.fromEntries, Object.hasOwn, Array.prototype.flat, String.prototype.replaceAll, Promise.allSettled, Intl.RelativeTimeFormat, globalThis.queueMicrotask]', context);
    vm.runInContext(read('pages/js/tv-polyfills.js'), context);
    const after = vm.runInContext('[Object.fromEntries, Object.hasOwn, Array.prototype.flat, String.prototype.replaceAll, Promise.allSettled, Intl.RelativeTimeFormat, globalThis.queueMicrotask]', context);
    before.forEach((fn, index) => assert.equal(after[index], fn));
});

test('tv-polyfills.js: replaceChildren, toggleAttribute and requestSubmit exist on the DOM and do their job', () => {
    const { context, FakeForm, FakeElement } = oldBrowser();
    const element = new FakeElement();
    element.append('old-1', 'old-2');
    element.removeChild = function (child) { this.children = this.children.filter(item => item !== child); this.firstChild = this.children[0] || null; };
    element.replaceChildren('new-1');
    assert.deepEqual(element.children, ['new-1']);
    element.replaceChildren();
    assert.deepEqual(element.children, []);
    assert.equal(element.toggleAttribute('hidden'), true);
    assert.equal(element.hasAttribute('hidden'), true);
    assert.equal(element.toggleAttribute('hidden'), false);
    assert.equal(element.toggleAttribute('hidden', true), true);
    assert.equal(element.toggleAttribute('hidden', true), true);
    assert.equal(element.toggleAttribute('hidden', false), false);
    assert.equal(element.hasAttribute('hidden'), false);

    const form = new FakeForm();
    form.requestSubmit();
    assert.equal(form.events.length, 1);
    assert.equal(form.events[0].type, 'submit');
    assert.equal(form.events[0].cancelable, true);
    assert.equal(form.submitted, 1, 'a submit nobody cancelled goes on');
    const blocked = new FakeForm();
    blocked.valid = false;
    blocked.requestSubmit();
    assert.equal(blocked.events.length, 0);
    assert.equal(blocked.submitted, 0);
    assert.equal(blocked.reported, true, 'an invalid form shows its messages and does not submit');
    assert.ok(context);
});

test('tv-polyfills.js repairs the keys of a remote control before any other keydown listener sees them', () => {
    const { listeners } = oldBrowser();
    const keydown = listeners.filter(item => item.type === 'keydown');
    assert.equal(keydown.length, 1);
    assert.equal(keydown[0].capture, true, 'a capture listener on window runs first');
    const press = init => { const event = { key: '', keyCode: 0, prevented: 0, stopped: 0, preventDefault() { this.prevented += 1; }, stopImmediatePropagation() { this.stopped += 1; }, ...init }; keydown[0].handler(event); return event; };
    assert.equal(press({ key: '', keyCode: 37 }).key, 'ArrowLeft');
    assert.equal(press({ key: 'Unidentified', keyCode: 38 }).key, 'ArrowUp');
    assert.equal(press({ key: undefined, keyCode: 39 }).key, 'ArrowRight');
    assert.equal(press({ key: '', keyCode: 40 }).key, 'ArrowDown');
    assert.equal(press({ key: '', keyCode: 13 }).key, 'Enter');
    assert.equal(press({ key: '', keyCode: 27 }).key, 'Escape');
    assert.equal(press({ key: 'Left', keyCode: 37 }).key, 'ArrowLeft', 'older browsers name the arrows Left, Right, Up and Down');
    assert.equal(press({ key: 'Down', keyCode: 40 }).key, 'ArrowDown');
    assert.equal(press({ key: 'Esc', keyCode: 27 }).key, 'Escape');
    assert.equal(press({ key: 'Spacebar', keyCode: 32 }).key, ' ');
    assert.equal(press({ key: 'a', keyCode: 65 }).key, 'a', 'a key that is already right is not touched');
    assert.equal(press({ key: 'ArrowLeft', keyCode: 37 }).key, 'ArrowLeft');
    assert.equal(press({ key: 'x', keyCode: 37 }).key, 'x', 'a named key is trusted over its code');
});

test('Back on a remote closes the open panel first; with nothing open it is left to the browser', () => {
    const none = oldBrowser();
    for (const init of [{ key: 'BrowserBack', keyCode: 0 }, { key: '', keyCode: 461 }, { key: '', keyCode: 10009 }, { key: 'GoBack' }, { key: 'XF86Back' }, { key: '', keyCode: 166 }, { key: '', keyCode: 4 }]) {
        const event = { key: '', keyCode: 0, prevented: 0, preventDefault() { this.prevented += 1; }, stopImmediatePropagation() { this.stopped = true; }, ...init };
        none.listeners.find(item => item.type === 'keydown').handler(event);
        assert.equal(event.prevented, 0, JSON.stringify(init) + ': no panel is open, so the browser goes back as usual');
    }
    const dispatched = [];
    const panel = { contains: () => false, dispatchEvent: event => { dispatched.push(event); return true; } };
    const open = oldBrowser({ panel });
    const event = { key: '', keyCode: 10009, prevented: 0, preventDefault() { this.prevented += 1; }, stopImmediatePropagation() { this.stopped = true; } };
    open.listeners.find(item => item.type === 'keydown').handler(event);
    assert.equal(event.prevented, 1);
    assert.equal(event.stopped, true, 'no other listener also sees the Back key');
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].key, 'Escape', 'the panel closes the way it does for the Escape key');
    for (const selector of ['#libraryDetails', '#bellPanel', '.site-preference-panel', '.support-panel', '.student-shortcuts-shade', '.tv-select-shade', '.tv-keypad-shade']) {
        assert.ok(open.document.lastSelector.includes(selector + ':not([hidden])'), selector + ' counts as an open panel');
    }
});

test('the class no-flex-gap is set only when the browser puts no space between flex items', () => {
    const old = oldBrowser({ gapWorks: false });
    assert.deepEqual(old.documentElement.classList.added, ['no-flex-gap']);
    const modern = oldBrowser({ gapWorks: true });
    assert.deepEqual(modern.documentElement.classList.added, []);
});

test('legacy-converted settings panel can read music state with no explicit argument', () => {
    const source = read('pages/js/site-preferences.js');
    const start = source.indexOf('    function syncMusicControls(');
    const end = source.indexOf("    window.addEventListener('ullms:special-theme-music-state'", start);
    assert.ok(start >= 0 && end > start);
    const code = lowerJs(source.slice(start, end));
    const input = {}, volume = { setAttribute() {} }, output = {}, status = {};
    const row = { querySelector: () => output };
    const nodes = { '[data-pref-music]': input, '[data-pref-volume]': volume, '.site-pref-volume': row, '[data-pref-music-status]': status };
    const player = { volume: .42, getMusicState() { return { playing: true, pending: false, volume: this.volume }; } };
    const window = { ullmsNewYearExperience: player };
    const sync = vm.runInNewContext(code + '\nsyncMusicControls;', { panel: { querySelector: s => nodes[s] }, window });
    sync();
    assert.equal(input.checked, true);
    assert.equal(volume.value, '42');
    sync(null);
    assert.equal(input.disabled, true);
    delete window.ullmsNewYearExperience;
    sync();
    assert.equal(input.disabled, true);
});
