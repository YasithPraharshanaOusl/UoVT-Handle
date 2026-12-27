import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAdminDashboardStore } from '../lib/admin-dashboard-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function setup() {
    const queries = [], paramsList = [];
    let schema = 0, analyticsArgs = null;
    const pool = {
        async query(sql, params) {
            paramsList.push(params);
            queries.push(sql);
            if (/AS total_users/.test(sql)) return { rows: [{ total_users: 9 }] };
            if (/FROM portal_universities AS university\s+LEFT JOIN/.test(sql)) return { rows: [{ name: 'U' }] };
            if (/LIMIT 15/.test(sql)) return { rows: [{ name: 'D' }] };
            if (/LIMIT 12/.test(sql)) return { rows: [{ name: 'F' }] };
            if (/generate_series/.test(sql)) return { rows: [{ date: '2026-11-10', user_count: 1 }] };
            if (/pending_requests/.test(sql)) return { rows: [{ pending_requests: 2 }] };
            return { rows: [] };
        }
    };
    const store = createAdminDashboardStore({
        getPool: () => pool,
        ensurePlatformSchema: async () => { schema++; },
        getResourceAnalytics: async args => { analyticsArgs = args; return { top: [] }; }
    });
    return { store, queries, paramsList, schema: () => schema, analyticsArgs: () => analyticsArgs };
}

test('the factory returns only getAdminDashboardStats', () => {
    assert.deepEqual(Object.keys(setup().store), ['getAdminDashboardStats']);
});

test('the dashboard joins seven reads and the analytics under their own names', async () => {
    const made = setup();
    const stats = await made.store.getAdminDashboardStats();
    assert.deepEqual(stats, {
        totals: { total_users: 9 },
        universities: [{ name: 'U' }],
        departments: [{ name: 'D' }],
        faculties: [{ name: 'F' }],
        registrations: [{ date: '2026-11-10', user_count: 1 }],
        registrationDays: 14,
        analyticsDays: 30,
        analytics: { top: [] },
        representatives: { pending_requests: 2 },
        missingEssentials: { missing_handbooks: 0, missing_timetables: 0 }
    });
    assert.equal(made.queries.length, 7);
    assert.equal(made.schema(), 1);
    assert.deepEqual(made.analyticsArgs(), { limit: 10, days: 30 });
});

test('the real store still offers it', () => {
    assert.equal(typeof createPortalStore({ PoolClass: class { } }).getAdminDashboardStats, 'function');
});

test('the store no longer defines it and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/admin-dashboard-store\.js'/);
    assert.doesNotMatch(store, /function getAdminDashboardStats\b/);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 2051);
});

test('dashboard range is bounded, parameterized and changes both registration and click periods', async () => {
    for (const [days, expected] of [['7', 7], ['30', 30], ['90', 90], ['365', 14], ['7; DROP TABLE portal_users', 14]]) {
        const made = setup();
        const stats = await made.store.getAdminDashboardStats({ days });
        assert.equal(stats.registrationDays, expected);
        assert.equal(stats.analyticsDays, expected === 14 ? 30 : expected);
        assert.deepEqual(made.paramsList[made.queries.findIndex(sql => sql.includes('generate_series'))], [expected - 1]);
        assert.equal(made.analyticsArgs().days, stats.analyticsDays);
    }
});
