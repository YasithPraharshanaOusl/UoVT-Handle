// Tests for: the maintenance gate (roadmap S21) and the CI workflow file (IMP-13, audit in CI).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMaintenanceGate, isMaintenanceExempt } from '../lib/maintenance-gate.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const render = (status, id, options = {}) => `<html>${status} ${options.kind || ''} ${id}</html>`;

function run(gate, path) {
    const out = { headers: {}, status: 200, body: null, passed: false };
    const res = {
        setHeader(name, value) { out.headers[name] = value; },
        status(code) { out.status = code; return this; },
        json(body) { out.body = body; out.json = true; return this; },
        send(body) { out.body = body; return this; }
    };
    return gate({ path, id: 'req1' }, res, () => { out.passed = true; }).then(() => out);
}
const gateWith = settings => createMaintenanceGate({ getSettings: async () => settings, renderErrorPage: render, log: () => {} });

test('maintenance OFF: everything passes', async () => {
    const gate = gateWith({ maintenanceMode: false });
    for (const path of ['/', '/about', '/api/departments', '/account/login', '/team/admin/login']) assert.equal((await run(gate, path)).passed, true, path);
});

test('maintenance ON: every /api route is blocked with JSON, except the harmless list', async () => {
    const gate = gateWith({ maintenanceMode: true, maintenanceMessage: 'Back at 5' });
    for (const path of ['/api/departments', '/api/support/message', '/api/support/thread', '/api/account/profile', '/api/anything-new']) {
        const out = await run(gate, path);
        assert.equal(out.passed, false, path);
        assert.equal(out.status, 503, path);
        assert.equal(out.json, true, `${path} answers JSON, not HTML`);
        assert.equal(out.body.maintenance, true);
        assert.equal(out.headers['Cache-Control'], 'no-store');
    }
    for (const path of ['/api/translations', '/api/support/status', '/api/support-status']) assert.equal((await run(gate, path)).passed, true, path);
});

test('maintenance ON: pages get the themed maintenance page with Retry-After; staff pages and cron stay open', async () => {
    const gate = gateWith({ maintenanceMode: true, maintenanceMessage: 'Back at 5' });
    for (const path of ['/', '/about', '/services', '/account', '/login', '/does-not-exist']) {
        const out = await run(gate, path);
        assert.equal(out.status, 503, path);
        assert.match(out.body, /maintenance/);
        assert.equal(out.headers['Retry-After'], '60');
    }
    for (const path of ['/team', '/team/admin/login', '/team/develop/dashboard', '/api/cron/backup', '/api/cron/maintenance']) {
        assert.equal((await run(gate, path)).passed, true, path);
    }
});

test('look-alike paths are not exempt', () => {
    for (const path of ['/teammates', '/teamwork', '/api/cronjobs', '/api/cron', '/api/translations-extra']) assert.equal(isMaintenanceExempt(path), false, path);
    for (const path of ['/team', '/team/x', '/api/cron/backup', '/api/translations']) assert.equal(isMaintenanceExempt(path), true, path);
});

test('settings cannot be read: themed database page, 503, Retry-After 30; and it is not kept in the cache', async () => {
    let fail = true;
    const gate = createMaintenanceGate({
        getSettings: async () => { if (fail) throw new Error('db down'); return { maintenanceMode: false }; },
        renderErrorPage: render, log: () => {}
    });
    const down = await run(gate, '/about');
    assert.equal(down.status, 503);
    assert.match(down.body, /database/);
    assert.equal(down.headers['Retry-After'], '30');
    fail = false;
    assert.equal((await run(gate, '/about')).passed, true, 'recovers as soon as the database answers');
});

test('settings are cached for 5 s and clearCache() shows a change at once', async () => {
    let calls = 0; let clock = 0; let on = false;
    const gate = createMaintenanceGate({ getSettings: async () => { calls++; return { maintenanceMode: on }; }, renderErrorPage: render, now: () => clock });
    await run(gate, '/'); await run(gate, '/about');
    assert.equal(calls, 1);
    on = true;
    assert.equal((await run(gate, '/')).passed, true, 'still cached');
    gate.clearCache();
    assert.equal((await run(gate, '/')).status, 503);
    clock = 6000; on = false;
    assert.equal((await run(gate, '/')).passed, true, 'cache expired after 5 s');
    assert.equal(calls, 3);
});

test('server.js uses the gate and clears it when the developer saves the settings', () => {
    const server = read('server.js');
    assert.match(server, /app\.use\(maintenanceGate\)/);
    assert.match(server, /maintenanceGate\.clearCache\(\)/);
    assert.ok(!/maintenanceSettingsCache/.test(server), 'the old inline copy is gone');
});

test('CI workflow: Node from .nvmrc, npm ci, npm run check, npm run audit, read-only token, no secrets', () => {
    const workflow = read('.github/workflows/check.yml');
    assert.match(workflow, /node-version-file: \.nvmrc/);
    for (const step of ['npm ci', 'npm run check', 'npm run audit']) assert.ok(workflow.includes(`run: ${step}`), step);
    assert.match(workflow, /permissions:\n\s+contents: read/);
    assert.ok(!/secrets\./.test(workflow), 'no secrets');
    assert.match(workflow, /pull_request:/);
});

test('a database with no tables gets a setup page in development and the general page in production', async () => {
    const notReady = Object.assign(new Error('no tables'), { code: 'PORTAL_DATABASE_NOT_READY' });
    const gate = createMaintenanceGate({ getSettings: async () => { throw notReady; }, renderErrorPage: render, log: () => {} });
    const saved = { node: process.env.NODE_ENV, vercel: process.env.VERCEL };
    try {
        delete process.env.VERCEL; process.env.NODE_ENV = 'development';
        assert.match((await run(gate, '/about')).body, /setup/);
        const api = await run(gate, '/api/departments');
        assert.equal(api.body.code, 'API_DATABASE_NOT_READY');
        process.env.NODE_ENV = 'production';
        assert.match((await run(gate, '/about')).body, /database/);
        assert.equal((await run(gate, '/api/departments')).body.code, 'API_DATABASE_DOWN');
    } finally {
        if (saved.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.node;
        if (saved.vercel !== undefined) process.env.VERCEL = saved.vercel;
    }
});
