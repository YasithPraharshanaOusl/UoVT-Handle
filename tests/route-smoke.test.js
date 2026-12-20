// Tests for: route smoke test with NO database (IMP-05 / IMP-08, part).
// Starts the real server in a child process with an empty environment (no database, no mail, no Redis) and asks the
// public, sign-in and private pages. Rule: a visitor never gets a bare error. Every answer has a request id, every
// HTML answer has a title with the brand, and private areas are marked noindex.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
let child; let base = '';

before(async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: root, env: { PATH: process.env.PATH, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    base = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('server did not start in 20 s')), 20000);
        let text = '';
        child.stdout.on('data', chunk => {
            text += chunk;
            const match = /Server running on (http:\/\/localhost:\d+)/.exec(text);
            if (match) { clearTimeout(timer); resolve(match[1]); }
        });
        child.on('exit', code => { clearTimeout(timer); reject(new Error('server exited with ' + code)); });
    });
});
after(() => { child?.kill(); });

const get = path => fetch(base + path, { redirect: 'manual' });

// [path, allowed statuses, must be noindex]
const PAGES = [
    ['/', [200, 503], false], ['/about', [200, 503], false], ['/services', [200, 503], false],
    ['/contact', [200, 503], false], ['/privacy', [200, 503], false], ['/terms', [200, 503], false],
    ['/login', [200, 503], false],
    ['/account/login', [200, 503], true], ['/account/signup', [200, 503], true], ['/account/forgot', [200, 503], true],
    ['/team', [200], true], ['/team/admin/login', [200], true], ['/team/support/login', [200], true], ['/team/management/login', [200], true],
    ['/team/support/signup', [200], true], ['/team/develop/login', [200, 503], true], ['/team/representative/login', [200], true]
];

for (const [path, statuses, noindex] of PAGES) {
    test(`page ${path}: allowed status, brand title, request id${noindex ? ', noindex' : ''}`, async () => {
        const response = await get(path);
        assert.ok(statuses.includes(response.status), `${path} answered ${response.status}`);
        const html = await response.text();
        assert.match(response.headers.get('content-type') || '', /text\/html/);
        assert.match(html, /<title>[^<]*ULLMS[^<]*<\/title>/, 'one title with the brand');
        assert.equal((html.match(/<title>/g) || []).length, 1, 'exactly one <title>');
        assert.ok(response.headers.get('x-request-id'), 'request id header');
        if (noindex) assert.match(response.headers.get('x-robots-tag') || '', /noindex/);
        else assert.doesNotMatch(response.headers.get('x-robots-tag') || '', /noindex/);
    });
}

test('503 pages explain themselves: Retry link and the request id are on the page', async () => {
    const response = await get('/about');
    if (response.status !== 503) return;
    const html = await response.text();
    assert.ok(html.includes(response.headers.get('x-request-id')), 'the request id is printed on the page');
    assert.match(html, /Retry|Try again/i);
});

test('private pages without a session send the visitor to sign in, they do not show data', async () => {
    for (const path of ['/team/admin/dashboard', '/team/develop/dashboard', '/team/support/inbox', '/team/management/dashboard']) {
        const response = await get(path);
        assert.ok([302, 303].includes(response.status), `${path} answered ${response.status}`);
        assert.match(response.headers.get('location') || '', /login/);
    }
});

test('Management API denies unauthenticated access without exposing workspace data', async () => {
    const response = await get('/team/management/api/representatives');
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.match(body.error || '', /Management Workspace access is required/);
    assert.equal(body.requests, undefined);
});

test('healthz is free; the deep check and the developer health route need a session', async () => {
    assert.deepEqual(await (await get('/healthz')).json(), { ok: true });
    for (const path of ['/healthz?deep=1', '/team/develop/health']) {
        const response = await get(path);
        assert.equal(response.status, 401, path);
        const text = await response.text();
        assert.ok(!/postgres|mongo|redis/i.test(text), 'no service detail without a session');
    }
});

test('sitemap and robots answer as plain text/XML', async () => {
    assert.equal((await get('/sitemap.xml')).status, 200);
    const robots = await get('/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(await robots.text(), /User-agent/i);
});

test('app icons and the manifest are served, and every page links the touch icon once', async () => {
    const manifest = await (await get('/manifest.webmanifest')).json();
    for (const icon of manifest.icons) {
        const response = await get(icon.src);
        assert.equal(response.status, 200, icon.src);
        assert.match(response.headers.get('content-type') || '', /image\/png/);
    }
    assert.equal((await get('/icons/apple-touch-icon.png')).status, 200);
    const page = await (await get('/team/admin/login')).text();
    assert.equal((page.match(/rel="apple-touch-icon"/g) || []).length, 1);
    assert.equal((page.match(/rel="manifest"/g) || []).length, 1);
});

test('/status answers 200 even with no database, says "Not working" for the account data, is noindex and names no service', async () => {
    const response = await get('/status');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('x-robots-tag') || '', /noindex/);
    assert.ok(response.headers.get('x-request-id'));
    const html = await response.text();
    assert.equal((html.match(/<title>/g) || []).length, 1);
    assert.match(html, /<title>[^<]*ULLMS[^<]*<\/title>/);
    assert.match(html, /Not working/);
    assert.ok(!/postgres|supabase|mongo|redis|ECONN|connection string/i.test(html));
});
