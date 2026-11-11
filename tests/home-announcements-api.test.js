// The home page gets its notices only through GET /api/announcements (no database, no express: a recording stand-in for the app).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { registerPublicApi } from '../api/public.js';
import { API_ROUTES } from '../api/registry.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function buildRoutes(store) {
    const routes = {};
    const app = {
        locals: { portalStore: store, security: { parseCookies: () => ({}) } },
        get: (path, handler) => { routes['GET ' + path] = handler; },
        post: (path, handler) => { routes['POST ' + path] = handler; },
        delete: (path, handler) => { routes['DELETE ' + path] = handler; }
    };
    registerPublicApi(app);
    return routes;
}
function call(handler) {
    const out = { headers: {}, status: 200, body: undefined };
    const res = { setHeader(k, v) { out.headers[k] = v; }, status(code) { out.status = code; return res; }, json(body) { out.body = body; return res; } };
    return handler({ query: {}, headers: {} }, res).then(() => out);
}

test('GET /api/announcements: at most 3, only the four fields, a cacheable answer', async () => {
    let askedFor = 'unset';
    const rows = [1, 2, 3, 4].map(id => ({ id, severity: 'warning', title: 'T' + id, message: 'M' + id, created_at: 'x', expires_at: null }));
    const routes = buildRoutes({ getStudentAnnouncements: async username => { askedFor = username; return rows; } });
    const answer = await call(routes['GET /api/announcements']);
    assert.equal(askedFor, null, 'everybody sees the same list: no username is passed');
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body.map(item => item.id), [1, 2, 3]);
    assert.deepEqual(Object.keys(answer.body[0]), ['id', 'severity', 'title', 'message']);
    assert.match(answer.headers['Cache-Control'], /^public, max-age=60/);
});

test('GET /api/announcements: an unknown severity becomes info, a missing text becomes an empty string', async () => {
    const routes = buildRoutes({ getStudentAnnouncements: async () => [{ id: 9, severity: '<script>', title: null, message: undefined }] });
    const { body } = await call(routes['GET /api/announcements']);
    assert.deepEqual(body, [{ id: 9, severity: 'info', title: '', message: '' }]);
});

test('GET /api/announcements: an empty list is an empty array; a database failure is 503 and never cached', async () => {
    assert.deepEqual((await call(buildRoutes({ getStudentAnnouncements: async () => [] })['GET /api/announcements'])).body, []);
    const original = console.error; console.error = () => {};
    try {
        const failed = await call(buildRoutes({ getStudentAnnouncements: async () => { throw new Error('down'); } })['GET /api/announcements']);
        assert.equal(failed.status, 503);
        assert.equal(failed.headers['Cache-Control'], 'no-store');
        assert.ok(typeof failed.body.error === 'string');
    } finally { console.error = original; }
});

test('the route is listed in the registry once, as a public GET', () => {
    const lines = API_ROUTES.filter(route => route.path === '/api/announcements');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].method, 'GET');
    assert.equal(lines[0].access, 'public');
});

test('the home page holds no data and no store call; its script asks the API', () => {
    const page = read('pages/index.jsx');
    assert.doesNotMatch(page, /portalStore|getStudentAnnouncements|escapeHtml/);
    assert.match(page, /id="publicAnnouncements"[^>]*hidden/);
    assert.match(page, /<script src="\/js\/public-announcements\.js" defer><\/script>/);
    assert.match(read('pages/js/public-announcements.js'), /fetch\('\/api\/announcements'/);
    assert.match(read('pages/css/global.css'), /\.public-announcement-banner\[hidden\]\s*\{\s*display:\s*none;/, 'hidden must win over display: grid');
});

test('the script fills the banner with textContent (no HTML from the data) and shows it', async () => {
    const created = [];
    const makeElement = tag => ({ tag, className: '', textContent: '', children: [], append(...c) { this.children.push(...c); }, appendChild(c) { this.children.push(c); } });
    const banner = Object.assign(makeElement('section'), { hidden: true });
    const sandbox = {
        window: {},
        document: { getElementById: id => (id === 'publicAnnouncements' ? banner : null), createElement: tag => { const e = makeElement(tag); created.push(e); return e; } },
        fetch: async url => { sandbox.asked = url; return { ok: true, json: async () => [{ severity: 'critical', title: '<b>Hi</b>', message: 'x & y' }, { severity: 'evil', title: 'B', message: 'C' }] }; },
        String, Array
    };
    sandbox.window.fetch = sandbox.fetch;
    vm.runInNewContext(read('pages/js/public-announcements.js'), sandbox);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(sandbox.asked, '/api/announcements');
    assert.equal(banner.hidden, false);
    assert.equal(banner.children.length, 2);
    assert.equal(banner.children[0].className, 'public-announcement public-announcement-critical');
    assert.equal(banner.children[0].children[0].textContent, '<b>Hi</b>', 'kept as text, not turned into markup');
    assert.equal(banner.children[1].className, 'public-announcement public-announcement-info');
});

test('the script leaves the banner hidden when the API fails or answers nothing', async () => {
    for (const fetchImpl of [async () => ({ ok: false, json: async () => ({}) }), async () => { throw new Error('offline'); }, async () => ({ ok: true, json: async () => [] })]) {
        const banner = { hidden: true, appendChild() { throw new Error('nothing to add'); } };
        const sandbox = { window: { fetch: fetchImpl }, document: { getElementById: () => banner, createElement: () => ({}) }, fetch: fetchImpl, String, Array };
        vm.runInNewContext(read('pages/js/public-announcements.js'), sandbox);
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(banner.hidden, true);
    }
});
