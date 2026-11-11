// About, Services and Contact get their text only through GET /api/site-content (no database, no express: stand-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { registerPublicApi } from '../api/public.js';
import { API_ROUTES } from '../api/registry.js';
import { createSiteContent } from '../lib/site-content.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function fakeStore(rows = {}) {
    return {
        getSiteContentRow: async key => rows[key] || null,
        saveSiteContentRow: async (key, content) => { rows[key] = { content, version: String(Date.now()) + Math.random() }; return rows[key]; },
        deleteSiteContentRow: async key => { delete rows[key]; },
        getPublicResourceCounts: async () => ({}),
        redisCommand: async () => null
    };
}
function setup(siteContent) {
    const routes = {};
    const app = { locals: { portalStore: {}, security: { parseCookies: () => ({}) }, siteContent },
        get: (p, h) => { routes[p] = h; }, post() {}, delete() {} };
    registerPublicApi(app);
    return async query => {
        const out = { headers: {}, status: 200, body: undefined };
        const res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
        await routes['/api/site-content']({ query, headers: {}, app }, res);
        return out;
    };
}

test('each of the three pages answers { page, html } with its <main> block, cacheable', async () => {
    const ask = setup(createSiteContent({ store: fakeStore(), env: {} }));
    const classes = { about: 'info-page', services: 'services-page', contact: 'info-page' };
    for (const page of ['about', 'services', 'contact']) {
        const answer = await ask({ page });
        assert.equal(answer.status, 200, page);
        assert.deepEqual(Object.keys(answer.body), ['page', 'html']);
        assert.equal(answer.body.page, page);
        assert.ok(answer.body.html.startsWith(`<main class="${classes[page]}"`), page);
        assert.match(answer.headers['Cache-Control'], /^public, max-age=60/);
    }
});

test('a missing, unknown, repeated or odd ?page= is 400 JSON, no-store (never a page, never a stack)', async () => {
    const ask = setup(createSiteContent({ store: fakeStore(), env: {} }));
    for (const query of [{}, { page: '' }, { page: 'admin' }, { page: 'About' }, { page: ['about', 'contact'] }, { page: { a: 1 } }, { page: '../x' }, { page: 'constructor' }]) {
        const answer = await ask(query);
        assert.equal(answer.status, 400, JSON.stringify(query));
        assert.equal(answer.headers['Cache-Control'], 'no-store');
        assert.match(answer.body.error, /about, services, contact/);
    }
});

test('what the admin saves is what the API answers at once, and the text stays escaped', async () => {
    const siteContent = createSiteContent({ store: fakeStore(), env: {} });
    const ask = setup(siteContent);
    const before = (await ask({ page: 'contact' })).body.html;
    const saved = await siteContent.save('contact', { phone: '+94 77 123 4567', email: 'help@example.lk' }, 'admin');
    assert.ok(saved.content);
    const after = (await ask({ page: 'contact' })).body.html;
    assert.notEqual(after, before);
    assert.ok(after.includes('help@example.lk') && after.includes('94771234567'));
    await siteContent.save('about', { noticeText: '<script>alert(1)</script>' }, 'admin');
    const about = (await ask({ page: 'about' })).body.html;
    assert.ok(!about.includes('<script>alert(1)</script>'), 'raw script text must never reach the page');
});

test('a database that is down still gives the default text (200); a failing builder is a 503 that is not cached', async () => {
    const down = fakeStore(); down.getSiteContentRow = async () => { throw new Error('down'); };
    const original = console.error; console.error = () => {};
    try {
        const ok = await setup(createSiteContent({ store: down, env: {} }))({ page: 'about' });
        assert.equal(ok.status, 200);
        const bad = await setup({ render: async () => { throw new Error('boom'); } })({ page: 'about' });
        assert.equal(bad.status, 503);
        assert.equal(bad.headers['Cache-Control'], 'no-store');
        assert.equal(typeof bad.body.error, 'string');
    } finally { console.error = original; }
});

test('registry: one public GET line for /api/site-content', () => {
    const lines = API_ROUTES.filter(r => r.path === '/api/site-content');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].method, 'GET');
    assert.equal(lines[0].access, 'public');
});

test('the three pages are frames: no store, no site-content call, one shell <main>, the loader script', () => {
    for (const page of ['about', 'services', 'contact']) {
        const src = read(`pages/${page}.jsx`);
        assert.doesNotMatch(src, /renderMain|siteContent|portalStore/, page);
        assert.match(src, new RegExp(`<main id="siteMain" data-site-page="${page}"`), page);
        assert.match(src, /<script src="\/js\/site-main\.js" defer><\/script>/, page);
        assert.match(src, /<noscript>/, page);
        assert.match(src, /<title>\$\{pageTitle\(/, 'the title and the description stay in the frame for search engines');
    }
});

function runLoader({ fetchImpl, page = 'about' }) {
    const events = [];
    const shell = { removed: false, outerHTML: '', status: { textContent: 'Loading…' },
        getAttribute: n => (n === 'data-site-page' ? page : null), removeAttribute(n) { if (n === 'aria-busy') this.removed = true; },
        querySelector: () => shell.status };
    const sandbox = { window: { fetch: fetchImpl }, fetch: fetchImpl, encodeURIComponent, Event: class { constructor(t) { this.type = t; } },
        document: { getElementById: id => (id === 'siteMain' ? shell : null), dispatchEvent: e => events.push(e.type) } };
    vm.runInNewContext(read('pages/js/site-main.js'), sandbox);
    return { shell, events, sandbox };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

test('loader: asks the API for its own page, swaps the block in, then announces it', async () => {
    let asked;
    const { shell, events } = runLoader({ fetchImpl: async url => { asked = url; return { ok: true, json: async () => ({ page: 'about', html: '<main class="info-page">Hi</main>' }) }; } });
    await tick();
    assert.equal(asked, '/api/site-content?page=about');
    assert.equal(shell.outerHTML, '<main class="info-page">Hi</main>');
    assert.deepEqual(events, ['site-main-ready']);
});

test('loader: an HTTP error, a thrown error, a wrong page or an empty html shows the message and keeps the page', async () => {
    const answers = [
        async () => ({ ok: false, json: async () => ({}) }),
        async () => { throw new Error('offline'); },
        async () => ({ ok: true, json: async () => ({ page: 'contact', html: '<main>x</main>' }) }),
        async () => ({ ok: true, json: async () => ({ page: 'about', html: '' }) })
    ];
    for (const fetchImpl of answers) {
        const { shell, events } = runLoader({ fetchImpl });
        await tick();
        assert.equal(shell.outerHTML, '');
        assert.deepEqual(events, []);
        assert.match(shell.status.textContent, /could not be loaded/);
        assert.equal(shell.removed, true);
    }
});

test('story switch: starts at once when the story is on the page, else waits for site-main-ready', () => {
    const script = read('pages/js/story-switch.js');
    const listeners = [];
    let box = null;
    const sandbox = { document: { querySelector: () => box, addEventListener: (name, fn) => listeners.push([name, fn]) }, localStorage: { getItem: () => 'en' }, String };
    vm.runInNewContext(script, sandbox);
    assert.equal(listeners.length, 1);
    assert.equal(listeners[0][0], 'site-main-ready');
    const mk = lang => ({ hidden: false, getAttribute: n => (n === 'lang' ? lang : null) });
    const blocks = [mk('en'), mk('si')];
    const sw = { hidden: true, querySelectorAll: () => [] };
    box = { querySelector: () => sw, querySelectorAll: () => blocks };
    listeners[0][1]();
    assert.equal(sw.hidden, false, 'the switch appears once the text is in');
    assert.deepEqual(blocks.map(b => b.hidden), [false, true]);
});
