// Regression tests for errors that only showed up in a real browser or on a failure path:
//  1. a pattern="..." attribute the browser cannot compile (console: "Pattern attribute value ... is not a valid regular expression"),
//  2. the Developer dashboard's "unavailable" page, which stopped on a missing escapeHtml,
//  3. the unread-badge request that the browser console showed as a 403 error on the developer's very first page.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { createPageRenderer } from '../lib/page-renderer.js';
import { layout as developerLayout } from '../lib/developer-ui.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(dir) {
    return readdirSync(dir).flatMap(name => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) return name === 'css' || name === 'node_modules' ? [] : sourceFiles(full);
        return /\.(?:js|jsx)$/.test(name) ? [full] : [];
    });
}

// The text a browser really receives: a pattern written inside a template literal loses a single backslash ("\-" arrives as "-").
// `times` is how often the text is read as a template literal: a component's markup is read twice (once by its own file, once inside the page).
function cook(raw, times = 1) {
    let text = raw;
    for (let round = 0; round < times; round += 1) text = new Function('return `' + text + '`')();
    return text;
}

// Browsers compile a pattern with the strict "v" flag: a hyphen at the end of [...] ("[A-Za-z0-9._-]") is an error there, "\\-" is not.
const compiles = value => { new RegExp('^(?:' + value + ')$', 'v'); };

test('the strict browser mode rejects a hyphen at the end of a bracket group, and accepts it written safely', () => {
    assert.throws(() => compiles('[A-Za-z0-9._-]{3,32}'));
    assert.doesNotThrow(() => compiles('[A-Za-z0-9._\\-]{3,32}'));
    assert.doesNotThrow(() => compiles('(?:[A-Za-z0-9._]|-){3,32}'));
});

test('every fixed pattern="..." attribute in the markup is a valid expression for the browser', () => {
    let checked = 0;
    for (const dir of ['lib', 'pages', 'component', 'api']) {
        for (const file of sourceFiles(path.join(root, dir))) {
            const source = readFileSync(file, 'utf8');
            for (const match of source.matchAll(/\bpattern="([^"$]*)"/g)) {
                const value = cook(match[1], dir === 'component' ? 2 : 1);
                assert.doesNotThrow(() => compiles(value), `${path.relative(root, file)}: pattern="${value}" is not valid in the browser`);
                checked += 1;
            }
        }
    }
    assert.ok(checked >= 8, 'the usernames, the sign-in code and the confirmation words were found');
});

test('the sign-up form: its username pattern survives both times the markup is read, and still checks the same names', async () => {
    const compiled = await esbuild.transform(readFileSync(path.join(root, 'component', 'signup.comp.jsx'), 'utf8'), { loader: 'jsx', format: 'esm', target: 'node20' });
    const component = await import('data:text/javascript;base64,' + Buffer.from(compiled.code).toString('base64'));
    const markup = cook(component.default(), 1); // what the page file then reads a second time
    const field = /<input[^>]*\bname="username"[^>]*>/.exec(markup);
    assert.ok(field, 'the username box is in the form');
    const written = /\bpattern="([^"]*)"/.exec(field[0]);
    assert.ok(written, 'the username box has a pattern');
    const pattern = new RegExp('^(?:' + written[1] + ')$', 'v');
    for (const name of ['abc', 'Ab.c-d_9', 'x'.repeat(32)]) assert.ok(pattern.test(name), name);
    for (const name of ['ab', 'a b', 'abc!', 'x'.repeat(33), '']) assert.ok(!pattern.test(name), JSON.stringify(name));
});

test('the Developer dashboard shows its "unavailable" page when something fails, instead of failing again', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/develop/dashboard');
    const response = { headersSent: false, code: 0, body: '', status(code) { this.code = code; return this; }, send(body) { this.body = body; return this; } };
    const request = { method: 'GET', app: { locals: { portalStore: {}, devUi: {}, developerAuth: { require: async () => { throw new Error('boom <b>'); } } } } };
    const log = console.error;
    console.error = () => {};
    try {
        await handler(request, response);
    } finally {
        console.error = log;
    }
    assert.equal(response.code, 503);
    assert.match(response.body, /<h1>Control center unavailable<\/h1>/);
    assert.match(response.body, /<title>[^<]*Control center unavailable/);
    assert.doesNotMatch(response.body, /boom/, 'the error text itself is never shown');
});

test('the Developer layout asks for the unread badge, except on the first-sign-in page where every call is refused until new details are chosen', () => {
    const page = { title: 'Details', active: 'account', username: 'dev', body: '' };
    assert.match(developerLayout(page), /\/team\/develop\/api\/navigation-counts/);
    const forced = developerLayout({ ...page, pollCounts: false });
    assert.doesNotMatch(forced, /navigation-counts/);
    assert.match(forced, /data-nav-badge="collaboration"/, 'the menu itself is unchanged');
    assert.match(readFileSync(path.join(root, 'pages', 'team', 'develop', 'account.jsx'), 'utf8'), /pollCounts: !forced/);
});
