// Tests for: ROLE-01 / TST-11 for the admin side — every admin page, route and API asks the permission table (adminMay),
// none asks "is this the admin?" on its own.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminMay, isAdminAuthenticated } from '../lib/admin-auth.js';
import { CAPABILITIES, can } from '../lib/permissions.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// file -> the capabilities it must ask for (each appears at least once)
const GUARDS = {
    'pages/team/admin/dashboard.jsx': ['admin.dashboard.use'],
    'pages/team/admin/users.jsx': ['admin.students.manage'],
    'pages/team/admin/representatives.jsx': ['admin.representatives.manage'],
    'pages/team/admin/support-staff.jsx': ['support.staff.manage'],
    'pages/team/admin/storage.jsx': ['admin.storage.view'],
    'pages/team/admin/sessions.jsx': ['admin.sessions.manage'],
    'pages/team/admin/submit.jsx': ['admin.resources.add'],
    'pages/team/admin/settings.jsx': ['admin.settings.manage', 'admin.handbooks.manage'],
    'pages/team/admin/site.jsx': ['admin.site.edit'],
    'pages/team/admin/translations.jsx': ['admin.translator.manage'],
    'pages/team/admin/system.jsx': ['admin.system.control'],
    'pages/team/admin/handoffs.jsx': ['support.handoffs.review'],
    'pages/team/collaboration.jsx': ['team.chat.use'],
    'api/admin.js': ['admin.dashboard.use'],
    'api/representative.js': ['admin.representatives.manage'],
    'server.js': ['admin.dashboard.use', 'admin.resources.add']
};

test('admin pages, APIs and server routes ask adminMay with a capability that is in the table', () => {
    for (const [file, capabilities] of Object.entries(GUARDS)) {
        const source = read(file);
        assert.ok(!/isAdminAuthenticated/.test(source), `${file} still checks the admin session directly`);
        const asked = [...source.matchAll(/adminMay\([^)]*?,\s*'([a-z.]+)'\)/g)].map((m) => m[1]);
        assert.ok(asked.length > 0, `${file} never asks adminMay`);
        for (const capability of asked) assert.ok(CAPABILITIES.includes(capability), `${file}: ${capability} is not in the table`);
        for (const capability of capabilities) assert.ok(asked.includes(capability), `${file} should ask ${capability}`);
    }
});

test('the only direct session checks left are the helper itself, the sign-in page and the account page (the support lookup asks adminReady)', () => {
    const files = ['lib', 'api', 'pages', 'component'].flatMap(function walk(dir) {
        return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
    }).concat('server.js').filter((f) => /\.(js|jsx)$/.test(f));
    const direct = files.filter((f) => /isAdminAuthenticated\(/.test(read(f))).map((f) => f.split(path.sep).join('/')).sort();
    assert.deepEqual(direct, ['lib/admin-auth.js', 'pages/team/admin/account.jsx', 'pages/team/admin/login.jsx']);
    assert.match(read('lib/team.js'), /adminReady\(req, store\)/);   // the support lookup never lets an admin who still has the default details in
});

test('every admin capability is for the admin role only', () => {
    for (const capability of CAPABILITIES.filter((c) => c.startsWith('admin.'))) {
        for (const role of ['student', 'representative', 'support', 'developer']) assert.equal(can(role, capability), false, `${role} ${capability}`);
        assert.equal(can('admin', capability), true, capability);
    }
});

// A store that knows one session token.
const store = { getSession: async (token, kind) => (token === 'good' && kind === 'admin' ? 'boss' : null) };
const request = (cookie) => ({ headers: cookie ? { cookie } : {} });

test('adminMay: needs the session cookie of the admin AND a capability the admin holds', async () => {
    const before = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'boss';
    try {
        assert.equal(await adminMay(request('adminSessionToken=good'), store, 'admin.storage.view'), true);
        assert.equal(await isAdminAuthenticated(request('adminSessionToken=good'), store), true);
        assert.equal(await adminMay(request(), store, 'admin.storage.view'), false, 'no cookie');
        assert.equal(await adminMay(request('adminSessionToken=bad'), store, 'admin.storage.view'), false, 'unknown token');
        assert.equal(await adminMay(request('staffSessionToken=good'), store, 'admin.storage.view'), false, 'a staff cookie is not an admin cookie');
        for (const capability of ['support.nothing', 'constructor', '', undefined, 'developer.console.use']) {
            assert.equal(await adminMay(request('adminSessionToken=good'), store, capability), false, String(capability));
        }
        process.env.ADMIN_USERNAME = 'someone-else';
        assert.equal(await adminMay(request('adminSessionToken=good'), store, 'admin.storage.view'), false, 'session of another name');
    } finally {
        if (before === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = before;
    }
});
