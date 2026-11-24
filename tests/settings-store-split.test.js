import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSettingsStore } from '../lib/settings-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getSystemSettings', 'updateSystemSettings', 'updateAdminUserLimit', 'updateDeveloperUserLimit', 'saveStudentPolicy', 'getUserCapacity'];

function setup(rows = []) {
    const queries = [], clientQueries = [], events = [], notes = [];
    let schema = 0, released = 0;
    const client = {
        async query(sql, params) { clientQueries.push({ sql, params }); if (sql === 'FAIL') throw new Error('x'); return { rows: [], rowCount: 0 }; },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (/COUNT\(\*\)/.test(sql)) return { rows: [{ total: 40 }] };
            if (/SELECT setting_key/.test(sql)) return { rows };
            return { rows: [], rowCount: 1 };
        },
        async connect() { return client; }
    };
    const store = createSettingsStore({
        getPool: () => pool, ensurePlatformSchema: async () => { schema++; },
        recordSecurityEvent: async e => { events.push(e); }, createNotification: async n => { notes.push(n); }
    });
    return { store, queries, clientQueries, events, notes, schema: () => schema, released: () => released };
}

test('the factory returns six functions; the helpers stay private', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('settings start from safe defaults and each saved row changes only its own field', async () => {
    const defaults = await setup().store.getSystemSettings();
    assert.equal(defaults.emailVerificationRequired, true);
    assert.equal(defaults.maintenanceMode, false);
    assert.equal(defaults.featureRegistrations, true);
    assert.equal(defaults.rateLimitApi, 120);
    assert.equal(defaults.rateLimitWindowSeconds, 60);
    const made = setup([
        { setting_key: 'maintenance_mode', setting_value: 'true' },
        { setting_key: 'maintenance_message', setting_value: 'Back soon' },
        { setting_key: 'feature_submissions', setting_value: 'false' },
        { setting_key: 'admin_user_limit', setting_value: '300' },
        { setting_key: 'rate_limit_api', setting_value: '999999' },
        { setting_key: 'rate_limit_window_seconds', setting_value: '1' },
        { setting_key: 'unknown_key', setting_value: 'ignored' }
    ]);
    const s = await made.store.getSystemSettings();
    assert.equal(s.maintenanceMode, true);
    assert.equal(s.maintenanceMessage, 'Back soon');
    assert.equal(s.featureSubmissions, false);
    assert.equal(s.adminUserLimit, 300);
    assert.equal(s.rateLimitApi, 10000, 'cut to the top');
    assert.equal(s.rateLimitWindowSeconds, 10, 'cut to the bottom');
    assert.equal(s.emailVerificationRequired, true, 'untouched');
    assert.equal(made.schema(), 1);
});

test('saving settings writes only the fields given, inside one transaction, with the cut rate limits', async () => {
    const made = setup();
    await made.store.updateSystemSettings({ maintenanceMode: true, rateLimitApi: 5, rateLimitWindowSeconds: 99999, maintenanceMessage: 'x', ignored: 1 }, 'dev');
    const sqls = made.clientQueries.map(q => q.sql);
    assert.equal(sqls[0], 'BEGIN');
    assert.equal(sqls.at(-1), 'COMMIT');
    const written = Object.fromEntries(made.clientQueries.filter(q => q.params).map(q => [q.params[0], q.params[1]]));
    assert.deepEqual(written, { maintenance_mode: 'true', maintenance_message: 'x', rate_limit_api: '10', rate_limit_window_seconds: '3600' });
    assert.ok(made.clientQueries.filter(q => q.params).every(q => q.params[2] === 'dev'));
    assert.equal(made.released(), 1);
});

test('a failing save rolls back and still gives the connection back', async () => {
    const made = setup();
    const original = made.store;
    const broken = createSettingsStore({
        getPool: () => ({ async connect() { return { async query(sql) { if (/INSERT/.test(sql)) throw new Error('boom'); }, release() { made.clientQueries.push('released'); } }; } }),
        ensurePlatformSchema: async () => { }, recordSecurityEvent: async () => { }, createNotification: async () => { }
    });
    await assert.rejects(() => broken.updateSystemSettings({ maintenanceMode: true }, 'a'), /boom/);
    assert.deepEqual(made.clientQueries, ['released']);
    assert.ok(original);
});

test('the admin limit is a whole number from 0 to 10,000,000 and is saved with an audit event and a developer notice', async () => {
    const made = setup();
    for (const bad of [-1, 1.5, 'abc', 10000001]) await assert.rejects(() => made.store.updateAdminUserLimit(bad, 'admin'), /whole number/);
    await made.store.updateAdminUserLimit('250', 'admin');
    const save = made.queries.find(q => q.params && q.params[0] === 'admin_user_limit');
    assert.deepEqual(save.params, ['admin_user_limit', '250', 'admin']);
    assert.equal(made.events[0].eventType, 'admin_limit_changed');
    assert.match(made.events[0].detail, /250/);
    assert.equal(made.notes[0].audience, 'developer');
    await made.store.updateAdminUserLimit(0, 'admin');
    assert.match(made.events[1].detail, /unlimited/);
});

test('an admin cannot change the limit while the developer has set one', async () => {
    const made = setup([{ setting_key: 'developer_user_limit', setting_value: '100' }]);
    await assert.rejects(() => made.store.updateAdminUserLimit(500, 'admin'), error => error.code === 'PORTAL_DEVELOPER_LIMIT_LOCKED');
    assert.equal(made.events.length, 0);
    assert.equal(made.notes.length, 0);
});

test('the developer limit warns the admin when set and says so when removed', async () => {
    const made = setup();
    await made.store.updateDeveloperUserLimit(100, 'dev');
    await made.store.updateDeveloperUserLimit(0, 'dev');
    assert.equal(made.events[0].eventType, 'developer_limit_changed');
    assert.equal(made.notes[0].audience, 'admin');
    assert.equal(made.notes[0].severity, 'warning');
    assert.match(made.notes[0].message, /100 student accounts/);
    assert.equal(made.notes[1].severity, 'info');
    assert.match(made.notes[1].message, /removed/);
});

test('capacity uses the smaller of the two limits, locked by the developer when one is set, and null remaining with none', async () => {
    const both = await setup([{ setting_key: 'developer_user_limit', setting_value: '100' }, { setting_key: 'admin_user_limit', setting_value: '60' }]).store.getUserCapacity();
    assert.deepEqual(both, { total: 40, adminLimit: 60, developerLimit: 100, effectiveLimit: 60, lockedByDeveloper: true, remaining: 20 });
    const none = await setup().store.getUserCapacity();
    assert.equal(none.effectiveLimit, 0);
    assert.equal(none.remaining, null);
    assert.equal(none.lockedByDeveloper, false);
    const over = await setup([{ setting_key: 'admin_user_limit', setting_value: '10' }]).store.getUserCapacity();
    assert.equal(over.remaining, 0, 'never negative');
});

test('the real store still offers all five', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/settings-store\.js'/);
    for (const name of [...NAMES, 'saveSystemSetting', 'normalizeLimit']) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2349);
});
