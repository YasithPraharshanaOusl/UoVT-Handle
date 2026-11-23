// Tests for: edge cache headers on the six public pages (anonymous visitors only), no per-visitor text in them,
// and staff pages staying no-store.  Run with:  npm test   (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isEdgeCacheable, hasSessionCookie, applyPublicCache, PUBLIC_PAGE_CACHE, PRIVATE_PAGE_CACHE, EDGE_CACHED_PATHS } from '../lib/public-cache.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const req = (p, cookie, method = 'GET') => ({ method, path: p, headers: cookie ? { cookie } : {} });

async function loadPage(file) {
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `page-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; } finally { fs.rmSync(tmp, { force: true }); }
}

test('the six public paths are cacheable for an anonymous GET', () => {
    assert.deepEqual([...EDGE_CACHED_PATHS].sort(), ['/', '/about', '/contact', '/privacy', '/services', '/terms']);
    for (const p of EDGE_CACHED_PATHS) assert.equal(isEdgeCacheable(req(p)), true, p);
    assert.equal(isEdgeCacheable(req('/about/')), true);
    assert.equal(isEdgeCacheable(req('/account/login')), false);
    assert.equal(isEdgeCacheable(req('/team')), false);
});

test('any session cookie makes the page private; the device cookie alone does not', () => {
    for (const name of ['sessionToken', 'staffSessionToken', 'adminSessionToken', 'devSessionToken', 'devChallenge']) {
        assert.equal(hasSessionCookie(req('/', `a=b; ${name}=x`)), true, name);
        assert.equal(isEdgeCacheable(req('/', `${name}=x`)), false, name);
    }
    assert.equal(isEdgeCacheable(req('/', 'deviceId=abc')), true);
    assert.equal(hasSessionCookie(req('/', 'notsessionToken=1')), false); // a longer cookie name is not a session cookie
});

test('only GET and HEAD are cacheable', () => {
    assert.equal(isEdgeCacheable(req('/', '', 'POST')), false);
    assert.equal(isEdgeCacheable(req('/', '', 'HEAD')), true);
});

test('applyPublicCache sets the right header and marks the response', () => {
    const make = () => { const h = {}; return { h, locals: {}, setHeader(k, v) { h[k] = v; } }; };
    const a = make();
    assert.equal(applyPublicCache(req('/'), a), true);
    assert.equal(a.h['Cache-Control'], PUBLIC_PAGE_CACHE);
    assert.match(PUBLIC_PAGE_CACHE, /s-maxage=60, stale-while-revalidate=300/);
    assert.equal(a.locals.edgeCached, true);
    const b = make();
    assert.equal(applyPublicCache(req('/', 'sessionToken=abc'), b), false);
    assert.equal(b.h['Cache-Control'], PRIVATE_PAGE_CACHE);
    assert.equal(b.locals.edgeCached, false);
});

test('all six page files call applyPublicCache and none sets its own Cache-Control', () => {
    for (const f of ['index', 'about', 'services', 'contact', 'privacy', 'terms']) {
        const src = read(`pages/${f}.jsx`);
        assert.match(src, /applyPublicCache\(req, res\)/, f);
        assert.doesNotMatch(src, /Cache-Control/, f);
    }
});

test('privacy and terms pages carry the header and no per-visitor text', async () => {
    for (const f of ['privacy', 'terms']) {
        const render = await loadPage(`pages/${f}.jsx`);
        const send = (cookie) => { const h = {}; let html = ''; render(req('/' + f, cookie), { locals: {}, setHeader(k, v) { h[k] = v; }, send(b) { html = b; } }); return { h, html }; };
        const anon = send(), other = send('deviceId=zzz');
        assert.equal(anon.h['Cache-Control'], PUBLIC_PAGE_CACHE);
        assert.equal(anon.html, other.html, `${f} text must not depend on the visitor`);
        assert.equal(send('sessionToken=q').h['Cache-Control'], PRIVATE_PAGE_CACHE);
    }
});

test('the home page does not read the visitor (announcements are for everybody)', () => {
    const src = read('pages/index.jsx');
    assert.doesNotMatch(src, /portalStore|getStudentAnnouncements/, 'the page holds no data; its script asks /api/announcements');
    assert.match(src, /\/js\/public-announcements\.js/);
    assert.doesNotMatch(src, /req\.headers|cookie|username/i);
});

test('server.js: cacheable pages skip the device cookie, everyone else keeps the device check', () => {
    const src = read('server.js');
    assert.match(src, /isEdgeCacheable\(req\)\s*\n\s*\? next\(\)\s*\n\s*: app\.locals\.security\.deviceGate/);
    assert.match(src, /res\.locals\.edgeCached === true/);
});

test('birthday still works on a cached page: files load lazily from the browser key', () => {
    const src = read('server.js');
    assert.match(src, /localStorage\.getItem\('ullms-birthday'\)/);
    assert.match(src, /\/js\/birthday\.js/);
    assert.match(read('pages/js/birthday.js'), /const KEY = 'ullms-birthday'/);
});

test('staff and private pages stay no-store (back/forward cache trade-off, BUG-31)', () => {
    assert.match(read('server.js'), /req\.path\.startsWith\('\/team'\)\) \{\s*\n\s*res\.setHeader\('Cache-Control', 'no-store'\)/);
    assert.match(read('lib/team.js'), /Cache-Control', 'no-store'/);
    assert.match(read('pages/account.jsx'), /Cache-Control', 'no-store'/);
});
