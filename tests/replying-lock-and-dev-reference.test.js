// Tests for: "X is replying" soft lock, take-over note, request id on the developer "access unavailable" page.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDeveloperAuth } from '../lib/developer-auth.js';
import { requestContext } from '../lib/request-context.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Loads conversation.jsx (plain template strings, no JSX syntax) without esbuild: a temporary .mjs copy with absolute imports.
async function loadConversation() {
    const file = 'pages/team/support/conversation.jsx';
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `conv-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
}

const ago = seconds => new Date(Date.now() - seconds * 1000);
const staffMsg = (name, seconds, extra = {}) => ({ id: 1, sender_type: 'staff', sender_name: name, is_internal: false, created_at: ago(seconds), body: 'hi', ...extra });

function replyHarness({ messages, body = {}, fetchMode = false }) {
    const calls = [];
    const support = {
        getConversation: async () => ({ id: 12, status: 'open', assigned_staff: 'Kasun' }),
        listMessages: async () => messages,
        addMessage: async (...a) => { calls.push(['addMessage', ...a]); return { id: 2 }; },
        setStatus: async (...a) => { calls.push(['setStatus', ...a]); }
    };
    const out = { redirect: null, status: 200, json: null };
    const res = { redirect: (code, url) => { out.redirect = decodeURIComponent(url); }, status(code) { out.status = code; return res; }, json(value) { out.json = value; }, send() {} };
    const req = { method: 'POST', body: { body: 'Hello', ...body }, query: {}, get: name => (fetchMode && name === 'x-requested-with' ? 'fetch' : ''), team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['c', '12', 'reply'].filter(x => x !== 'c') } };
    return { req, res, calls, out };
}

test('recentColleagueReply: only a colleague\'s public reply from the last 30 seconds counts', async () => {
    const { recentColleagueReply } = await loadConversation();
    assert.deepEqual(recentColleagueReply([staffMsg('Kasun', 10)], 'Nimali'), { name: 'Kasun', seconds: 10 });
    assert.equal(recentColleagueReply([staffMsg('Kasun', 45)], 'Nimali'), null, 'older than 30 s');
    assert.equal(recentColleagueReply([staffMsg('Nimali', 5)], 'Nimali'), null, 'your own reply');
    assert.equal(recentColleagueReply([staffMsg('Kasun', 5, { is_internal: true })], 'Nimali'), null, 'internal notes do not count');
    assert.equal(recentColleagueReply([staffMsg('Kasun', 5), staffMsg('Nimali', 2)], 'Nimali'), null, 'the newest public reply decides');
    assert.equal(recentColleagueReply([], 'Nimali'), null);
});

test('a reply is held back when a colleague just replied, and goes through with "Send anyway"', async () => {
    const { default: page } = await loadConversation();
    let h = replyHarness({ messages: [staffMsg('Kasun', 8)] });
    await page(h.req, h.res);
    assert.match(h.out.redirect, /Kasun replied \d+ s ago/);
    assert.equal(h.calls.length, 0, 'nothing is saved while locked');

    h = replyHarness({ messages: [staffMsg('Kasun', 8)], fetchMode: true });
    await page(h.req, h.res);
    assert.equal(h.out.status, 409);
    assert.equal(h.out.json.locked, true);
    assert.equal(h.calls.length, 0);

    h = replyHarness({ messages: [staffMsg('Kasun', 8)], body: { force: '1' } });
    await page(h.req, h.res);
    assert.equal(h.calls[0][0], 'addMessage');

    h = replyHarness({ messages: [staffMsg('Kasun', 8)], body: { internal: '1' } });
    await page(h.req, h.res);
    assert.equal(h.calls[0][0], 'addMessage', 'an internal note is never blocked');

    h = replyHarness({ messages: [staffMsg('Kasun', 120)] });
    await page(h.req, h.res);
    assert.equal(h.calls[0][0], 'addMessage', 'no lock after 30 s');
});

test('the conversation page shows the lock hint and the take-over note field', async () => {
    const { default: page } = await loadConversation();
    let html = '';
    const res = { send: value => { html = value; }, status() { return res; }, json() {} };
    const support = { getConversation: async () => ({ id: 12, status: 'open', assigned_staff: 'Kasun', subject: 'Help' }), listMessages: async () => [staffMsg('Kasun', 6)], listCanned: async () => [] };
    await page({ method: 'GET', body: {}, query: {}, get: () => '', team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['12'] } }, res);
    assert.match(html, /Kasun replied \d+ s ago\. Read their message before you answer/);
    assert.ok(html.includes('name="force" value="1"'));
    assert.ok(html.includes('name="note"') && html.includes('Note for Kasun'));
    assert.ok(!/id="forceBox" hidden/.test(html), 'the checkbox is visible while locked');
});

test('the chat script keeps the typed text on a 409 and shows the lock message', () => {
    const js = read('pages/js/team-chat.js');
    assert.match(js, /r\.status === 409/);
    assert.match(js, /getElementById\('replyLock'\)/);
});

test('developer "access temporarily unavailable" page shows the request id (and a failed non-GET is no longer plain text)', async () => {
    const keep = { ...process.env };
    Object.assign(process.env, { DEV_USERNAME: 'dev-user', DEV_PASSWORD: 'a-long-dev-password-1', DEV_VERIFY_TOKEN: 'a-long-verify-token-1' });
    delete process.env.DEV_EMAIL;
    try {
        const down = async () => { throw new Error('db down'); };
        const security = { parseCookies: () => ({ devSessionToken: 'a'.repeat(43) }), appendCookie() {}, isSecureRequest: () => true };
        const auth = createDeveloperAuth({ store: { getSession: down }, security, mailService: null });
        for (const method of ['GET', 'POST']) {
            const out = { status: 0, html: '' };
            const res = { setHeader() {}, status(code) { out.status = code; return res; }, send(body) { out.html = String(body); }, json() {} };
            await new Promise(resolve => requestContext({ id: 'req12345abcd' }, res, async () => { await auth.require({ method, headers: {} }, res); resolve(); }));
            assert.equal(out.status, 503, method);
            assert.ok(out.html.includes('Reference: req12345abcd'), method);
            assert.match(out.html, /<title>Access temporarily unavailable · Developer · ULLMS<\/title>/, method);
        }
    } finally {
        for (const key of ['DEV_USERNAME', 'DEV_PASSWORD', 'DEV_VERIFY_TOKEN', 'DEV_EMAIL']) { if (key in keep) process.env[key] = keep[key]; else delete process.env[key]; }
    }
});
