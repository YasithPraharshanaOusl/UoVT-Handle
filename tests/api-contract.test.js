// Tests for the API as one contract: every route is listed, every answer is JSON, input is read strictly, errors never hang or leak.
// Run with:  npm test      (no database needed: the stores are small stand-ins)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { registerApi } from '../api/index.js';
import { API_ROUTES, methodsFor, routePattern } from '../api/registry.js';
import { isApiPath, apiErrors } from '../api/guards.js';
import { parseId, parseFlag, cleanString, parseBounded } from '../lib/api-validate.js';
import { toInt } from '../lib/support-constants.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import { createMaintenanceGate, isMaintenanceExempt } from '../lib/maintenance-gate.js';
import { createSecurity } from '../lib/security.js';
import { createPortalStore } from '../lib/portal-store.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- a small app with stand-in stores, built the same way server.js builds the real one ----------
function buildApp({ renderPage, store = {}, developer = true, support = {} } = {}) {
    const app = express();
    app.use(express.urlencoded({ extended: true, limit: '100kb' }));
    app.use(express.json({ limit: '100kb' }));
    app.locals.calls = [];
    const record = name => (...args) => { app.locals.calls.push([name, ...args]); };
    app.locals.portalStore = {
        initialize: async () => {},
        getSession: async token => (token === 'good' ? 'sam' : null),
        getStudentProfile: async () => ({ department_id: 3, display_name: 'Sam' }),
        getSystemSettings: async () => ({}),
        rateResource: async (...a) => { record('rateResource')(...a); return true; },
        getResourceRating: async () => ({ helpful: 1, not_helpful: 0, total: 1 }),
        pinStudentResource: async (...a) => { record('pin')(...a); return { resource_id: a[1] }; },
        getStudentPins: async () => [],
        unpinStudentResource: async (...a) => { record('unpin')(...a); return true; },
        recordResourceClick: async (...a) => { record('click')(...a); return true; },
        dismissAnnouncement: async (...a) => { record('dismiss')(...a); },
        getActiveDepartments: async () => [{ id: 1, name: 'IT', faculty: 'F', university: 'U', university_id: 1, is_home: true }],
        getSignupOrganizationOptions: async () => ({ campuses: [] }),
        exportTable: async () => ({ columns: ['id'], rows: [{ id: 1 }] }),
        recordSecurityEvent: async () => {},
        runReadOnlyQuery: async (sql, options) => { record('query')(sql, options); return { rows: [], milliseconds: 1 }; },
        getSecurityEvents: async () => [],
        ...store
    };
    app.locals.security = {
        parseCookies: req => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => part.trim().split('='))),
        identify: () => ({ deviceHash: 'device' }),
        rateLimit: async () => true,
        safeEqual: (a, b) => typeof a === 'string' && a === b && Boolean(b)
    };
    app.locals.runtimeMonitor = { recordError() {}, snapshot: () => ({}) };
    app.locals.developerAuth = { require: async (req, res) => (typeof developer === 'function' ? developer(req, res) : developer ? 'dev' : (res.status(401).json({ error: 'Developer sign-in is required.' }), null)) };
    app.locals.supportStore = {
        getSettings: async () => ({ chatEnabled: true, botEnabled: false, greeting: 'Hi' }),
        findOpenConversation: async () => null, findLatestConversation: async () => null,
        checkSpam: async () => ({ allowed: true }), countRecentConversations: async () => 0,
        createConversation: async () => ({ id: 1, status: 'open' }),
        addMessage: async (...a) => { record('addMessage')(...a); return true; },
        rateMessage: async (...a) => { record('rateMessage')(...a); },
        listMessages: async () => [{ id: 5, sender_type: 'bot', helpful: null }], // /rate looks at the answer first: one rating per answer
        ...support
    };
    registerApi(app, { renderPage });
    return app;
}

let server; let base = ''; let current;
async function serve(app) {
    await new Promise(resolve => { server = http.createServer(app).listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
    current = app;
}
after(() => server?.close());

const call = (method, url, { body, cookie = 'sessionToken=good', headers = {}, raw } = {}) => fetch(base + url, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined
});
const json = async response => ({ status: response.status, headers: response.headers, data: await response.json() });

before(async () => {
    await serve(buildApp({ renderPage: async (name, req, res) => res.send(`<html><title>stub ${name}</title></html>`) }));
});

// ---------- 1. the list of routes is the real list ----------
test('every route in the code is in api/registry.js and every registry line is a route in the code', () => {
    const real = new Set();
    const walk = layer => {
        if (!layer.route) return;
        const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
        for (const p of paths) for (const m of Object.keys(layer.route.methods)) real.add(`${m.toUpperCase()} ${p.replace(/\/$/, '') || '/'}`);
    };
    current._router.stack.forEach(walk);
    const listed = new Set(API_ROUTES.map(route => `${route.method} ${route.path}`));
    assert.deepEqual([...real].filter(r => !listed.has(r)), [], 'in the code but not in the registry');
    assert.deepEqual([...listed].filter(r => !real.has(r)), [], 'in the registry but not in the code');
    assert.equal(listed.size, API_ROUTES.length, 'no duplicate lines');
    for (const route of API_ROUTES) {
        assert.ok(route.summary && route.answers && route.access && route.group, route.path);
        assert.ok(isApiPath(route.path), `${route.path} is under an API address`);
    }
});

test('every address a browser script or page calls is a registered API route (the browser reaches data only through the API)', () => {
    const files = [];
    const walk = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { if (!['node_modules', 'css'].includes(entry.name)) walk(full); }
        else if (/\.(js|jsx)$/.test(entry.name)) files.push(full);
    } };
    ['pages', 'lib', 'component'].forEach(dir => walk(path.join(root, dir)));
    const found = [];
    for (const file of files) {
        const text = fs.readFileSync(file, 'utf8');
        for (const match of text.matchAll(/['"`](\/(?:api|team\/admin\/api|team\/develop\/api|team\/management\/api)(?:\/[A-Za-z0-9_\-./:]*)?)/g)) found.push([path.relative(root, file), match[1]]);
    }
    assert.ok(found.length >= 20, `found ${found.length} API addresses in scripts and pages`);
    const unknown = found.filter(([, address]) => {
        const clean = address.replace(/\/$/, '') || '/';
        if (clean === '/api' ) return false;
        return !API_ROUTES.some(route => routePattern(route.path).test(clean) || route.path.replace(/:[a-z]+/g, '').replace(/\/+/g, '/').startsWith(clean.replace(/\/+/g, '/')) || route.path.startsWith(clean + '/'));
    });
    assert.deepEqual(unknown.map(([file, address]) => `${file}: ${address}`), []);
});

// ---------- 2. strict readers ----------
test('parseId accepts a whole positive number or plain digits and nothing else', () => {
    for (const good of [1, 12, '12', '9007199254740991', 9007199254740991]) assert.ok(parseId(good), String(good));
    assert.equal(parseId('12'), 12);
    for (const bad of [0, -1, 1.5, '1.5', '0', '012', ' 7 ', '1e1', '', null, undefined, true, false, [5], ['5'], {}, NaN, Infinity, '9007199254740993', 9007199254740993, '0x10', '+5', '5abc']) {
        assert.equal(parseId(bad), null, `${JSON.stringify(bad)} must be refused`);
    }
    assert.equal(toInt(true), null);
    assert.equal(toInt([5]), null);
    assert.equal(toInt('12'), 12);
});

test('parseFlag, cleanString and parseBounded are strict', () => {
    assert.equal(parseFlag(true), true); assert.equal(parseFlag('false'), false);
    for (const bad of [1, 0, 'yes', 'TRUE', null, undefined, [], {}]) assert.equal(parseFlag(bad), null);
    assert.equal(cleanString('  hi  ', 5), 'hi'); assert.equal(cleanString('abcdef', 3), 'abc');
    for (const bad of [5, {}, ['a'], null, undefined, true]) assert.equal(cleanString(bad, 10), '');
    assert.equal(parseBounded('50', { max: 500, fallback: 200 }), 50);
    assert.equal(parseBounded(9999, { max: 500, fallback: 200 }), 500);
    for (const bad of ['abc', -5, 1.5, '1e2', null, [], true, '99999999999']) assert.ok([200, 1].includes(parseBounded(bad, { max: 500, fallback: 200 })) || bad === -5, JSON.stringify(bad));
    assert.equal(parseBounded('abc', { max: 500, fallback: 200 }), 200);
    assert.equal(parseBounded(true, { max: 500, fallback: 200 }), 200);
});

// ---------- 3. unknown addresses, wrong methods, broken bodies: JSON, never a page ----------
test('an unknown API address answers 404 JSON with a code and a pointer to /api', async () => {
    for (const url of ['/api/nope', '/api/support/nope', '/team/admin/api/nope', '/team/develop/api/x/y', '/api/departments/extra']) {
        const { status, headers, data } = await json(await call('GET', url, { cookie: '' }));
        assert.equal(status, 404, url);
        assert.match(headers.get('content-type'), /application\/json/);
        assert.equal(data.code, 'API_ROUTE_NOT_FOUND'); assert.equal(data.docs, '/api');
        assert.equal(headers.get('cache-control'), 'no-store');
    }
});

test('a known address with the wrong method answers 405 JSON with Allow; OPTIONS answers 204', async () => {
    const wrong = await call('POST', '/api/departments', { body: {} });
    assert.equal(wrong.status, 405);
    assert.match(wrong.headers.get('allow'), /GET/);
    assert.equal((await wrong.json()).code, 'API_METHOD_NOT_ALLOWED');
    const put = await call('PUT', '/api/student-pins', { body: {} });
    assert.equal(put.status, 405); assert.match(put.headers.get('allow'), /POST.*DELETE|DELETE.*POST/);
    const options = await call('OPTIONS', '/api/departments');
    assert.equal(options.status, 204); assert.match(options.headers.get('allow'), /GET/);
    assert.equal((await call('POST', '/api', { body: {} })).status, 405);
});

test('a broken or oversized JSON body answers 400 / 413 JSON, not an HTML error page', async () => {
    const bad = await json(await call('POST', '/api/student-pins', { raw: '{"resourceId": ' }));
    assert.equal(bad.status, 400); assert.equal(bad.data.code, 'API_BAD_JSON');
    assert.ok(!JSON.stringify(bad.data).includes('SyntaxError') && !JSON.stringify(bad.data).includes(' at '), 'no stack, no parser text');
    const big = await json(await call('POST', '/api/resource-click', { raw: JSON.stringify({ resourceId: 1, pad: 'x'.repeat(200 * 1024) }) }));
    assert.equal(big.status, 413); assert.equal(big.data.code, 'API_BODY_TOO_LARGE');
    const developer = await json(await call('POST', '/team/develop/api/query', { raw: 'not json' }));
    assert.equal(developer.status, 400); assert.equal(developer.data.code, 'API_BAD_JSON');
});

test('an error on a page address is not touched by the API error handler', async () => {
    const app = express();
    app.use(express.json());
    app.post('/account/x', (req, res) => res.send('ok'));
    registerApi(Object.assign(app, { locals: buildApp().locals }));
    const local = http.createServer(app).listen(0);
    await new Promise(r => local.once('listening', r));
    const response = await fetch(`http://127.0.0.1:${local.address().port}/account/x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
    local.close();
    assert.equal(response.status, 400);
    assert.doesNotMatch(response.headers.get('content-type') || '', /json/);
});

test('an unexpected error inside an API route answers 500 JSON with the request id and no stack', async () => {
    const app = express();
    app.use((req, res, next) => { req.id = 'req-77'; next(); });
    app.get('/api/boom', () => { throw new Error('secret stack detail'); });
    app.get('/api/boom-async', (req, res, next) => Promise.reject(new Error('late secret')).catch(next));
    app.get('/api/teapot', (req, res, next) => next(Object.assign(new Error('x'), { status: 418 })));
    app.use(apiErrors);
    const local = http.createServer(app).listen(0); await new Promise(r => local.once('listening', r));
    const silent = console.error; console.error = () => {};
    try {
        for (const url of ['/api/boom', '/api/boom-async']) {
            const response = await fetch(`http://127.0.0.1:${local.address().port}${url}`);
            const text = await response.text();
            assert.equal(response.status, 500, url);
            assert.match(response.headers.get('content-type'), /json/);
            assert.ok(!text.includes('secret') && !text.includes(' at '), text);
            assert.deepEqual(JSON.parse(text).requestId, 'req-77');
            assert.equal(JSON.parse(text).code, 'API_ERROR');
        }
        const teapot = await fetch(`http://127.0.0.1:${local.address().port}/api/teapot`);
        assert.equal(teapot.status, 418); assert.equal((await teapot.json()).code, 'API_BAD_REQUEST');
    } finally { console.error = silent; local.close(); }
});

// ---------- 4. the index at /api ----------
test('/api answers a page for people and JSON for programs', async () => {
    const page = await call('GET', '/api', { cookie: '', headers: { accept: 'text/html' } });
    assert.equal(page.status, 200); assert.match(await page.text(), /stub api\/index/);
    const viaAccept = await json(await call('GET', '/api', { cookie: '', headers: { accept: 'application/json' } }));
    assert.equal(viaAccept.data.routes.length, API_ROUTES.length);
    const viaQuery = await json(await call('GET', '/api/?format=json', { cookie: '' }));
    assert.equal(viaQuery.data.routes.length, API_ROUTES.length);
    assert.ok(viaQuery.data.routes.every(route => route.method && route.path && route.summary));
});

test('the /api page lists every route, escapes text, has one brand title and needs no database', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('api/index');
    let html = ''; const headers = {};
    await handler({}, { setHeader: (k, v) => { headers[k] = v; }, send: body => { html = body; } });
    for (const route of API_ROUTES) assert.ok(html.includes(route.path.replace(/&/g, '&amp;')), route.path);
    assert.equal((html.match(/<title>/g) || []).length, 1);
    assert.match(html, /<title>[^<]*ULLMS[^<]*<\/title>/);
    assert.match(html, /<nav/); assert.match(html, /noindex/);
    assert.equal(headers['Cache-Control'], 'no-store');
});

test('the maintenance gate keeps /api open and answers JSON for API paths when the database is down', async () => {
    assert.equal(isMaintenanceExempt('/api'), true);
    assert.equal(isMaintenanceExempt('/api/'), true);
    assert.equal(isMaintenanceExempt('/api/departments'), false);
    const gate = createMaintenanceGate({ getSettings: async () => { throw new Error('down'); }, renderErrorPage: () => '<html>page</html>', log: () => {} });
    const sent = {};
    const res = { setHeader() {}, status(code) { sent.status = code; return this; }, json(body) { sent.json = body; return this; }, send(body) { sent.html = body; return this; } };
    await gate({ path: '/api/departments', id: 'r1' }, res, () => { sent.passed = true; });
    assert.equal(sent.status, 503); assert.equal(sent.json.code, 'API_DATABASE_DOWN'); assert.equal(sent.json.requestId, 'r1'); assert.equal(sent.html, undefined);
    const maintenance = createMaintenanceGate({ getSettings: async () => ({ maintenanceMode: true }), renderErrorPage: () => 'page' });
    const sent2 = {};
    await maintenance({ path: '/api/anything' }, { setHeader() {}, status(c) { sent2.status = c; return this; }, json(b) { sent2.json = b; return this; } }, () => {});
    assert.equal(sent2.status, 503); assert.equal(sent2.json.maintenance, true);
});

// ---------- 5. student actions: 401 without a session, 400 for bad input, strict ids ----------
test('student actions: no session answers 401 (not 400), with the right method and no caching', async () => {
    const cases = [['POST', '/api/resource-rating', { resourceId: 1, helpful: true }], ['POST', '/api/student-pins', { resourceId: 1 }],
        ['DELETE', '/api/student-pins', { resourceId: 1 }], ['POST', '/api/resource-click', { resourceId: 1 }], ['POST', '/api/announcements/4/dismiss', {}]];
    for (const [method, url, body] of cases) {
        const noCookie = await json(await call(method, url, { body, cookie: '' }));
        assert.equal(noCookie.status, 401, `${method} ${url}`);
        assert.equal(noCookie.headers.get('cache-control'), 'no-store');
        const stale = await json(await call(method, url, { body, cookie: 'sessionToken=expired' }));
        assert.equal(stale.status, 401, `${method} ${url} with an unknown session`);
    }
});

test('student actions refuse ids that are not exactly a positive whole number', async () => {
    current.locals.calls.length = 0;
    for (const bad of [true, [5], ['5'], ' 7 ', '1e1', 0, -3, 1.5, '', null, {}, '12abc']) {
        for (const [method, url] of [['POST', '/api/resource-rating'], ['POST', '/api/student-pins'], ['DELETE', '/api/student-pins'], ['POST', '/api/resource-click']]) {
            const result = await json(await call(method, url, { body: { resourceId: bad, helpful: true } }));
            assert.equal(result.status, 400, `${method} ${url} with ${JSON.stringify(bad)}`);
        }
    }
    assert.equal((await json(await call('POST', '/api/announcements/abc/dismiss'))).status, 400);
    assert.equal((await json(await call('POST', '/api/announcements/1e1/dismiss'))).status, 400);
    assert.equal(current.locals.calls.length, 0, 'the store was never reached with a bad id');
});

test('student actions pass a clean number to the store, for a number or a digit string', async () => {
    current.locals.calls.length = 0;
    assert.equal((await call('POST', '/api/student-pins', { body: { resourceId: '12' } })).status, 201);
    assert.equal((await call('POST', '/api/student-pins', { body: { resourceId: 13 } })).status, 201);
    assert.equal((await call('DELETE', '/api/student-pins', { body: { resourceId: '14' } })).status, 200);
    assert.equal((await call('POST', '/api/resource-click', { body: { resourceId: '15' } })).status, 204);
    assert.equal((await call('POST', '/api/announcements/16/dismiss')).status, 204);
    const rating = await json(await call('POST', '/api/resource-rating', { body: { resourceId: '17', helpful: 'false' } }));
    assert.equal(rating.status, 200);
    const byName = Object.fromEntries(current.locals.calls.map(c => [c[0] + c[2], c]));
    assert.deepEqual(current.locals.calls.map(c => c[0]), ['pin', 'pin', 'unpin', 'click', 'dismiss', 'rateResource']);
    assert.deepEqual(current.locals.calls.map(c => (typeof c[2] === 'number' ? c[2] : c[1])), [12, 13, 14, 15, 16, 17]);
    assert.equal(current.locals.calls.at(-1)[3], false, '"false" is the boolean false');
    assert.ok(byName);
});

test('a rating needs a real true/false; anything else is 400', async () => {
    for (const helpful of [1, 0, 'yes', null, undefined, [], 'TRUE']) {
        assert.equal((await call('POST', '/api/resource-rating', { body: { resourceId: 1, helpful } })).status, 400, JSON.stringify(helpful));
    }
});

// ---------- 6. public lists: a failure is never cached ----------
test('a public list is cached when it works and never cached when the database fails', async () => {
    const ok = await call('GET', '/api/organization-options', { cookie: '' });
    assert.equal(ok.status, 200); assert.match(ok.headers.get('cache-control'), /max-age=60/);
    const bad = express(); bad.locals = buildApp({ store: { getSignupOrganizationOptions: async () => { throw new Error('db'); }, getActiveDepartments: async () => { throw new Error('db'); }, getTranslationMap: async () => { throw new Error('db'); }, getSiteLanguages: async () => { throw new Error('db'); } } }).locals;
    const failing = buildApp({ store: { getSignupOrganizationOptions: async () => { throw new Error('db'); }, getActiveDepartments: async () => { throw new Error('db'); }, getTranslationMap: async () => { throw new Error('db'); }, getSiteLanguages: async () => { throw new Error('db'); } } });
    const local = http.createServer(failing).listen(0); await new Promise(r => local.once('listening', r));
    const port = local.address().port;
    const silent = console.error; console.error = () => {};
    try {
        for (const url of ['/api/organization-options', '/api/departments', '/api/translations?locale=si', '/api/site-languages']) {
            const response = await fetch(`http://127.0.0.1:${port}${url}`);
            assert.equal(response.status, 503, url);
            assert.equal(response.headers.get('cache-control'), 'no-store', `${url}: a 503 must not be cached`);
            assert.match((await response.json()).error, /unavailable/);
        }
    } finally { console.error = silent; local.close(); }
});

// ---------- 7. support chat ----------
test('support message: only a real string is a message; a list or object is 400', async () => {
    current.locals.calls.length = 0;
    for (const text of [{ a: 1 }, ['hi'], 5, true, null, '   ']) {
        const result = await json(await call('POST', '/api/support/message', { body: { text } }));
        assert.equal(result.status, 400, JSON.stringify(text));
    }
    assert.equal(current.locals.calls.filter(c => c[0] === 'addMessage').length, 0);
    const ok = await json(await call('POST', '/api/support/message', { body: { text: '  hello  ' } }));
    assert.equal(ok.status, 200);
    assert.equal(current.locals.calls.find(c => c[0] === 'addMessage')[2].body, 'hello');
});

test('support rate and rate-support read their input strictly', async () => {
    const withChat = buildApp({ support: { findOpenConversation: async () => ({ id: 9, status: 'open' }), rateSupportConversation: async () => true } });
    const local = http.createServer(withChat).listen(0); await new Promise(r => local.once('listening', r));
    const url = `http://127.0.0.1:${local.address().port}/api/support`;
    const post = (p, body) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post('/rate', { messageId: 5, helpful: 'yes' })).status, 400);
    assert.equal((await post('/rate', { messageId: true, helpful: true })).status, 400);
    assert.equal((await post('/rate', { messageId: 5, helpful: false })).status, 200);
    assert.equal(withChat.locals.calls.at(-1)[3], -1);
    for (const score of [0, 6, -1, 2.5, true, [3], '3x', null]) assert.equal((await post('/rate-support', { conversationId: 4, score })).status, 400, JSON.stringify(score));
    assert.equal((await post('/rate-support', { conversationId: 4, score: 5 })).status, 200);
    assert.equal((await post('/rate-support', { conversationId: 4, score: '4' })).status, 200);
    local.close();
});

// ---------- 8. developer API ----------
test('a failing audit write never turns an error into a download: JSON error, no attachment header', async () => {
    const app = buildApp({ store: { recordSecurityEvent: async () => { throw new Error('audit write failed'); } } });
    const local = http.createServer(app).listen(0); await new Promise(r => local.once('listening', r));
    const port = local.address().port;
    for (const url of ['/team/develop/api/export?table=portal_users&format=csv', '/team/develop/api/backup?format=json', '/team/develop/api/audit/export']) {
        const response = await fetch(`http://127.0.0.1:${port}${url}`);
        assert.equal(response.status, 400, url);
        assert.match(response.headers.get('content-type'), /json/, url);
        assert.equal(response.headers.get('content-disposition'), null, `${url}: no attachment on an error`);
    }
    local.close();
});

test('a working export sets its download headers and logs first', async () => {
    const order = [];
    const app = buildApp({ store: { recordSecurityEvent: async () => { order.push('audit'); }, exportTable: async () => { order.push('read'); return { columns: ['id'], rows: [{ id: 1 }] }; } } });
    const local = http.createServer(app).listen(0); await new Promise(r => local.once('listening', r));
    const response = await fetch(`http://127.0.0.1:${local.address().port}/team/develop/api/export?table=portal_users&format=csv`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /attachment; filename="portal_users\.csv"/);
    assert.match(response.headers.get('content-type'), /text\/csv/);
    assert.deepEqual(order, ['read', 'audit']);
    local.close();
});

test('the developer console answers JSON even when the sign-in check itself fails, and clamps the row limit', async () => {
    const broken = buildApp({ developer: () => { throw new Error('session store down'); } });
    const local = http.createServer(broken).listen(0); await new Promise(r => local.once('listening', r));
    const port = local.address().port;
    const timeout = AbortSignal.timeout(3000);
    const response = await fetch(`http://127.0.0.1:${port}/team/develop/api/query`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: 'select 1' }), signal: timeout });
    assert.ok(response.status >= 400 && response.status < 600);
    assert.match(response.headers.get('content-type'), /json/);
    local.close();
    const app = buildApp();
    const second = http.createServer(app).listen(0); await new Promise(r => second.once('listening', r));
    const url = `http://127.0.0.1:${second.address().port}/team/develop/api/query`;
    const run = limit => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: 'select 1', limit }) });
    await run(100000); await run('abc'); await run(true); await run(-5); await run('40');
    assert.deepEqual(app.locals.calls.map(c => c[2].limit), [500, 200, 200, 1, 40]);
    second.close();
});

test('developer pages and stats are never cached', async () => {
    const response = await fetch(`${base}/team/develop/api/stats`, { headers: { cookie: '' } });
    assert.ok([200, 503].includes(response.status));
    assert.equal(response.headers.get('cache-control'), 'no-store');
});

// ---------- 9. scheduled jobs ----------
test('cron routes need the exact secret and compare it safely', async () => {
    const saved = process.env.CRON_SECRET;
    try {
        delete process.env.CRON_SECRET;
        assert.equal((await call('GET', '/api/cron/backup', { headers: { authorization: 'Bearer undefined' } })).status, 401, 'no secret configured: never open');
        process.env.CRON_SECRET = 's3cret';
        for (const header of [undefined, 'Bearer wrong', 's3cret', 'bearer s3cret', 'Bearer s3cre', 'Bearer s3cret2']) {
            assert.equal((await call('GET', '/api/cron/maintenance', { headers: header ? { authorization: header } : {} })).status, 401, String(header));
        }
        const ok = await call('GET', '/api/cron/backup', { headers: { authorization: 'Bearer s3cret' } });
        assert.notEqual(ok.status, 401);
    } finally { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; }
    assert.match(fs.readFileSync(path.join(root, 'api/cron.js'), 'utf8'), /safeEqual/);
});

// ---------- 10. the real security guard answers JSON on the API ----------
test('a cross-site call to an API address gets a JSON 403; a form post keeps the plain text', async () => {
    const security = createSecurity(createPortalStore(), {});
    const make = path => { const sent = {}; const res = { status(c) { sent.status = c; return this; }, json(b) { sent.json = b; return this; }, send(b) { sent.text = b; return this; } };
        security.sameOriginGuard({ method: 'POST', path, headers: { origin: 'https://evil.example', host: 'ullms.example', 'sec-fetch-site': 'cross-site' } }, res, () => { sent.passed = true; }); return sent; };
    const api = make('/api/student-pins');
    assert.equal(api.status, 403); assert.equal(api.json.code, 'API_CROSS_SITE'); assert.equal(api.text, undefined);
    const form = make('/account/login');
    assert.equal(form.status, 403); assert.equal(form.text, 'Cross-site requests are not allowed.');
});

// ---------- 11. methodsFor ----------
test('methodsFor lists the methods of an address, adds HEAD for GET and matches :params', () => {
    assert.deepEqual(methodsFor('/api/departments').sort(), ['GET', 'HEAD']);
    assert.deepEqual(methodsFor('/api/student-pins').sort(), ['DELETE', 'POST']);
    assert.deepEqual(methodsFor('/api/announcements/7/dismiss'), ['POST']);
    assert.deepEqual(methodsFor('/api/announcements//dismiss'), []);
    assert.deepEqual(methodsFor('/api/nothing'), []);
    assert.deepEqual(methodsFor('/team/admin/api/representatives/ann/messages').sort(), ['DELETE', 'GET', 'HEAD', 'POST']);
    assert.deepEqual(methodsFor('/api/'), ['GET', 'HEAD']);
});

test('explicit remove passes null to the rating store and returns neutral state', async () => {
    current.locals.calls.length = 0;
    const rating = await json(await call('POST', '/api/resource-rating', { body: { resourceId: 17, remove: true } }));
    assert.equal(rating.status, 200);
    assert.equal(current.locals.calls.at(-1)[3], null);
    assert.equal(rating.data.myRating, null);
});
