// Tests for: admin and developer sign-in details kept (hashed) in the database, the .env values as the default only,
// the forced first change, and the rules for the new details. No database needed: the store is an in-memory fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStaffCredentials, checkNewCredentials, hashSecret, verifySecret } from '../lib/staff-credentials.js';
import { isAdminAuthenticated, adminMay, adminMustChange } from '../lib/admin-auth.js';

const ENV = { ADMIN_USERNAME: 'first-admin', ADMIN_PASSWORD: 'admin-default-pw-1', DEV_USERNAME: 'first-dev', DEV_PASSWORD: 'dev-default-pw-22', DEV_VERIFY_TOKEN: 'verify-token-123456' };
function withEnv(fn) {
    return async () => {
        const keep = { ...process.env };
        Object.assign(process.env, ENV);
        try { await fn(); } finally { for (const key of Object.keys(ENV)) { if (key in keep) process.env[key] = keep[key]; else delete process.env[key]; } }
    };
}
function fakeStore() {
    const rows = new Map();
    return {
        rows,
        getStaffCredential: async role => rows.get(role) || null,
        insertStaffCredentialIfMissing: async (role, { username, salt, hash }) => { if (rows.has(role)) return false; rows.set(role, { role, username, salt, hash, must_change: true }); return true; },
        saveStaffCredential: async (role, { username, salt, hash }) => { rows.set(role, { role, username, salt, hash, must_change: false }); },
        deleteStaffCredential: async role => rows.delete(role)
    };
}
const GOOD = { username: 'my.new.admin', password: 'Better-Pass-2026x' };

test('a secret is stored as a salted hash and checked in constant time', async () => {
    const a = await hashSecret('correct horse 12'), b = await hashSecret('correct horse 12');
    assert.notEqual(a.hash, b.hash);
    assert.ok(await verifySecret('correct horse 12', a.salt, a.hash));
    assert.ok(!await verifySecret('correct horse 13', a.salt, a.hash));
    assert.doesNotMatch(a.hash, /correct/);
});

test('with no database row the .env default signs in once, and the row it creates must be changed', withEnv(async () => {
    const store = fakeStore(), staff = createStaffCredentials({ store });
    assert.deepEqual(await staff.authenticate('admin', 'first-admin', 'wrong'), { ok: false });
    assert.equal(store.rows.size, 0, 'a failed attempt creates nothing');
    const signIn = await staff.authenticate('admin', 'first-admin', ENV.ADMIN_PASSWORD);
    assert.deepEqual(signIn, { ok: true, username: 'first-admin', mustChange: true });
    assert.equal(store.rows.get('admin').must_change, true);
    assert.doesNotMatch(JSON.stringify([...store.rows.values()]), /admin-default-pw-1/, 'the plain password is never stored');
    assert.equal(await staff.mustChange('admin'), true);
}));

test('a role that is not configured in .env and has no row cannot sign in', withEnv(async () => {
    delete process.env.DEV_PASSWORD;
    const staff = createStaffCredentials({ store: fakeStore() });
    assert.equal((await staff.authenticate('developer', 'first-dev', '')).notConfigured, true);
}));

test('after the change the database decides: new details work, the .env default no longer opens the door', withEnv(async () => {
    const store = fakeStore(), staff = createStaffCredentials({ store });
    await staff.authenticate('admin', 'first-admin', ENV.ADMIN_PASSWORD);
    assert.deepEqual(await staff.change('admin', { currentPassword: 'nope', ...GOOD }), { ok: false, wrongPassword: true });
    assert.deepEqual(await staff.change('admin', { currentPassword: ENV.ADMIN_PASSWORD, ...GOOD }), { ok: true });
    assert.equal(await staff.currentUsername('admin'), 'my.new.admin');
    assert.equal(await staff.mustChange('admin'), false);
    assert.equal((await staff.authenticate('admin', 'first-admin', ENV.ADMIN_PASSWORD)).ok, false, 'the .env default is dead once a row exists');
    assert.equal((await staff.authenticate('admin', 'my.new.admin', 'wrong-password-xx')).ok, false);
    assert.deepEqual(await staff.authenticate('admin', GOOD.username, GOOD.password), { ok: true, username: 'my.new.admin', mustChange: false });
}));

test('a reset (row deleted) goes back to the .env default, which must be changed again', withEnv(async () => {
    const store = fakeStore(), staff = createStaffCredentials({ store });
    await staff.authenticate('developer', 'first-dev', ENV.DEV_PASSWORD);
    await staff.change('developer', { currentPassword: ENV.DEV_PASSWORD, username: 'real.engineer', password: 'Engineer-Pass-77x' });
    assert.equal(await staff.reset('developer'), true);
    assert.equal(await staff.currentUsername('developer'), 'first-dev');
    assert.equal((await staff.authenticate('developer', 'first-dev', ENV.DEV_PASSWORD)).mustChange, true);
}));

test('the rules for new details: shape, not the defaults, not the other account, not the verification token', withEnv(async () => {
    const bad = (extra) => checkNewCredentials({ role: 'admin', ...GOOD, ...extra });
    assert.deepEqual(bad({}), []);
    assert.ok(bad({ username: 'ab' }).length, 'username too short');
    assert.ok(bad({ username: 'has space' }).length);
    assert.ok(bad({ password: 'short1' }).length);
    assert.ok(bad({ password: 'onlylettersonlyletters' }).length, 'needs a digit');
    assert.ok(bad({ username: 'first-admin' }).length, 'the .env username cannot be kept');
    assert.ok(bad({ password: ENV.ADMIN_PASSWORD }).length, 'the .env password cannot be kept');
    assert.ok(bad({ username: 'FIRST-DEV' }).length, 'the other role\'s username, any case');
    assert.ok(bad({ otherUsername: 'My.New.Admin' }).length, 'the other role\'s current username');
    assert.ok(bad({ password: ENV.DEV_PASSWORD }).length, 'the other role\'s default password');
    assert.ok(bad({ password: ENV.DEV_VERIFY_TOKEN }).length, 'the verification token');
}));

test('the admin helper follows the database username and shuts every admin door while the default details are in use', withEnv(async () => {
    const store = fakeStore(), staff = createStaffCredentials({ store });
    const sessions = new Map();
    const portal = { staffCredentials: staff, getSession: async token => sessions.get(token) || null };
    const req = { headers: { cookie: 'adminSessionToken=tok' } };
    sessions.set('tok', 'first-admin');
    assert.equal(await isAdminAuthenticated(req, portal), true, 'before any row: the .env username');
    await staff.authenticate('admin', 'first-admin', ENV.ADMIN_PASSWORD);
    assert.equal(await adminMustChange(portal), true);
    assert.equal(await isAdminAuthenticated(req, portal), true, 'signed in, so the account page opens');
    assert.equal(await adminMay(req, portal, 'admin.dashboard.use'), false, 'but nothing else does');
    await staff.change('admin', { currentPassword: ENV.ADMIN_PASSWORD, ...GOOD });
    assert.equal(await isAdminAuthenticated(req, portal), false, 'the old session name no longer matches');
    sessions.set('tok', 'my.new.admin');
    assert.equal(await adminMay(req, portal, 'admin.dashboard.use'), true);
}));

test('wiring: both roles have an account page, a capability, a route and a table; the sources keep the rules', () => {
    const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(read('server.js'), /account: 'team\/admin\/account'/);
    assert.match(read('server.js'), /account: 'team\/develop\/account'/);
    assert.match(read('lib/platform-schema.js'), /portal_staff_credentials/);
    assert.match(read('supabase/schema.sql'), /portal_staff_credentials/);
    assert.match(read('lib/developer-auth.js'), /allowMustChange/);
    assert.match(read('pages/team/develop/account.jsx'), /DEV_VERIFY_TOKEN/);   // the developer proves the token again to change
    assert.match(read('pages/team/admin/account.jsx'), /deleteSessionsFor/);    // every session ends after a change
    assert.match(read('pages/team/develop/account.jsx'), /deleteSessionsFor/);
});

test('the developer door: while the default details are in use only the account page opens', withEnv(async () => {
    const { createDeveloperAuth } = await import('../lib/developer-auth.js');
    const store = fakeStore(), staff = createStaffCredentials({ store });
    await staff.authenticate('developer', 'first-dev', ENV.DEV_PASSWORD);
    const portal = { staffCredentials: staff, getSession: async () => 'first-dev' };
    const security = { parseCookies: () => ({ devSessionToken: 'a'.repeat(43) }) };
    const auth = createDeveloperAuth({ store: portal, security, mailService: null });
    const reply = () => { const out = {}; return { out, res: { setHeader() {}, redirect(c, u) { out.redirect = u; return this; }, status(c) { out.status = c; return this; }, json(b) { out.json = b; return this; }, send(b) { out.body = b; return this; } } }; };
    let { out, res } = reply();
    assert.equal(await auth.require({ method: 'GET', headers: {} }, res), null);
    assert.equal(out.redirect, '/team/develop/account');
    ({ out, res } = reply());
    assert.equal(await auth.require({ method: 'GET', headers: {} }, res, { api: true }), null);
    assert.equal(out.status, 403);
    ({ out, res } = reply());
    assert.equal(await auth.require({ method: 'GET', headers: {} }, res, { capability: 'developer.account.manage', allowMustChange: true }), 'first-dev');
    await staff.change('developer', { currentPassword: ENV.DEV_PASSWORD, username: 'real.engineer', password: 'Engineer-Pass-77x' });
    ({ out, res } = reply());
    assert.equal(await auth.require({ method: 'GET', headers: {} }, res), null, 'the old session name stops matching after the rename');
}));

test('easy-to-guess passwords are refused, and "using defaults" is true until the details are chosen', withEnv(async () => {
    for (const password of ['Password12345', 'aaaaaaaaaaaa1', '1234567890123', 'xx-my.new.admin-99']) {
        assert.ok(checkNewCredentials({ role: 'admin', username: 'my.new.admin', password }).length, password);
    }
    const staff = createStaffCredentials({ store: fakeStore() });
    assert.equal(await staff.usingDefaults('admin'), true, 'no row yet: still the .env default');
    await staff.authenticate('admin', 'first-admin', ENV.ADMIN_PASSWORD);
    assert.equal(await staff.usingDefaults('admin'), true, 'row exists but must be changed');
    await staff.change('admin', { currentPassword: ENV.ADMIN_PASSWORD, ...GOOD });
    assert.equal(await staff.usingDefaults('admin'), false);
}));

test('reset, alerts and audit labels are wired: script, developer-only action, no .env admin name left in pages', () => {
    const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.equal(JSON.parse(read('package.json')).scripts['reset:staff'], 'node scripts/reset-staff-credentials.js');
    assert.match(read('scripts/reset-staff-credentials.js'), /staffCredentials\.reset\(role\)/);
    assert.match(read('pages/team/develop/account.jsx'), /reset-admin/);
    assert.doesNotMatch(read('pages/team/admin/account.jsx'), /reset-admin|staffCredentials\.reset/, 'the admin can never reset the developer or itself');
    for (const f of ['pages/team/admin/account.jsx', 'pages/team/develop/account.jsx']) assert.match(read(f), /raiseAlert\('developer'/);
    assert.match(read('pages/team/develop/system.jsx'), /usingDefaults\('admin'\)/);
    for (const f of ['server.js', 'api/representative.js', 'pages/team/admin/site.jsx', 'pages/team/admin/users.jsx', 'pages/team/admin/sessions.jsx', 'pages/team/collaboration.jsx']) {
        assert.doesNotMatch(read(f), /process\.env\.ADMIN_USERNAME/, f);
    }
});
