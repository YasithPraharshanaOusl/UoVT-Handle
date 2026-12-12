// Tests for CTL-03: admin timed system pause (pure helper + maintenance gate + admin page + permissions).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMaintenanceGate } from '../lib/maintenance-gate.js';
import { pauseEndsAt, systemPauseState, DEFAULT_SYSTEM_PAUSE_MESSAGE } from '../lib/support-chat-pause.js';
import { can, rolesFor } from '../lib/permissions.js';
import { ADMIN_LINKS } from '../lib/admin-ui.js';

const NOW = Date.parse('2026-11-11T10:00:00.000Z');
const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const render = (status, id, options = {}) => `<html>${status} ${options.kind || ''} ${options.message || ''} ${id}</html>`;

function runGate(gate, path) {
    const out = { headers: {}, status: 200, body: null, passed: false };
    const res = {
        setHeader(name, value) { out.headers[name] = value; },
        status(code) { out.status = code; return this; },
        json(body) { out.body = body; out.json = true; return this; },
        send(body) { out.body = body; return this; }
    };
    return gate({ path, id: 'req1' }, res, () => { out.passed = true; }).then(() => out);
}

test('systemPauseState: developer maintenance wins, then live admin pause, then automatic resume', () => {
    const until = pauseEndsAt(60, NOW);
    assert.equal(systemPauseState({}, NOW).state, 'on');
    const paused = systemPauseState({ pausedUntil: until, pauseMessage: 'Upgrading subjects' }, NOW);
    assert.equal(paused.state, 'paused');
    assert.equal(paused.message, 'Upgrading subjects');
    assert.match(paused.text, /opens again by itself in about 1 hour/);
    assert.equal(systemPauseState({ pausedUntil: until }, NOW + 61 * 60000).state, 'on');
    const maint = systemPauseState({ developerMaintenance: true, maintenanceMessage: 'Dev maint', pausedUntil: until }, NOW);
    assert.equal(maint.state, 'maintenance');
    assert.equal(maint.message, 'Dev maint');
});

test('maintenance gate honours timed admin pause, keeps /status, /team/* and /api/cron/* open, and auto-resumes when time expires', async () => {
    let clock = NOW;
    const until = pauseEndsAt(30, NOW);
    const gate = createMaintenanceGate({
        getSettings: async () => ({
            maintenanceMode: false,
            adminPausedUntil: until,
            adminPauseMessage: 'Short admin break'
        }),
        renderErrorPage: render,
        now: () => clock,
        log: () => {}
    });

    const pageBlocked = await runGate(gate, '/');
    assert.equal(pageBlocked.status, 503);
    assert.match(pageBlocked.body, /Short admin break/);

    const apiBlocked = await runGate(gate, '/api/departments');
    assert.equal(apiBlocked.status, 503);
    assert.equal(apiBlocked.json, true);
    assert.equal(apiBlocked.body.error, 'Short admin break');
    assert.equal(apiBlocked.body.pausedUntil, until);

    for (const openPath of ['/status', '/team/admin/login', '/team/develop/login', '/api/cron/maintenance', '/api/support/status']) {
        assert.equal((await runGate(gate, openPath)).passed, true, openPath);
    }

    clock = NOW + 31 * 60000;
    assert.equal((await runGate(gate, '/')).passed, true, 'opens automatically when pause window ends');
    assert.equal((await runGate(gate, '/api/departments')).passed, true);
});

test('admin system pause page asks admin.system.control, clears gate cache, and sits in the admin menu', () => {
    assert.deepEqual(rolesFor('admin.system.control'), ['admin']);
    assert.equal(can('developer', 'admin.system.control'), false);
    const page = read('pages/team/admin/system.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.system\.control'\)/);
    assert.match(page, /maintenanceGate\?\.clearCache/);
    assert.match(page, /recordSecurityEvent/);
    assert.ok(ADMIN_LINKS.some(link => link.id === 'system' && link.href === '/team/admin/system' && link.group === 'system'));
    assert.match(read('server.js'), /system: 'team\/admin\/system'/);
    assert.ok(DEFAULT_SYSTEM_PAUSE_MESSAGE.length > 0);
});
