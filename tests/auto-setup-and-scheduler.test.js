import test from 'node:test';
import assert from 'node:assert/strict';
import { autoSetupWanted, autoSetupDatabase } from '../lib/auto-setup.js';
import { dueJobs, schedulerEnabled, startScheduler, SCHEDULED_JOBS } from '../lib/scheduler.js';

// Unit tests only: a fake database object, no server.
const fakeDb = ({ configured = true, hasTables = false, setupFails = false } = {}) => {
    const calls = [];
    return {
        calls,
        isConfigured: () => configured,
        query: async () => { calls.push('probe'); if (!hasTables) throw new Error('no table'); return { rows: [] }; },
        setup: async () => { calls.push('setup'); if (setupFails) throw new Error('denied'); },
        tableCount: async () => 49,
        close: async () => { calls.push('close'); }
    };
};
const quiet = { log() {}, error() {}, warn() {} };

test('auto setup is on in development, off in production and on Vercel, and can be forced either way', () => {
    assert.equal(autoSetupWanted({}), true);
    assert.equal(autoSetupWanted({ NODE_ENV: 'production' }), false);
    assert.equal(autoSetupWanted({ VERCEL: '1' }), false);
    assert.equal(autoSetupWanted({ DB_AUTO_SETUP: 'off' }), false);
    assert.equal(autoSetupWanted({ NODE_ENV: 'production', DB_AUTO_SETUP: 'on' }), true);
});

test('auto setup builds the tables only when portal_users is missing, and never throws', async () => {
    const empty = fakeDb();
    assert.equal(await autoSetupDatabase({ env: {}, log: quiet, db: empty }), 'built');
    assert.deepEqual(empty.calls, ['probe', 'setup', 'close']);
    const built = fakeDb({ hasTables: true });
    assert.equal(await autoSetupDatabase({ env: {}, log: quiet, db: built }), 'ready');
    assert.ok(!built.calls.includes('setup'));
    assert.equal(await autoSetupDatabase({ env: {}, log: quiet, db: fakeDb({ setupFails: true }) }), 'failed');
    assert.equal(await autoSetupDatabase({ env: {}, log: quiet, db: fakeDb({ configured: false }) }), 'skipped');
    const prod = fakeDb();
    assert.equal(await autoSetupDatabase({ env: { NODE_ENV: 'production' }, log: quiet, db: prod }), 'skipped');
    assert.deepEqual(prod.calls, []);
});

test('scheduled jobs are due once a day inside the hour after their time (UTC)', () => {
    const at = iso => new Date(iso);
    assert.deepEqual(dueJobs(at('2026-12-10T01:59:00Z')).map(j => j.name), []);
    assert.deepEqual(dueJobs(at('2026-12-10T02:00:00Z')).map(j => j.name), ['backup']);
    assert.deepEqual(dueJobs(at('2026-12-10T02:59:00Z')).map(j => j.name), ['backup']);
    assert.deepEqual(dueJobs(at('2026-12-10T03:00:00Z')).map(j => j.name), []);
    assert.deepEqual(dueJobs(at('2026-12-10T03:30:00Z')).map(j => j.name), ['maintenance']);
    assert.deepEqual(dueJobs(at('2026-12-10T02:10:00Z'), { backup: '2026-12-10' }).map(j => j.name), []);
    assert.deepEqual(dueJobs(at('2026-12-11T02:10:00Z'), { backup: '2026-12-10' }).map(j => j.name), ['backup']);
});

test('the scheduler is off on Vercel and with SCHEDULER=off; a tick runs a due job once', async () => {
    assert.equal(schedulerEnabled({}), true);
    assert.equal(schedulerEnabled({ VERCEL: '1' }), false);
    assert.equal(schedulerEnabled({ SCHEDULER: 'off' }), false);
    assert.equal(startScheduler({}, { env: { VERCEL: '1' } }), null);
    const ran = [];
    const jobs = [{ name: 'x', hour: 2, minute: 0, run: async () => { ran.push('x'); return { status: 200 }; } }];
    const scheduler = startScheduler({}, { env: {}, log: quiet, jobs, now: () => new Date('2026-12-10T02:05:00Z'), setTimer: () => ({ unref() {} }) });
    await scheduler.tick();
    await scheduler.tick();
    assert.deepEqual(ran, ['x']);
    assert.equal(SCHEDULED_JOBS.length, 2);
});
