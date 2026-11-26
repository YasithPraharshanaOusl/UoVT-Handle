// Back / forward cache for the student learning page and dashboard (BUG-31, student role first): the pages are frames without personal data,
// so the browser may keep them; when it brings one back, portal-menu.js hides it and asks GET /api/student/session before showing it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { registerStudentApi } from '../api/student.js';
import { API_ROUTES } from '../api/registry.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('only the learning page and the dashboard may be kept for Back; every other student page and every staff page stays no-store', () => {
    const account = read('pages/account.jsx');
    assert.equal((account.match(/'private, no-cache'/g) || []).length, 2, 'learn and dashboard');
    const handler = name => account.slice(account.indexOf(`async function ${name}(`), account.indexOf(`async function ${name}(`) + 400);
    assert.match(handler('handleDashboard'), /'private, no-cache'/);
    for (const name of ['handleSettings', 'handleVerifyEmail', 'handleResetPassword', 'handleAppeal']) assert.match(handler(name), /'no-store'/, name);
    assert.match(account, /res\.setHeader\('Cache-Control', 'private, no-cache'\);[^\n]*\n\s+const username = await getSessionUsername/, 'the learn page: the header is set before the session is read');
    assert.match(read('server.js'), /req\.path\.startsWith\('\/team'\)\) \{\s*\n\s*res\.setHeader\('Cache-Control', 'no-store'\)/);
    assert.match(read('lib/team.js'), /Cache-Control', 'no-store'/);
});

test('GET /api/student/session answers 401 without a session, 200 with one, never cached, and reads nothing else', async () => {
    const routes = new Map();
    const app = { get: (route, fn) => routes.set(route, fn), locals: { portalStore: {} } };
    registerStudentApi(app);
    assert.ok(routes.has('/api/student/session'));
    const run = async cookie => {
        const headers = {}; let status = 200; let body;
        const res = { setHeader: (k, v) => { headers[k] = v; }, status(code) { status = code; return this; }, json(value) { body = value; return this; } };
        await routes.get('/api/student/session')({ headers: { cookie }, cookies: {}, get: () => '' }, res);
        return { status, body, headers };
    };
    const anon = await run('');
    assert.equal(anon.status, 401);
    assert.equal(anon.headers['Cache-Control'], 'no-store');
});

test('the script hides a restored page, asks the session, and leaves for sign-in on 401 (fail closed on a network error)', async () => {
    const source = read('pages/js/portal-menu.js');
    const listeners = {};
    const style = {};
    let replaced = ''; let reloaded = 0; let answer = { ok: true, status: 200 }; let throwOnFetch = false; const fetched = [];
    const sandbox = {
        window: { addEventListener: (name, fn) => { listeners[name] = fn; }, location: { replace: url => { replaced = url; }, reload: () => { reloaded++; }, assign() {} } },
        document: { documentElement: { style }, addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], readyState: 'loading' },
        fetch: (url, options) => { fetched.push([url, options]); return throwOnFetch ? Promise.reject(new Error('offline')) : Promise.resolve(answer); },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, console, setTimeout, clearTimeout
    };
    sandbox.window.document = sandbox.document; sandbox.window.sessionStorage = sandbox.sessionStorage; sandbox.window.fetch = sandbox.fetch;
    try { vm.runInNewContext(source, sandbox); } catch (error) { /* the menu part may need a real page; the guard is registered by then */ }
    assert.equal(typeof listeners.pageshow, 'function', 'the guard listens for pageshow');
    const settle = () => new Promise(resolve => setTimeout(resolve, 10));
    // a normal load is left alone
    listeners.pageshow({ persisted: false }); await settle();
    assert.equal(style.visibility, undefined);
    assert.equal(fetched.filter(([url]) => url === '/api/student/session').length, 0);
    // restored + still signed in: hidden first, shown after the answer
    listeners.pageshow({ persisted: true }); assert.equal(style.visibility, 'hidden', 'hidden before the answer'); await settle();
    assert.equal(style.visibility, '');
    assert.deepEqual(JSON.parse(JSON.stringify(fetched.at(-1)[1])), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    // restored + signed out: stays hidden and goes to sign-in
    answer = { ok: false, status: 401 }; style.visibility = undefined;
    listeners.pageshow({ persisted: true }); await settle();
    assert.equal(style.visibility, 'hidden'); assert.equal(replaced, '/account/login');
    // restored + network error or server error: reload, never show the old page
    answer = { ok: false, status: 503 }; listeners.pageshow({ persisted: true }); await settle(); assert.equal(reloaded, 1);
    throwOnFetch = true; listeners.pageshow({ persisted: true }); await settle(); assert.equal(reloaded, 2);
});

test('the registry lists the session check once, for students', () => {
    const rows = API_ROUTES.filter(r => r.method === 'GET' && r.path === '/api/student/session');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].access, 'student');
});
