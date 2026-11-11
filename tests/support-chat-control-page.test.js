import test from 'node:test';
import assert from 'node:assert/strict';

let build = null;
try { ({ build } = await import('esbuild')); } catch { /* esbuild is a dev tool; without it this file skips itself */ }

async function loadPage() {
    const out = await build({ entryPoints: [new URL('../pages/team/admin/chat-control.jsx', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error' });
    return (await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
}

function world() {
    const settings = { chatSwitchedOff: false, chatPausedUntil: null };
    const saved = [], events = [];
    const support = {
        getSettings: async () => ({ ...settings }),
        saveSettings: async (values, by) => { saved.push([values, by]); if ('chatPausedUntil' in values) settings.chatPausedUntil = values.chatPausedUntil; if ('chatEnabled' in values) settings.chatSwitchedOff = !values.chatEnabled; }
    };
    const store = { initialize: async () => {}, recordSecurityEvent: async event => events.push(event), getSession: async token => token === 'good' ? 'boss' : null,
        staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false } };
    const call = (page, method, body, query, cookie = 'adminSessionToken=good') => {
        const req = { method, body, query: query || {}, headers: { cookie }, id: 'req-abc123', app: { locals: { portalStore: store, supportStore: support } } };
        const res = { code: 200, out: '', redirect(code, url) { this.code = code; this.out = url; return this; }, status(code) { this.code = code; return this; }, send(text) { this.out = text; return this; } };
        return page(req, res).then(() => res);
    };
    return { settings, saved, events, call };
}

test('chat control page: every action, run for real', { skip: !build && 'esbuild is not installed' }, async () => {
    const page = await loadPage();
    const w = world();
    let r = await w.call(page, 'GET', null, null, '');
    assert.equal(r.code, 302); assert.equal(r.out, '/team/admin/login');
    r = await w.call(page, 'GET');
    assert.match(r.out, /Open<\/span>/); assert.match(r.out, /Pause the chat for/);
    r = await w.call(page, 'POST', { action: 'pause', minutes: '1e1' });
    assert.equal(r.out, '/team/admin/chat-control?error=minutes'); assert.equal(w.saved.length, 0, 'nothing saved for a bad number');
    r = await w.call(page, 'POST', { action: 'pause', minutes: '60' });
    assert.equal(r.code, 303); assert.equal(w.saved[0][1], 'boss'); assert.equal(w.events[0].eventType, 'support_chat_control');
    r = await w.call(page, 'GET');
    assert.match(r.out, /Paused<\/span>/); assert.match(r.out, /Open the chat now/); assert.match(r.out, /comes back by itself in about 1 hour/);
    r = await w.call(page, 'POST', { action: 'resume' });
    assert.equal(w.settings.chatPausedUntil, null);
    await w.call(page, 'POST', { action: 'switch-off' });
    r = await w.call(page, 'GET');
    assert.match(r.out, /Switched off<\/span>/); assert.match(r.out, /Switch the chat on/);
    await w.call(page, 'POST', { action: 'switch-on' });
    assert.equal(w.settings.chatSwitchedOff, false);
    r = await w.call(page, 'POST', { action: 'drop table' });
    assert.equal(r.out, '/team/admin/chat-control?error=action');
    const clean = await w.call(page, 'GET');
    const hostile = await w.call(page, 'GET', null, { done: '<script>alert(1)</script>', error: '<b>' });
    assert.equal(hostile.out, clean.out, 'unknown query values add nothing to the page');
});

test('chat control page: a missing support store gives the calm error page, not a crash', { skip: !build && 'esbuild is not installed' }, async () => {
    const page = await loadPage();
    const w = world();
    const req = { method: 'GET', body: {}, query: {}, headers: { cookie: 'adminSessionToken=good' }, id: 'req-abc123', app: { locals: { portalStore: { initialize: async () => {}, getSession: async () => 'boss', staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false } } } } };
    const res = { code: 200, out: '', status(code) { this.code = code; return this; }, send(text) { this.out = text; return this; }, redirect() { return this; } };
    await page(req, res);
    assert.equal(res.code, 503); assert.match(res.out, /Reference: req-abc123/);
});
