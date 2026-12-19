// Tests for: a staff reply that the server refuses is never reported as sent (the typed text stays in the box).
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

async function loadConversation() { // same approach as tests/replying-lock-and-dev-reference.test.js
    const file = 'pages/team/support/conversation.jsx';
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `conv-lost-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
}

async function reply({ status = 'closed', body = 'Hello', viaScript }) {
    const { default: handler } = await loadConversation();
    const calls = [];
    const support = {
        getConversation: async () => ({ id: 12, status, assigned_staff: 'Nimali' }),
        listMessages: async () => [],
        addMessage: async (...a) => { calls.push(['addMessage', ...a]); return body.trim() ? { id: 2 } : null; },
        setStatus: async (...a) => { calls.push(['setStatus', ...a]); }
    };
    const out = { redirect: null, status: 200, json: null };
    const res = { redirect: (code, url) => { out.redirect = decodeURIComponent(url); }, status(code) { out.status = code; return res; }, json(value) { out.json = value; }, send() {} };
    const req = { method: 'POST', body: { body }, query: {}, get: name => (viaScript && name === 'x-requested-with' ? 'fetch' : ''), team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['12', 'reply'] } };
    await handler(req, res);
    return { out, calls };
}

test('a reply to a closed chat sent by the page script gets a JSON error, not a redirect, and nothing is stored', async () => {
    const { out, calls } = await reply({ viaScript: true });
    assert.equal(out.redirect, null, 'a redirect would reach the script as a normal page and look like success');
    assert.equal(out.status, 410);
    assert.match(out.json.error, /closed.*not sent/i);
    assert.deepEqual(calls, []);
});

test('an empty reply sent by the page script is a 400 with a message', async () => {
    const { out } = await reply({ status: 'open', body: '  ', viaScript: true });
    assert.equal(out.status, 400);
    assert.match(out.json.error, /Write a message/);
});

test('a plain form post (no script) still gets the old redirect with the message', async () => {
    const { out } = await reply({ viaScript: false });
    assert.match(out.redirect, /^\/team\/support\?err=That conversation was closed|^\/team\/support\?err=This conversation was closed/);
});

test('an accepted reply still answers { ok: true }', async () => {
    const { out, calls } = await reply({ status: 'open', viaScript: true });
    assert.deepEqual(out.json, { ok: true });
    assert.ok(calls.some(call => call[0] === 'setStatus' && call[2] === 'waiting_student'));
});

test('the chat script clears the box only for a JSON answer that was not redirected', () => {
    const js = read('pages/js/team-chat.js');
    assert.match(js, /const sent = r\.ok && !r\.redirected && \(r\.headers\.get\('content-type'\) \|\| ''\)\.includes\('json'\)/);
    assert.match(js, /if \(sent\) \{\s*body\.value = ''/);
    assert.ok(!/else form\.submit\(\)/.test(js), 'no blind re-post of the form (it could send the reply twice)');
});
