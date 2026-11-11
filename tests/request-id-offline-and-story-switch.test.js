// Tests for: request id in log lines and JSON error bodies, themed 503 pages, story language switch, footer credit,
// admin sign-in lock countdown, service-worker strategy and offline page.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { renderErrorPage } from '../lib/error-pages.js';
import { pageTitle } from '../lib/ui-config.js';
import { DEFAULTS, renderAboutMain } from '../lib/site-content.js';
import { requestContext, installRequestLogging, currentRequestId } from '../lib/request-context.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('maintenance and database-down pages are themed, show the request id and escape the admin message (IMP-10)', () => {
    const maintenance = renderErrorPage(503, 'abcd1234ef', { kind: 'maintenance', message: '<b>Back at 5</b>' });
    assert.match(maintenance, /<title>[^<]*UoVT<\/title>/);
    assert.ok(maintenance.includes('We will be back soon.') && maintenance.includes('Try again'));
    assert.ok(maintenance.includes('&lt;b&gt;Back at 5&lt;/b&gt;') && !maintenance.includes('<b>Back at 5'));
    assert.ok(maintenance.includes('Reference: abcd1234ef') && maintenance.includes('var(--t-accent'));
    const database = renderErrorPage(503, 'abcd1234ef', { kind: 'database' });
    assert.ok(database.includes('We cannot reach our data right now') && database.includes('503'));
    assert.ok(renderErrorPage(503, 'abcd1234ef').includes('Temporarily unavailable'), 'plain 503 is unchanged');
    const server = read('server.js') + read('lib/maintenance-gate.js');
    assert.match(server, /kind: 'maintenance'/);
    assert.match(server, /kind: 'database'/);
    assert.ok(!server.includes('Student Learning Space is temporarily unavailable. Please try again later.'), 'no bare-text 503 left');
});

test('every log line of a request carries its id, and JSON errors carry it too (IMP-14)', async () => {
    const lines = [];
    const fake = { error: (...a) => lines.push(['error', ...a]), warn: (...a) => lines.push(['warn', ...a]) };
    installRequestLogging(fake);
    installRequestLogging(fake); // twice is harmless
    fake.error('outside request');
    assert.deepEqual(lines.pop(), ['error', 'outside request']);

    const req = { id: 'req12345abcd' };
    const sent = [];
    const res = { statusCode: 200, json(body) { sent.push(body); return this; } };
    await new Promise(resolve => requestContext(req, res, () => {
        assert.equal(currentRequestId(), 'req12345abcd');
        fake.error('Dashboard failed:', new Error('x'));
        fake.warn({ not: 'a string' });
        fake.error('[req12345abcd] already tagged');
        setTimeout(() => { fake.error('after await'); assert.equal(currentRequestId(), 'req12345abcd'); resolve(); }, 5);
    }));
    assert.equal(lines[0][1], '[req12345abcd] Dashboard failed:');
    assert.equal(lines[1][1], '[req12345abcd]');
    assert.equal(lines[2][1], '[req12345abcd] already tagged');
    assert.equal(lines[3][1], '[req12345abcd] after await');

    res.statusCode = 503; res.json({ error: 'Support chat is temporarily unavailable.' });
    res.statusCode = 200; res.json({ ok: true });
    res.statusCode = 503; res.json([1, 2]);
    assert.deepEqual(sent[0], { error: 'Support chat is temporarily unavailable.', requestId: 'req12345abcd' });
    assert.deepEqual(sent[1], { ok: true }, 'success bodies are untouched');
    assert.deepEqual(sent[2], [1, 2], 'arrays are untouched');
    assert.match(read('server.js'), /app\.use\(requestContext\)/);
});

test('the story has a language switch that starts from the saved language and works without JavaScript (STY-02)', () => {
    const html = renderAboutMain(DEFAULTS.about);
    assert.ok(html.includes('class="info-story-switch"') && html.includes('hidden'), 'switch is hidden until JavaScript runs');
    assert.ok(html.includes('data-story-lang="en"') && html.includes('data-story-lang="si"'));
    assert.ok(html.indexOf('lang="en"><h2 id="story-title"') < html.indexOf('lang="si"><h2'), 'English stays first without JavaScript');
    assert.ok(!/<script/.test(html), 'the page body carries no script tag; the switch is a static file');
    assert.match(read('pages/about.jsx'), /<script src="\/js\/story-switch\.js" defer><\/script>/);
    assert.ok(html.includes('Yasith Praharshana Samaranayaka') && /[\u0D80-\u0DFF]{5,}/.test(html), 'both stories are still on the page');

    // Run the real script against a tiny fake page.
    const mk = lang => ({ hidden: false, getAttribute: n => (n === 'lang' ? lang : null) });
    const blocks = [mk('en'), mk('si')];
    const btn = lang => { const b = { pressed: '', handlers: [], getAttribute: n => (n === 'data-story-lang' ? lang : null), setAttribute(n, v) { if (n === 'aria-pressed') b.pressed = v; }, addEventListener(_, f) { b.handlers.push(f); } }; return b; };
    const buttons = [btn('en'), btn('si')];
    const sw = { hidden: true, querySelectorAll: () => buttons };
    const box = { querySelector: () => sw, querySelectorAll: sel => (sel === '.info-story-text' ? blocks : []) };
    const STORY_SWITCH_SCRIPT = read('pages/js/story-switch.js');
    const run = saved => {
        blocks.forEach(b => { b.hidden = false; }); sw.hidden = true;
        vm.runInNewContext(STORY_SWITCH_SCRIPT, { document: { querySelector: () => box }, localStorage: { getItem: () => saved }, String });
    };
    run('si');
    assert.equal(sw.hidden, false);
    assert.deepEqual(blocks.map(b => b.hidden), [true, false], 'Sinhala first for a Sinhala visitor');
    assert.deepEqual(buttons.map(b => b.pressed), ['false', 'true']);
    buttons[0].handlers[0].call(buttons[0]);
    assert.deepEqual(blocks.map(b => b.hidden), [false, true], 'the switch changes the language');
    run('en');
    assert.deepEqual(blocks.map(b => b.hidden), [false, true]);
    vm.runInNewContext(STORY_SWITCH_SCRIPT, { document: { querySelector: () => box }, localStorage: { getItem() { throw new Error('blocked'); } }, String });
    assert.equal(sw.hidden, false, 'blocked storage falls back to English');
    assert.match(read('pages/css/content.css'), /\.info-story-text\[hidden\]/);
});

test('footer carries the credit line in both languages (STY-04)', () => {
    const footer = read('component/footer.comp.jsx');
    assert.ok(footer.includes('Built by a UoVT student, for UoVT students.'));
    assert.ok(footer.includes('lang="si"') && footer.includes('UoVT සිසුවෙකු විසින්, UoVT සිසුන් වෙනුවෙන්'));
});

test('admin sign-in counts the lock down and enables the button at the end (BUG-20, ADM-02)', () => {
    const login = read('pages/team/admin/login.jsx');
    assert.ok(login.includes('id="lockTimer"') && login.includes('data-seconds="${wait}"'));
    assert.ok(login.includes("disabled' : ''") && login.includes('id="loginButton"'));
    assert.ok(login.includes('You can try again now.'));
    assert.match(login, /Number\(throttle\.retryAfter\) \|\| 0/);
    assert.ok(login.includes('function formatClock'));
    assert.match(read('pages/css/admin.css'), /\.admin-button\[disabled\]/);
});

test('service worker: network first for pages, CSS and JS, cache first for fonts and images, themed offline page (LOAD-16)', async () => {
    const sw = read('pages/sw.js');
    assert.match(sw, /kind === 'font' \|\| kind === 'image' \? cacheFirst/);
    assert.match(sw, /networkFirst\(event\.request\)/);
    assert.match(sw, /request\.mode === 'navigate'\) return offlinePage\(\)/);
    assert.ok(sw.includes("startsWith('/team')") && sw.includes("startsWith('/api/')"), 'staff pages and APIs are never intercepted');
    assert.ok(sw.includes('uovt-theme') && sw.includes('prefers-color-scheme:dark'));
    assert.ok(sw.includes(`<title>${pageTitle('Offline').replace('\u00b7', '\\u00b7')}</title>`), 'offline title matches pageTitle()');
    // Run it with a fake worker scope to prove the three behaviours.
    const handlers = {};
    const store = new Map();
    const cache = { match: async r => store.get(r.url), put: async (r, v) => { store.set(r.url, v); } };
    let online = true;
    const ctx = {
        self: { location: { search: '?v=abc', origin: 'https://x.test' }, addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting() {}, clients: { claim() {} } },
        caches: { open: async () => cache, match: async r => store.get(r.url), keys: async () => [], delete: async () => true },
        fetch: async r => { if (!online) throw new Error('offline'); return new Response('ok', { status: 200 }); },
        URL, URLSearchParams, Response, Promise
    };
    vm.runInNewContext(sw, ctx);
    const ask = async (url, destination, mode = 'no-cors') => {
        let answer; handlers.fetch({ request: { url, method: 'GET', destination, mode }, respondWith: p => { answer = p; } });
        return answer === undefined ? null : answer;
    };
    const first = await ask('https://x.test/css/a.css', 'style');
    assert.equal(await first.text(), 'ok', 'online: answered from the network and stored');
    online = false;
    const offlineNav = await ask('https://x.test/about', 'document', 'navigate');
    assert.equal(offlineNav.status, 503);
    assert.ok((await offlineNav.text()).includes('You are offline'));
    const cachedCss = await ask('https://x.test/css/a.css', 'style');
    assert.equal(await cachedCss.text(), 'ok', 'a stylesheet seen before still loads offline');
    assert.equal(await ask('https://x.test/team/admin/login', 'document', 'navigate'), null, 'staff pages are not intercepted');
});
