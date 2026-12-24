// Tests for: ROLE-01 (one permission table). Every role x capability is asserted, so a change to the table must change this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROLES, CAPABILITIES, can, isAllowed, rolesFor } from '../lib/permissions.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
import { rmSync, writeFileSync } from 'node:fs';
async function loadPage(file) {
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `perm-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; } finally { rmSync(tmp, { force: true }); }
}

const EXPECTED = {
    'support.inbox.view': ['support', 'admin'],
    'support.chat.reply': ['support', 'admin'],
    'support.chat.escalate': ['support'],
    'support.handoffs.review': ['admin'],
    'support.handoffs.close': ['support', 'admin'],
    'support.bot.manage': ['support', 'admin'],
    'support.bot.configure': ['admin'],
    'support.staff.manage': ['admin'],
    'management.dashboard.view': ['manager', 'admin'],
    'management.staff.manage': ['manager', 'admin'],
    'management.moderators.manage': ['manager', 'admin'],
    'management.representatives.manage': ['manager', 'admin'],
    'management.permissions.view': ['manager', 'admin'],
    'management.activity.view': ['manager', 'admin'],
    'management.account.view': ['manager', 'admin'],
    'management.account.manage': ['manager', 'admin'],
    'management.lecturers.review': ['manager', 'admin'],
    'management.moderators.manage': ['manager', 'admin'],
    'support.export': ['admin'],
    'support.group.use': ['support', 'manager', 'admin'],
    'team.chat.use': ['admin', 'developer'],
    'team.chat.clear': ['admin'],
    'admin.dashboard.use': ['admin'],
    'admin.management.accounts.manage': ['admin'],
    'admin.students.manage': ['admin'],
    'admin.representatives.manage': ['admin'],
    'admin.storage.view': ['admin'],
    'admin.sessions.manage': ['admin'],
    'admin.account.manage': ['admin'],
    'admin.resources.add': ['admin'],
    'admin.settings.manage': ['admin'],
    'admin.handbooks.manage': ['admin'],
    'admin.supportchat.control': ['admin'],
    'admin.system.control': ['admin'],
    'admin.site.edit': ['admin'],
    'admin.translator.manage': ['admin'],
    'admin.translators.manage': ['admin'],
    'admin.translations.assign': ['admin'],
    'admin.translations.review': ['admin'],
    'translator.workspace.view': ['translator'],
    'translator.tasks.view': ['translator'],
    'translator.drafts.edit': ['translator'],
    'translator.tasks.submit': ['translator'],
    'translator.account.manage': ['translator'],
    'admin.lecturers.manage': ['admin'],
    'developer.console.use': ['developer'],
    'developer.account.manage': ['developer'],
    'developer.accounts.view': ['developer'],
    'developer.database.view': ['developer'],
    'developer.security.manage': ['developer'],
    'developer.sql.run': ['developer'],
    'developer.data.export': ['developer'],
    'developer.settings.manage': ['developer'],
    'representative.share': ['representative'],
    'student.library.view': ['student']
};

test('the seven roles', () => {
    assert.deepEqual([...ROLES], ['student', 'representative', 'support', 'manager', 'admin', 'developer', 'translator']);
    assert.ok(Object.isFrozen(ROLES) && Object.isFrozen(CAPABILITIES));
});

test('every role x every capability gives exactly the answer in the table', () => {
    assert.deepEqual([...CAPABILITIES].sort(), Object.keys(EXPECTED).sort());
    let checked = 0;
    for (const role of ROLES) for (const capability of CAPABILITIES) {
        assert.equal(can(role, capability), EXPECTED[capability].includes(role), `${role} / ${capability}`);
        checked += 1;
    }
    assert.equal(checked, ROLES.length * Object.keys(EXPECTED).length);
});

test('the sides stay apart: support cannot manage staff, export or clear; developer cannot touch the support workspace; no student or representative reaches staff abilities', () => {
    for (const capability of ['support.staff.manage', 'support.export', 'support.bot.configure', 'support.handoffs.review', 'team.chat.clear']) {
        assert.equal(can('support', capability), false, 'support ' + capability);
        assert.equal(can('developer', capability), false, 'developer ' + capability);
    }
    for (const role of ['student', 'representative']) {
        for (const capability of CAPABILITIES.filter(c => !c.startsWith('student.') && !c.startsWith('representative.'))) assert.equal(can(role, capability), false, `${role} ${capability}`);
    }
});

test('manager operations stay separate from Admin, Developer and Support-only capabilities', () => {
    for (const capability of ['management.dashboard.view','management.staff.manage','management.representatives.manage','management.permissions.view','management.activity.view','management.account.view','management.account.manage']) {
        assert.equal(can('manager', capability), true, capability);
        assert.equal(can('admin', capability), true, 'admin ' + capability);
    }
    for (const capability of ['admin.dashboard.use','admin.settings.manage','admin.sessions.manage','developer.console.use','developer.sql.run','support.staff.manage','support.export','support.bot.configure']) {
        assert.equal(can('manager', capability), false, capability);
    }
});

test('unknown role, unknown capability and odd values are refused, including names that exist on every object', () => {
    for (const role of ['', 'root', undefined, null, 'ADMIN', ['admin'], {}]) assert.equal(can(role, 'support.export'), false, String(role));
    for (const capability of ['', 'support', 'nope', undefined, null, 'constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.equal(can('admin', capability), false, String(capability));
    assert.deepEqual(rolesFor('nope'), []);
    assert.deepEqual(rolesFor('__proto__'), []);
});

test('rolesFor gives a copy: changing it does not change the table', () => {
    const roles = rolesFor('support.export');
    roles.push('support');
    assert.equal(can('support', 'support.export'), false);
    assert.deepEqual(rolesFor('team.chat.use'), ['admin', 'developer']);
});

test('the pages guard with capability names, and no page still guards with a bare admin list', () => {
    const team = read('lib/team.js');
    assert.match(team, /import \{ isAllowed \} from '\.\/permissions\.js';/);
    assert.match(team, /staff && isAllowed\(staff\.role, rolesOrCapability\)/);
    const guards = { 'bot.jsx': 'support.bot.configure', 'export.jsx': 'support.export', 'handoffs.jsx': 'support.handoffs.review', 'staff.jsx': 'support.staff.manage' };
    for (const [file, capability] of Object.entries(guards)) {
        const source = read('pages/team/support/' + file);
        assert.ok(source.includes(`allow(res, '${capability}')`), `${file} uses ${capability}`);
        assert.ok(!source.includes("allow(res, ['admin'])"), `${file} has no bare role list`);
        assert.ok(CAPABILITIES.includes(capability));
    }
    assert.match(read('pages/team/collaboration.jsx'), /adminMay\(req, store, 'team\.chat\.use'\)/);
});

test('isAllowed: a capability name asks the table, an array of role names is checked directly, nothing else passes', () => {
    assert.equal(isAllowed('admin', 'support.export'), true);
    assert.equal(isAllowed('support', 'support.export'), false);
    assert.equal(isAllowed('admin', ['admin']), true);
    assert.equal(isAllowed('support', ['admin']), false);
    assert.equal(isAllowed('admin', undefined), false);
    assert.equal(isAllowed(undefined, ['admin']), false);
    assert.equal(isAllowed('admin', []), false);
});

test('the export page: a support agent is refused before anything is read or written; an admin gets past the guard', async () => {
    const page = await loadPage('pages/team/support/export.jsx');
    const run = async role => {
        const calls = [];
        const res = { status(code) { calls.push(['status', code]); return res; }, send() { calls.push(['send']); }, redirect: (code, url) => calls.push(['redirect', code, url]), setHeader() {}, json() {} };
        const allow = (response, rule) => { if (isAllowed(role, rule)) return true; response.status(403).send('no'); return false; };
        const req = { method: 'GET', team: { staff: { name: 'x', role }, support: { exportAll: async () => { calls.push(['export']); return { counts: { conversations: 0 } }; } }, store: {}, allow } };
        await page(req, res);
        return calls;
    };
    assert.deepEqual(await run('support'), [['status', 403], ['send']]);
    assert.deepEqual(await run('developer'), [['status', 403], ['send']]);
    assert.deepEqual(await run('admin'), [['redirect', 303, '/team/support/dashboard']], 'admin passes the guard (a GET is sent back to the dashboard)');
});
