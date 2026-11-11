// Tests for: independent queries of the support conversation page and the staff poll run together.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
async function loadConversation() {
    const file = 'pages/team/support/conversation.jsx';
    const source = fs.readFileSync(path.join(root, file), 'utf8').replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `conv-par-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function harness({ rest, found = true, delay = 60 }) {
    const log = [];
    const slow = (name, value) => async () => { log.push(`start ${name}`); await wait(delay); log.push(`end ${name}`); return value; };
    const support = {
        getConversation: slow('conversation', found ? { id: 12, status: 'open', assigned_staff: 'Kasun', subject: 'Help', category: 'other', student_username: 'amal' } : null),
        listMessages: slow('messages', []),
        listCanned: slow('canned', [])
    };
    const out = { status: 200, json: null, html: null };
    const res = { status(code) { out.status = code; return res; }, json(value) { out.json = value; }, send(value) { out.html = value; }, set() { return res; } };
    const req = { method: 'GET', body: {}, query: {}, headers: {}, get: () => '', team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest } };
    return { req, res, out, log };
}

test('conversation page: the conversation, its messages and the saved replies are asked together', async () => {
    const { default: page } = await loadConversation();
    const h = harness({ rest: ['12'] });
    const started = Date.now();
    await page(h.req, h.res);
    const took = Date.now() - started;
    assert.ok(took < 140, `took ${took} ms, one wait of about 60 ms expected (three in a row would be 180+)`);
    assert.deepEqual(h.log.slice(0, 3).sort(), ['start canned', 'start conversation', 'start messages'], 'all three start before any ends');
    assert.equal(h.out.status, 200);
    assert.match(h.out.html, /Help/);
});

test('staff poll: the conversation and the new messages are asked together', async () => {
    const { default: page } = await loadConversation();
    const h = harness({ rest: ['12', 'poll'] });
    const started = Date.now();
    await page(h.req, h.res);
    assert.ok(Date.now() - started < 120);
    assert.ok(h.log.indexOf('start messages') < h.log.indexOf('end conversation'));
    assert.deepEqual(h.out.json.html, '');
    assert.equal(h.out.json.status, 'open');
    assert.ok(!h.log.includes('start canned'), 'the poll does not load saved replies');
});

test('a missing conversation is still a 404 for the page and for the poll', async () => {
    const { default: page } = await loadConversation();
    let h = harness({ rest: ['12'], found: false });
    await page(h.req, h.res);
    assert.equal(h.out.status, 404);
    assert.match(h.out.html, /not found/i);
    h = harness({ rest: ['12', 'poll'], found: false });
    await page(h.req, h.res);
    assert.equal(h.out.status, 404);
    assert.deepEqual(h.out.json, { error: 'not found' });
});

test('actions (POST) do not run the page queries early', async () => {
    const source = fs.readFileSync(path.join(root, 'pages/team/support/conversation.jsx'), 'utf8');
    assert.match(source, /const isPage = req\.method === 'GET' && action === ''/);
    assert.match(source, /isPage \? Promise\.all\(\[support\.listMessages/);
});

// ---------- pages are compiled at start-up ----------
import { createPageRenderer } from '../lib/page-renderer.js';
test('warmUp compiles every page once and stays quiet about a file that is not a page; the server calls it', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const errors = []; const original = console.error; console.error = (...a) => errors.push(a.join(' '));
    try { await renderer.warmUp(); } finally { console.error = original; }
    assert.deepEqual(errors, [], 'no noise for pages/team/page.jsx or any other page');
    const started = Date.now();
    await renderer.load('about'); await renderer.load('team/admin/dashboard');
    assert.ok(Date.now() - started < 50, 'already compiled: a page load is instant');
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.equal((server.match(/pageRenderer\.warmUp\(\)/g) || []).length, 2, 'called after listen and on a serverless cold start');
});
