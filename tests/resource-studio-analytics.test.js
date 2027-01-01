import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsPage, readAnalyticsDateRange } from '../lib/resource-studio-analytics.js';
import { createResourceStudioAnalyticsStore } from '../lib/resource-studio-analytics-store.js';
import { compileMysql } from '../database/dialect/mysql-translator.js';

const emptyData = {
    metrics: {
        resources: 0, added_resources: 0, previous_added_resources: 0, likes: 0,
        clicks: 0, students: 0, previous_clicks: 0, previous_students: 0,
        new_reports: 0, reviewing_reports: 0, broken_links: 0, missing_covers: 0, duplicates: 0
    },
    series: [], resourceSeries: [], categories: [], platforms: [], leaders: []
};

function pageStore(overrides = {}) {
    const calls = [];
    return {
        calls,
        initialize: async () => {},
        getUniversities: async () => [{ id: 1, name: 'University A', active: true }],
        getFaculties: async () => [{ id: 2, name: 'Faculty A', university_id: 1, university: 'University A', active: true }],
        getDepartments: async () => [{ id: 3, name: 'Department A', faculty_id: 2, university_id: 1, faculty: 'Faculty A', university: 'University A', active: true }],
        getAllDegreeCourseRows: async () => [{ id: 4, name: 'Degree A', department_id: 3, active: true }],
        getResourceCategories: async () => [{ slug: 'notes', label: 'Notes', icon_type: 'library', icon_value: 'folder', active: true }],
        getResourceStudioFilterOptions: async () => ({ platforms: ['yt'], semesters: [0, 1, 3] }),
        getResourceStudioAnalytics: async args => { calls.push(args); return emptyData; },
        ...overrides
    };
}

test('date ranges use Colombo calendar days and compare equal-length adjacent periods', () => {
    const now = new Date('2027-01-30T12:00:00.000Z');
    const preset = readAnalyticsDateRange({ days: '7' }, now);
    assert.equal(preset.startDate, '2027-01-24');
    assert.equal(preset.endDate, '2027-01-30');
    assert.equal(preset.previousStartDate, '2027-01-17');
    assert.equal(preset.end.getTime() - preset.start.getTime(), 7 * 24 * 60 * 60 * 1000);
    const presetWithHiddenCustomDates = readAnalyticsDateRange({
        days: '7', start: '2027-01-01', end: '2027-01-30'
    }, now);
    assert.equal(presetWithHiddenCustomDates.startDate, '2027-01-24');
    assert.equal(presetWithHiddenCustomDates.endDate, '2027-01-30');
    const custom = readAnalyticsDateRange({ days: 'custom', start: '2027-01-01', end: '2027-01-30' }, now);
    assert.equal(custom.days, 30);
    assert.equal(custom.previousStartDate, '2026-12-02');
});

test('invalid, future and overlong custom ranges safely fall back to the default', () => {
    const now = new Date('2027-01-30T12:00:00.000Z');
    for (const query of [
        { days: 'custom', start: '2027-02-01', end: '2027-02-02' },
        { days: 'custom', start: '2027-02-30', end: '2027-03-01' },
        { days: 'custom', start: '2026-01-01', end: '2027-01-01' },
        { days: 'custom', start: '2027-01-10', end: '2027-01-01' }
    ]) {
        const range = readAnalyticsDateRange(query, now);
        assert.ok(range.error);
        assert.equal(range.days, 28);
        assert.equal(range.endDate, '2027-01-30');
    }
});

test('academic selectors normalize to a real compatible hierarchy and keep URL-backed filters', async () => {
    const store = pageStore();
    const result = await analyticsPage(store, {
        days: '28', university: ['1'], faculty: '999', department: '3', degree: '4', platform: 'yt', category: 'notes', semester: '3'
    });
    assert.equal(store.calls.length, 1);
    assert.deepEqual(store.calls[0].filters, {
        universityIds: ['1'], facultyId: '2', departmentId: '3', degreeId: '4', semester: '3', category: 'notes', platform: 'yt'
    });
    assert.match(result.html, /One or more unavailable or incompatible filters were cleared/);
    assert.match(result.html, /name="university" value="1" checked/);
    assert.match(result.html, /name="degree"/);
    assert.match(result.html, /name="platform"/);
});

test('empty dashboard renders accessible empty states without sample data', async () => {
    const result = await analyticsPage(pageStore(), { days: '7' });
    assert.match(result.html, /No activity was recorded in either period/);
    assert.match(result.html, /No active resources match these filters/);
    assert.match(result.html, /name="start"[^>]*disabled/);
    assert.match(result.html, /Current helpful votes on matching resources/);
    assert.match(result.html, /Unique students count distinct signed-in identities/);
    assert.doesNotMatch(result.html, /12,345|8,421/);
});

test('analytics store aggregates clicks and eligible identities without returning personal data', async t => {
    const before = process.env.RESOURCE_PLACEMENTS;
    delete process.env.RESOURCE_PLACEMENTS;
    t.after(() => {
        if (before === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = before;
    });
    const queries = [];
    const responses = [
        { rows: [{ resources: 1, clicks: 3, students: 2, likes: 1 }] },
        { rows: [{ day: 20819, clicks: 2, students: 1, previous_clicks: 1, previous_students: 1 }] },
        { rows: [{ day: 20819, added: 1, previous_added: 0 }] },
        { rows: [{ kind: 'category', value: 'notes', label: 'Notes', resources: 1, clicks: 0 }, { kind: 'platform', value: 'yt', label: 'yt', resources: 1, clicks: 3 }] },
        { rows: [{ id: '1', title: 'Notes', clicks: 3, likes: 1 }] }
    ];
    let ensured = 0;
    const store = createResourceStudioAnalyticsStore({
        ensurePlatformSchema: async () => { ensured++; },
        getPool: () => ({ query: async (sql, params) => { queries.push({ sql, params }); return responses.shift(); } })
    });
    const start = new Date('2027-01-01T00:00:00.000Z');
    const end = new Date('2027-01-08T00:00:00.000Z');
    const previousStart = new Date('2026-12-25T00:00:00.000Z');
    const data = await store.getResourceStudioAnalytics({
        start, end, previousStart, sort: 'likes',
        filters: { universityIds: ['1', '2'], facultyId: '4', departmentId: '5', degreeId: '8', semester: '3', category: 'notes', platform: 'yt' }
    });
    assert.equal(ensured, 1);
    assert.equal(queries.length, 5);
    assert.equal(data.metrics.clicks, 3);
    assert.equal(data.metrics.students, 2);
    assert.equal(data.categories[0].label, 'Notes');
    assert.equal(data.platforms[0].clicks, 3);
    for (const { sql } of queries) {
        assert.doesNotThrow(() => compileMysql(sql));
        assert.match(sql, /resource\.active = TRUE/);
        assert.match(sql, /COALESCE\(resource\.admin_only, FALSE\) = FALSE/);
        assert.doesNotMatch(sql, /generate_series|AT TIME ZONE/);
        assert.doesNotMatch(sql, /student\.username\s*(?:AS|,)/);
    }
    for (const { sql } of [queries[0], queries[1], queries[3], queries[4]]) {
        assert.match(sql, /portal_users AS student/);
        assert.match(sql, /account_active = TRUE AND student\.account_approved = TRUE/);
    }
    assert.match(queries[0].sql, /COUNT\(DISTINCT click\.username\)/);
    assert.match(queries[0].sql, /vote\.helpful = TRUE/);
    assert.match(queries[3].sql, /portal_resource_clicks/);
    assert.match(queries[4].sql, /LIMIT 10/);
    assert.equal(queries[0].params[0], 'notes');
    assert.equal(queries[0].params[1], 'yt');
    assert.deepEqual(queries[0].params.slice(-3), [start, end, previousStart]);
});

test('analytics store keeps optional placements conditional and bounds sort input', async t => {
    const before = process.env.RESOURCE_PLACEMENTS;
    process.env.RESOURCE_PLACEMENTS = 'on';
    t.after(() => {
        if (before === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = before;
    });
    let called = false;
    const store = createResourceStudioAnalyticsStore({
        ensurePlatformSchema: async () => {},
        getPool: () => ({ query: async sql => {
            called = true;
            if (sql.includes('portal_resource_placements')) return { rows: [{ value: '3' }] };
            if (sql.includes("'platform'")) return { rows: [{ kind: 'platform', value: 'yt' }, { kind: 'semester', value: '1' }] };
            return { rows: [] };
        } })
    });
    await assert.rejects(() => store.getResourceStudioAnalytics({
        start: new Date('2027-01-01T00:00:00.000Z'),
        end: new Date('2027-01-08T00:00:00.000Z'),
        previousStart: new Date('2026-12-25T00:00:00.000Z'),
        sort: 'clicks DESC; SELECT 1'
    }), /Invalid analytics sort/);
    assert.equal(called, false);
    const options = await store.getResourceStudioFilterOptions();
    assert.deepEqual(options, { platforms: ['yt'], semesters: [1, 3] });
});
