// Tests for: support chat guards (close, reopen, take over), themed replies for failed saves, noindex on private areas,
// the story journey list, and the admin sign-in focus.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderErrorPage } from '../lib/error-pages.js';
import { DEFAULTS, renderAboutMain } from '../lib/site-content.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Loads a .jsx page that has no JSX syntax (plain template strings) without esbuild: a temporary .mjs copy with absolute imports.
async function loadPage(file) {
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `page-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; } finally { fs.rmSync(tmp, { force: true }); }
}

function harness({ conversation, staff = { name: 'Nimali', role: 'support' }, action, body = {} }) {
    const calls = [];
    const support = {
        getConversation: async () => conversation,
        setStatus: async (...a) => { calls.push(['setStatus', ...a]); },
        addMessage: async (...a) => { calls.push(['addMessage', ...a]); return { id: 1 }; },
        assign: async (...a) => { calls.push(['assign', ...a]); }
    };
    let redirect = null;
    const res = { redirect: (code, url) => { redirect = { code, url: decodeURIComponent(url) }; }, status() { return res; }, json() {}, send() {} };
    const req = { method: 'POST', body, query: {}, get: () => '', team: { staff, support, store: {}, rest: ['c', '12', action].filter(x => x !== 'c') } };
    return { req, res, calls, result: () => redirect };
}

test('close and reopen check that the conversation exists and what state it is in (BUG-23)', async () => {
    const page = await loadPage('pages/team/support/conversation.jsx');
    let h = harness({ conversation: null, action: 'close' });
    await page(h.req, h.res);
    assert.match(h.result().url, /err=Not found/);
    assert.equal(h.calls.length, 0, 'nothing written for a missing chat');

    h = harness({ conversation: { id: 12, status: 'closed' }, action: 'close' });
    await page(h.req, h.res);
    assert.match(h.result().url, /already closed/);
    assert.equal(h.calls.length, 0, 'a second close adds no second message');

    h = harness({ conversation: { id: 12, status: 'open' }, action: 'close' });
    await page(h.req, h.res);
    assert.deepEqual(h.calls.map(c => c[0]), ['addMessage', 'setStatus']);

    h = harness({ conversation: { id: 12, status: 'open' }, action: 'reopen' });
    await page(h.req, h.res);
    assert.match(h.result().url, /already open/);
    assert.equal(h.calls.length, 0);

    h = harness({ conversation: { id: 12, status: 'closed' }, action: 'reopen' });
    await page(h.req, h.res);
    assert.deepEqual(h.calls, [['setStatus', 12, 'open']]);

    h = harness({ conversation: null, action: 'reopen' });
    await page(h.req, h.res);
    assert.match(h.result().url, /err=Not found/);
});

test('taking a chat that belongs to a colleague needs a confirmation and leaves an internal note (BUG-22)', async () => {
    const page = await loadPage('pages/team/support/conversation.jsx');
    let h = harness({ conversation: { id: 12, status: 'open', assigned_staff: 'Kasun' }, action: 'assign' });
    await page(h.req, h.res);
    assert.match(h.result().url, /belongs to Kasun/);
    assert.equal(h.calls.length, 0, 'no change without the confirmation');

    h = harness({ conversation: { id: 12, status: 'open', assigned_staff: 'Kasun' }, action: 'assign', body: { confirm: '1' } });
    await page(h.req, h.res);
    assert.match(h.result().url, /short note/);
    assert.equal(h.calls.length, 0, 'a take-over without a note changes nothing');

    h = harness({ conversation: { id: 12, status: 'open', assigned_staff: 'Kasun' }, action: 'assign', body: { confirm: '1', note: 'Kasun is off shift' } });
    await page(h.req, h.res);
    assert.deepEqual(h.calls.map(c => c[0]), ['assign', 'addMessage']);
    assert.equal(h.calls[1][2].isInternal, true);
    assert.match(h.calls[1][2].body, /Nimali took over this chat from Kasun/);
    assert.match(h.result().url, /took over/);

    h = harness({ conversation: { id: 12, status: 'waiting_staff', assigned_staff: null }, action: 'assign' });
    await page(h.req, h.res);
    assert.deepEqual(h.calls.map(c => c[0]), ['assign', 'setStatus'], 'an unowned chat is taken in one click');

    h = harness({ conversation: { id: 12, status: 'open', assigned_staff: 'Nimali' }, action: 'assign' });
    await page(h.req, h.res);
    assert.deepEqual(h.calls.map(c => c[0]), ['assign'], 'your own chat needs no note');

    h = harness({ conversation: { id: 12, status: 'closed', assigned_staff: null }, action: 'assign' });
    await page(h.req, h.res);
    assert.match(h.result().url, /Reopen it first/);
    assert.equal(h.calls.length, 0);
});

test('the take-over button asks first and sends the confirmation', async () => {
    const page = await loadPage('pages/team/support/conversation.jsx');
    let html = '';
    const res = { send: value => { html = value; }, status() { return res; }, json() {} };
    const support = { getConversation: async () => ({ id: 12, status: 'open', assigned_staff: 'Kasun', subject: 'Help' }), listMessages: async () => [], listCanned: async () => [] };
    await page({ method: 'GET', body: {}, query: {}, get: () => '', team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['12'] } }, res);
    assert.ok(html.includes('Take over from Kasun'));
    assert.match(html, /data-confirm="This chat belongs to Kasun\. Take it over\?"/);
    assert.ok(html.includes('name="confirm" value="1"'));
});

test('failed saves and sign-in errors use the themed page with the request id (IMP-10)', () => {
    const page = renderErrorPage(503, 'abcd1234', { message: 'Developer settings could not be saved. Please try again in a moment.' });
    assert.ok(page.includes('Developer settings could not be saved.') && page.includes('Reference: abcd1234') && page.includes('Try again'));
    assert.ok(renderErrorPage(503, 'abcd1234', { message: '<img src=x>' }).includes('&lt;img src=x&gt;'), 'caller text is escaped');
    for (const file of ['server.js', 'pages/team/admin/login.jsx', 'lib/team.js']) {
        assert.ok(!/status\(5\d\d\)\.send\('/.test(read(file)), `${file} has no plain-text 5xx reply left`);
    }
});

test('private areas and data endpoints are marked noindex (TTL-04, part)', () => {
    const server = read('server.js');
    const line = server.match(/if \((\/\^[^\n]+\.test\(req\.path\))\) res\.setHeader\('X-Robots-Tag', 'noindex, nofollow'\)/);
    assert.ok(line, 'header rule exists');
    const rule = new RegExp(line[1].match(/^\/(.*)\/\.test/)[1]);
    for (const hit of ['/team', '/team/admin/login', '/account', '/account/profile', '/api/departments', '/healthz']) assert.ok(rule.test(hit), hit);
    for (const miss of ['/', '/about', '/services', '/contact', '/teammates', '/accounting', '/apiary']) assert.ok(!rule.test(miss), miss);
});

test('the story shows its five steps as a numbered list in both languages (STY-03)', () => {
    const html = renderAboutMain(DEFAULTS.about);
    const items = html.match(/<li><span class="info-journey-n"/g) || [];
    assert.equal(items.length, 5);
    assert.ok(html.includes('<ol class="info-journey" aria-label="How it grew">'));
    assert.ok(html.includes('Recordings on Google Drive') && html.includes('The UoVT Handle website'));
    assert.ok(/<small lang="si">[\u0D80-\u0DFF]/.test(html), 'Sinhala lines carry lang="si"');
    assert.ok(!/<script/.test(html));
    assert.match(read('pages/css/content.css'), /\.info-journey \{/);
});

test('admin sign-in focuses the first field that needs typing (ADM-02)', () => {
    const login = read('pages/team/admin/login.jsx');
    assert.ok(login.includes("${username ? '' : ' autofocus'}"), 'empty username gets the focus');
    assert.ok(login.includes("${username && !wait ? ' autofocus' : ''}"), 'after a wrong password the password gets it');
});
