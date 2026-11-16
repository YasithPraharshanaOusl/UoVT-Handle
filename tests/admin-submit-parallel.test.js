// Tests for: the admin "add resource" page asks settings, departments and categories together.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const DELAY = 60;

process.env.ADMIN_USERNAME = 'admin';

async function run({ settings = {} } = {}) {
    const log = [];
    const slow = (name, value) => async () => { log.push(`start ${name}`); await wait(DELAY); log.push(`end ${name}`); return value; };
    const store = {
        initialize: async () => {},
        getSystemSettings: slow('settings', settings),
        getActiveDepartments: slow('departments', []),
        getResourceCategories: slow('categories', []),
        getSession: async () => 'admin'
    };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/admin/submit');
    const out = { html: '', status: 200 };
    const res = { send(b) { out.html = b; return this; }, status(c) { out.status = c; return this; }, redirect(c) { out.status = c; return this; }, setHeader() {}, json(b) { out.html = JSON.stringify(b); return this; } };
    const req = { method: 'GET', body: {}, query: {}, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store } } };
    const started = Date.now();
    await handler(req, res);
    return { ...out, log, took: Date.now() - started };
}

test('admin submit page: the three reads start together (one wait, not two)', async () => {
    const page = await run();
    assert.equal(page.status, 200);
    assert.ok(page.took < DELAY * 1.9, `took ${page.took} ms; two in a row would be ${DELAY * 2}+`);
    assert.deepEqual(page.log.slice(0, 3).sort(), ['start categories', 'start departments', 'start settings']);
});

test('admin submit page: source asks settings, departments and categories in one Promise.all and still refuses when switched off', async () => {
    const { readFile } = await import('node:fs/promises');
    const src = await readFile(path.join(root, 'pages/team/admin/submit.jsx'), 'utf8');
    assert.match(src, /Promise\.all\(\[\s*store\.getSystemSettings\(\),\s*store\.getActiveDepartments\(\),\s*store\.getResourceCategories\(\),[\s\S]*?\]\)/);
    assert.ok(src.indexOf('featureSubmissions === false') > src.indexOf('Promise.all'), 'the switch-off check uses the result of the combined read');
    assert.match(src, /status\(503\)/);
});

test('admin submit page: switched off by the developer still answers 503', async () => {
    const page = await run({ settings: { featureSubmissions: false } });
    assert.equal(page.status, 503);
    assert.match(page.html, /temporarily disabled/);
});
