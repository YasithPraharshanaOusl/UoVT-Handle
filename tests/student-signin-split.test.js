import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import esbuild from 'esbuild';
import {
    SESSION_TTL_SECONDS, startSession, makeSessionCookie, getSessionToken, getSessionUsername, effectiveSettings, verifyPassword
} from '../lib/student-signin.js';

const scrypt = promisify(scryptCallback);
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const lineCount = text => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

test('the lifetime is 24 hours and the cookie has the same flags as before', () => {
    assert.equal(SESSION_TTL_SECONDS, 86400);
    assert.equal(makeSessionCookie('abc', { headers: {} }), 'sessionToken=abc; HttpOnly; Path=/; SameSite=Lax; Max-Age=86400');
    assert.equal(makeSessionCookie('abc', { headers: {} }, false, 2592000), 'sessionToken=abc; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
    assert.match(makeSessionCookie('abc', { secure: true, headers: {} }), /; Secure$/);
    assert.match(makeSessionCookie('abc', { headers: { 'x-forwarded-proto': 'https' } }), /; Secure$/);
    assert.match(makeSessionCookie('', { headers: {} }, true), /^sessionToken=; HttpOnly; Path=\/; SameSite=Lax; Max-Age=0$/);
});

test('the token is read from the cookie header, and only that cookie', () => {
    assert.equal(getSessionToken({ headers: { cookie: 'a=1; sessionToken=xyz; b=2' } }), 'xyz');
    assert.equal(getSessionToken({ headers: { cookie: 'adminSessionToken=no; devSessionToken=no' } }), '');
    assert.equal(getSessionToken({ headers: {} }), '');
    assert.equal(getSessionToken({}), '');
});

function fakeStore({ user = null, session = 'kasun', settings = {} } = {}) {
    const calls = [];
    return {
        calls,
        async getSession(token, type) { calls.push(['getSession', token, type]); return token === 'good' ? session : null; },
        async getSystemSettings() { calls.push(['getSystemSettings']); return { emailVerificationRequired: false, ...settings }; },
        async findUser(name) { calls.push(['findUser', name]); return user; },
        async createSession(token, username, type, ttl, meta) { calls.push(['createSession', token, username, type, ttl, meta]); }
    };
}
const request = cookie => ({ headers: { cookie, 'user-agent': 'UA' }, app: { locals: { mailService: { isConfigured: () => true } } } });

test('no cookie, an unknown token or an unverified e-mail means "not signed in"', async () => {
    assert.equal(await getSessionUsername({ headers: {} }, fakeStore()), null);
    assert.equal(await getSessionUsername(request('sessionToken=bad'), fakeStore()), null);
    assert.equal(await getSessionUsername(request('sessionToken=good'), fakeStore()), 'kasun');
    const strict = { settings: { emailVerificationRequired: true } };
    assert.equal(await getSessionUsername(request('sessionToken=good'), fakeStore({ ...strict, user: { emailVerified: false } })), null);
    assert.equal(await getSessionUsername(request('sessionToken=good'), fakeStore({ ...strict, user: null })), null);
    assert.equal(await getSessionUsername(request('sessionToken=good'), fakeStore({ ...strict, user: { emailVerified: true } })), 'kasun');
    assert.equal(await getSessionUsername(request('sessionToken=good'), fakeStore({ ...strict, user: { legacy: true } })), 'kasun');
});

test('without a working mail service, e-mail verification is switched off and admin approval is asked for', async () => {
    const settings = { emailVerificationRequired: true, requireAdminApproval: false };
    const noMail = await effectiveSettings({ app: { locals: {} } }, fakeStore({ settings }));
    assert.equal(noMail.emailVerificationRequired, false);
    assert.equal(noMail.requireAdminApproval, true);
    assert.equal(noMail.mailFallback, true);
    const notConfigured = await effectiveSettings({ app: { locals: { mailService: { isConfigured: () => false } } } }, fakeStore({ settings }));
    assert.equal(notConfigured.mailFallback, true);
    const withMail = await effectiveSettings(request(''), fakeStore({ settings }));
    assert.equal(withMail.emailVerificationRequired, true);
    assert.equal(withMail.requireAdminApproval, false);
    assert.equal(withMail.mailFallback, undefined);
    const notRequired = await effectiveSettings({}, fakeStore({ settings: { emailVerificationRequired: false } }));
    assert.equal(notRequired.mailFallback, undefined);
});

test('starting a session stores a hashed-by-the-store 43-character token and sets the cookie for 24 hours or 30 days', async () => {
    for (const [trusted, ttl] of [[false, 86400], [true, 30 * 86400]]) {
        const store = fakeStore();
        const headers = {};
        const res = { setHeader: (name, value) => { headers[name] = value; } };
        const req = { headers: { 'user-agent': 'Chrome' }, app: { locals: { security: { identify: () => ({ ipHash: 'h1' }) } } } };
        await startSession('kasun', req, res, store, trusted);
        const [, token, username, type, savedTtl, meta] = store.calls.find(call => call[0] === 'createSession');
        assert.match(token, /^[A-Za-z0-9_-]{43}$/);
        assert.deepEqual([username, type, savedTtl, meta], ['kasun', 'student', ttl, { userAgent: 'Chrome', ipHash: 'h1' }]);
        assert.equal(headers['Set-Cookie'], `sessionToken=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${ttl}`);
    }
});

test('the password check accepts the right password and refuses a wrong one or a broken hash', async () => {
    const salt = randomBytes(16).toString('hex');
    const passwordHash = (await scrypt('correct horse', salt, 64)).toString('hex');
    assert.equal(await verifyPassword('correct horse', { salt, passwordHash }), true);
    assert.equal(await verifyPassword('wrong', { salt, passwordHash }), false);
    assert.equal(await verifyPassword('correct horse', { salt, passwordHash: 'abcd' }), false);
});

test('the account page imports them, still bundles and loads, and defines none of them itself', async () => {
    const page = read('pages/account.jsx');
    assert.match(page, /import \{ startSession, makeSessionCookie, getSessionToken, getSessionUsername, effectiveSettings, verifyPassword, accountAreaClosed \} from '\.\.\/lib\/student-signin\.js';/);
    for (const name of ['startSession', 'makeSessionCookie', 'getSessionToken', 'getSessionUsername', 'effectiveSettings', 'verifyPassword']) {
        assert.doesNotMatch(page, new RegExp('function ' + name + '\\b'), name);
    }
    assert.ok(!page.includes('SESSION_TTL_SECONDS') && !page.includes('timingSafeEqual'));
    const result = await esbuild.build({
        entryPoints: [new URL('../pages/account.jsx', import.meta.url).pathname],
        bundle: true, packages: 'external', platform: 'node', write: false, format: 'esm', target: 'node20', logLevel: 'silent', loader: { '.jsx': 'jsx' }
    });
    const code = result.outputFiles[0].text;
    assert.match(code, /function getSessionUsername\(/);
    assert.doesNotMatch(code, /from\s*["'][^"']*student-signin/, 'bundled in, not left as an import');
    const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    assert.equal(typeof module.default, 'function');
});

test('the page is smaller and stays under its lowered limit', () => {
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    assert.ok(lineCount(read('pages/account.jsx')) <= baseline['pages/account.jsx']);
    assert.ok(baseline['pages/account.jsx'] < 1921);
    assert.ok(lineCount(read('lib/student-signin.js')) < 200);
});
