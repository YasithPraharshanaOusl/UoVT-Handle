import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadPage() {
    const file = 'pages/team/support/staff.jsx';
    const source = fs.readFileSync(path.join(root, file), 'utf8')
        .replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) =>
            `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `support-staff-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; }
    finally { fs.rmSync(tmp, { force: true }); }
}

function response() {
    return {
        statusCode: 200, body: '', redirectUrl: '',
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, url) { this.statusCode = code; this.redirectUrl = decodeURIComponent(url); return this; }
    };
}

function team({ support, events = [], staff = { id: 1, name: 'Admin', username: 'admin', role: 'admin' }, rest = [] }) {
    return {
        staff, support, rest,
        store: { async recordSecurityEvent(event) { events.push(event); return true; } },
        allow() { return true; }
    };
}

test('support staff page offers a reset password and explicit permanent erase flow', async () => {
    const handler = await loadPage();
    const res = response();
    const support = {
        async getSettings() { return { staffLimit: 5 }; },
        async countStaff() { return { active: 1, pending: 0 }; },
        async listStaff() { return [
            { id: 5, username: 'maya', display_name: 'Maya', role: 'support', active: true, approval: 'approved', last_login_at: null }
        ]; }
    };
    await handler({ method: 'GET', query: {}, team: team({ support }) }, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /Account security/);
    assert.match(res.body, /Password reset and permanent deletion/);
    assert.match(res.body, /\/team\/support\/staff\/5\/password/);
    assert.match(res.body, /\/team\/support\/staff\/5\/erase/);
    assert.match(res.body, /pattern="ERASE"/);
    assert.match(res.body, /data-password-toggle="staffPassword-5"/);
});

test('support staff password reset validates length, records audit and forces a change next sign-in', async () => {
    const handler = await loadPage();
    const calls = [], events = [];
    const support = {
        async setStaffPassword(...args) { calls.push(args); return true; }
    };
    let res = response();
    await handler({ method: 'POST', query: {}, body: { password: 'short' }, team: team({ support, events, rest: ['5', 'password'] }) }, res);
    assert.match(res.redirectUrl, /Temporary password must be 10 to 200 characters/);
    assert.deepEqual(calls, []);

    res = response();
    await handler({ method: 'POST', query: {}, body: { password: 'temporary-password-123' }, team: team({ support, events, rest: ['5', 'password'] }) }, res);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [5, 'temporary-password-123', true]);
    assert.match(res.redirectUrl, /Temporary password updated/);
    assert.equal(events.at(-1).eventType, 'staff_password_reset');
});

test('permanent staff erase requires the exact ERASE confirmation and records a warning audit event', async () => {
    const handler = await loadPage();
    const calls = [], events = [];
    const support = {
        async eraseStaff(...args) { calls.push(args); return { ok: true, username: 'maya' }; }
    };
    let res = response();
    await handler({ method: 'POST', query: {}, body: { confirmErase: 'delete' }, team: team({ support, events, rest: ['5', 'erase'] }) }, res);
    assert.match(res.redirectUrl, /Type ERASE to permanently delete/);
    assert.deepEqual(calls, []);

    res = response();
    await handler({ method: 'POST', query: {}, body: { confirmErase: 'ERASE' }, team: team({ support, events, rest: ['5', 'erase'] }) }, res);
    assert.deepEqual(calls, [[5, 'admin']]);
    assert.match(res.redirectUrl, /maya permanently erased/);
    assert.equal(events.at(-1).eventType, 'staff_erased');
    assert.equal(events.at(-1).severity, 'warning');
});
