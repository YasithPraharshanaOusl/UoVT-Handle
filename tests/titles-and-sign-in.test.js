// Tests for: the one page-title rule, the UoVT spelling, and sign-in pages that still work when the database is down.
// Run with:  npm test      (no database needed)
import test from 'node:test';
import { createStaffCredentials } from '../lib/staff-credentials.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageTitle, getUiConfig } from '../lib/ui-config.js';
import { createDeveloperAuth } from '../lib/developer-auth.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(dir, wanted = /\.(js|jsx|md|json|css|webmanifest)$/) {
    const found = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.git', '.vercel'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) found.push(...sourceFiles(full, wanted));
        else if (wanted.test(entry.name) && entry.name !== 'package-lock.json') found.push(full);
    }
    return found;
}

test('pageTitle puts the page first, then the space, then the brand', () => {
    assert.equal(pageTitle('Privacy'), 'Privacy · UoVT');
    assert.equal(pageTitle('Login', { space: 'admin' }), 'Login · Admin · UoVT');
    assert.equal(pageTitle('Inbox', { space: 'support' }), 'Inbox · Support · UoVT');
    assert.equal(pageTitle('Overview', { space: 'developer' }), 'Overview · Developer · UoVT');
    assert.equal(pageTitle('Dashboard', { space: 'representative' }), 'Dashboard · Representative · UoVT');
    assert.equal(pageTitle('', { space: 'admin' }), 'Admin · UoVT');
});

test('pageTitle keeps tabs short, tidy and on-brand', () => {
    const long = pageTitle('A very long page name that would push the brand out of the browser tab completely', { space: 'admin' });
    assert.ok(long.length <= 60, long);
    assert.ok(long.endsWith('Admin · UoVT'), long);
    assert.equal(pageTitle('  Two   spaces \n here '), 'Two spaces here · UoVT');
    assert.equal(pageTitle('Anything', { space: 'not-a-space' }), 'Anything · UoVT');
    assert.equal(pageTitle('Privacy', { env: { APP_BRAND: 'Example' } }), 'Privacy · Example');
    assert.equal(getUiConfig({}).brand, 'UoVT');
});

test('the university name is spelled UoVT everywhere (storage keys like uovt-theme are code, not brand text)', () => {
    const bad = [];
    for (const file of sourceFiles(root)) {
        if (file.includes(`${path.sep}tests${path.sep}`) || file.endsWith('plan.md')) continue;
        const text = fs.readFileSync(file, 'utf8');
        for (const match of text.matchAll(/\bu[o]v[t]\b/gi)) {
            if (match[0] === 'UoVT' || match[0] === 'uovt') continue;
            bad.push(`${path.relative(root, file)}: ${match[0]}`);
        }
    }
    assert.deepEqual(bad, []);
});

test('every <title> in the source is built with pageTitle(), so no page can lose the brand', () => {
    const plain = [];
    const dirs = ['lib', 'pages', 'component', 'api'].map(d => path.join(root, d));
    const files = [path.join(root, 'server.js'), ...dirs.flatMap(d => sourceFiles(d, /\.(js|jsx)$/))];
    for (const file of files) {
        // The service worker runs in the browser and cannot import pageTitle(); its one offline title is checked against it in
        // tests/request-id-offline-and-story-switch.test.js.
        if (file.endsWith(path.join('pages', 'sw.js'))) continue;
        const text = fs.readFileSync(file, 'utf8');
        for (const match of text.matchAll(/<title>([\s\S]*?)<\/title>/g)) {
            if (!match[1].includes('pageTitle(')) plain.push(`${path.relative(root, file)}: <title>${match[1].trim().slice(0, 50)}`);
        }
    }
    assert.deepEqual(plain, []);
});

test('the empty duplicate support page is gone and its old address redirects', () => {
    assert.equal(fs.existsSync(path.join(root, 'pages/team/support/dashbord.jsx')), false);
    assert.match(fs.readFileSync(path.join(root, 'lib/team.js'), 'utf8'), /\/team\/support\/dashbord[\s\S]{0,80}301[\s\S]{0,40}\/team\/support\/dashboard/);
});

test('the service worker installs even when the home page is not a 2xx response', () => {
    const worker = fs.readFileSync(path.join(root, 'pages/sw.js'), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(worker, /addAll\s*\(/);
    const shell = worker.match(/const SHELL = \[([^\]]*)\]/)[1];
    assert.doesNotMatch(shell, /'\/'/);
});

// ---------- developer sign-in without a database ----------
function withDeveloperEnv(run) {
    const keep = { ...process.env };
    Object.assign(process.env, { DEV_USERNAME: 'dev-user', DEV_PASSWORD: 'a-long-dev-password-1', DEV_VERIFY_TOKEN: 'a-long-verify-token-1' });
    delete process.env.DEV_EMAIL;
    return Promise.resolve(run()).finally(() => {
        for (const key of ['DEV_USERNAME', 'DEV_PASSWORD', 'DEV_VERIFY_TOKEN', 'DEV_EMAIL']) {
            if (key in keep) process.env[key] = keep[key]; else delete process.env[key];
        }
    });
}

function developerHarness() {
    const down = async () => { const error = new Error('connection is not configured'); error.code = 'PORTAL_DATABASE_NOT_CONFIGURED'; throw error; };
    const store = { getSession: down, deleteSession: down, recordSecurityEvent: down, isDeveloperLoginChallengeOpen: down };
    const security = {
        checkThrottle: down,
        parseCookies: req => Object.fromEntries(String(req.headers?.cookie || '').split(';').filter(Boolean).map(part => part.trim().split('='))),
        appendCookie: () => {},
        isSecureRequest: () => true
    };
    const out = { status: 200, html: '', redirect: null };
    const res = {
        setHeader() {},
        status(code) { out.status = code; return this; },
        send(body) { out.html = String(body); return this; },
        redirect(code, location) { out.status = code; out.redirect = location; return this; }
    };
    return { auth: createDeveloperAuth({ store, security, mailService: null }), res, out };
}

test('developer sign-in shows its form (not a bare 500) when the database is unreachable', () => withDeveloperEnv(async () => {
    const { auth, res, out } = developerHarness();
    await auth.handle({ method: 'GET', params: { action: 'login' }, headers: {}, body: {} }, res);
    assert.equal(out.status, 503);
    assert.match(out.html, /name="username"/);
    assert.match(out.html, /name="password"/);
    assert.match(out.html, /href="\/healthz"/);
    assert.match(out.html, /<title>Login · Developer · UoVT<\/title>/);
}));

test('developer sign-in refuses a real attempt while the database is down, and never accepts it', () => withDeveloperEnv(async () => {
    const { auth, res, out } = developerHarness();
    await auth.handle({
        method: 'POST', params: { action: 'login' }, headers: {},
        body: { step: 'credentials', username: process.env.DEV_USERNAME, password: process.env.DEV_PASSWORD }
    }, res);
    assert.equal(out.status, 503);
    assert.doesNotMatch(out.html, /name="verifyToken"/);
    assert.equal(out.redirect, null);
}));

test('developer log out still signs the person out when the database is unreachable', () => withDeveloperEnv(async () => {
    const { auth, res, out } = developerHarness();
    await auth.handle({ method: 'POST', params: { action: 'logout' }, headers: { cookie: `devSessionToken=${'a'.repeat(43)}` }, body: {} }, res);
    assert.equal(out.status, 303);
    assert.equal(out.redirect, '/team/develop/login');
}));

// ---------- admin sign-in ----------
test('a wrong admin password keeps the typed username and uses the UoVT name', async () => {
    const keep = { u: process.env.ADMIN_USERNAME, p: process.env.ADMIN_PASSWORD };
    process.env.ADMIN_USERNAME = 'boss';
    process.env.ADMIN_PASSWORD = 'the-right-password';
    try {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/admin/login');
        const out = { status: 200, html: '' };
        const res = {
            setHeader() {}, send(body) { out.html = String(body); return this; },
            status(code) { out.status = code; return this; }, redirect() { return this; }
        };
        const security = {
            checkThrottle: async () => ({ blocked: false }),
            recordFailure: async () => ({ deviceBlocked: false }),
            identify: () => ({ deviceHash: 'd' })
        };
        const store = { getSession: async () => null, staffCredentials: createStaffCredentials({ store: { getStaffCredential: async () => null, insertStaffCredentialIfMissing: async () => true } }) };
        await handler({
            method: 'POST', params: { action: 'login' }, headers: {}, secure: true,
            body: { username: 'bo"ss<x>', password: 'wrong' }, app: { locals: { portalStore: store, security } }
        }, res);
        assert.equal(out.status, 401);
        assert.match(out.html, /value="bo&quot;ss&lt;x&gt;"/);
        assert.doesNotMatch(out.html, /wrong/);
        assert.match(out.html, /<title>Login · Admin · UoVT<\/title>/);
        assert.match(out.html, /UoVT Student Learning Space/);
    } finally {
        if (keep.u === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = keep.u;
        if (keep.p === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = keep.p;
    }
});
