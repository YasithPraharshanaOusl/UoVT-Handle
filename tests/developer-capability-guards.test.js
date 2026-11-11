// Tests for: ROLE-01 / TST-11 for the developer side — every developer page, route and API asks the permission table
// through developerAuth.require(req, res, { capability }).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeveloperAuth } from '../lib/developer-auth.js';
import { CAPABILITIES, can } from '../lib/permissions.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// file -> capabilities it must ask for
const GUARDS = {
    'pages/team/develop/accounts.jsx': ['developer.accounts.view'],
    'pages/team/develop/console.jsx': ['developer.sql.run'],
    'pages/team/develop/dashboard.jsx': ['developer.console.use'],
    'pages/team/develop/database.jsx': ['developer.database.view'],
    'pages/team/develop/hall.jsx': ['developer.console.use'],
    'pages/team/develop/security.jsx': ['developer.security.manage'],
    'pages/team/develop/system.jsx': ['developer.console.use'],
    'pages/team/collaboration.jsx': ['team.chat.use'],
    'api/developer.js': ['developer.console.use', 'developer.data.export', 'developer.database.view', 'developer.sql.run'],
    'server.js': ['developer.console.use', 'developer.settings.manage']
};

test('every developer page, route and API names a capability that is in the table', () => {
    for (const [file, capabilities] of Object.entries(GUARDS)) {
        const source = read(file).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
        const calls = source.match(/developerAuth\.require\([^)]*\)/g) || [];
        assert.ok(calls.length > 0, `${file} has no guard`);
        const asked = [];
        for (const call of calls) {
            const match = /capability: '([a-z.]+)'/.exec(call);
            assert.ok(match, `${file}: ${call} names no capability`);
            assert.ok(CAPABILITIES.includes(match[1]), `${file}: ${match[1]} is not in the table`);
            asked.push(match[1]);
        }
        for (const capability of capabilities) assert.ok(asked.includes(capability), `${file} should ask ${capability}`);
    }
});

test('the three downloads and the SQL query have their own capabilities; exports are not covered by the console one', () => {
    const api = read('api/developer.js');
    for (const [route, capability] of [['/api/export', 'developer.data.export'], ['/api/audit/export', 'developer.data.export'], ['/api/backup', 'developer.data.export'], ['/api/query', 'developer.sql.run'], ['/api/schema', 'developer.database.view']]) {
        const at = api.indexOf(`'/team/develop${route}'`);
        assert.ok(at > 0, route);
        assert.match(api.slice(at, at + 900), new RegExp(`capability: '${capability.replace('.', '\\.')}'`), route);
    }
});

test('every developer capability is for the developer role only', () => {
    for (const capability of CAPABILITIES.filter((c) => c.startsWith('developer.'))) {
        for (const role of ['student', 'representative', 'support', 'admin']) assert.equal(can(role, capability), false, `${role} ${capability}`);
        assert.equal(can('developer', capability), true, capability);
    }
});

// ---- the real require() with a fake store ----
const TOKEN = 'a'.repeat(48);
function makeAuth() {
    const store = { getSession: async (token, kind) => (token === TOKEN && kind === 'developer' ? 'dev-person' : null) };
    const security = {
        parseCookies: (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').filter(Boolean).map((p) => p.trim().split('='))),
        isSecureRequest: () => false
    };
    return createDeveloperAuth({ store, security, mailService: null });
}
function fakeRes() {
    const res = { headers: {}, status(code) { res.code = code; return res; }, setHeader(k, v) { res.headers[k] = v; }, json(body) { res.body = body; return res; }, send(body) { res.body = body; return res; }, redirect(code, to) { res.code = code; res.to = to; return res; } };
    return res;
}

test('require(): the developer passes for a table capability; an unknown or foreign capability is refused with 403, and nothing sensitive is returned', async () => {
    const saved = { ...process.env };
    Object.assign(process.env, { DEV_USERNAME: 'dev-person', DEV_PASSWORD: 'a-long-password-1', DEV_VERIFY_TOKEN: 'a-long-verify-token', ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: 'another-long-password' });
    delete process.env.DEV_EMAIL;
    try {
        const auth = makeAuth();
        const req = { headers: { cookie: `devSessionToken=${TOKEN}` }, method: 'GET' };
        for (const capability of ['developer.console.use', 'developer.sql.run', 'developer.data.export']) {
            const res = fakeRes();
            assert.equal(await auth.require(req, res, { api: true, capability }), 'dev-person', capability);
            assert.equal(res.code, undefined);
        }
        assert.equal(await auth.require(req, fakeRes()), 'dev-person', 'default capability is the console one');
        for (const capability of ['admin.dashboard.use', 'support.export', 'nope', 'constructor', '', null]) {
            const api = fakeRes();
            assert.equal(await auth.require(req, api, { api: true, capability }), null, String(capability));
            assert.equal(api.code, 403);
            assert.match(api.body.error, /may not do that/);
            const page = fakeRes();
            assert.equal(await auth.require(req, page, { capability }), null);
            assert.equal(page.code, 403);
            assert.equal(page.body, 'Not allowed.');
        }
        // not signed in: still 401 for an API and a redirect for a page, whatever the capability
        const anon = { headers: {}, method: 'GET' };
        const a = fakeRes(); assert.equal(await auth.require(anon, a, { api: true, capability: 'developer.sql.run' }), null); assert.equal(a.code, 401);
        const b = fakeRes(); assert.equal(await auth.require(anon, b, { capability: 'developer.sql.run' }), null); assert.equal(b.code, 302); assert.equal(b.to, '/team/develop/login');
    } finally {
        for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
        Object.assign(process.env, saved);
    }
});
