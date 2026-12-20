import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    SPECIAL_DAYS,
    normalizeSpecialDaySchedule,
    colomboDateString,
    specialDayDateForYear,
    getSpecialDaysForDate
} from '../lib/special-day-effects.js';
import { registerSpecialDaysApi } from '../api/special-days.js';

const ids = events => events.map(event => event.id);

test('the special-day catalogue contains every requested occasion exactly once', () => {
    const expected = [
        'new-year', 'sinhala-tamil-new-year', 'vesak', 'poson', 'asala', 'ramadan',
        'thai-pongal', 'christmas-day', 'deepavali', 'maha-shivaratri', 'womens-day',
        'mens-day', 'valentines-day', 'teachers-day'
    ];
    assert.deepEqual([...SPECIAL_DAYS.map(event => event.id)].sort(), [...expected].sort());
    assert.equal(new Set(SPECIAL_DAYS.map(event => event.id)).size, SPECIAL_DAYS.length);
});

test('fixed annual dates repeat without an annual database override', () => {
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-01-01')), ['new-year']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2028-01-14')), ['thai-pongal']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-02-14')), ['valentines-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-03-08')), ['womens-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-04-14')), ['sinhala-tamil-new-year']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-10-06')), ['teachers-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-11-19')), ['mens-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-25')), ['christmas-day']);
});

test('Christmas celebration is active throughout Dec 20–26, not only on Christmas Day', () => {
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-19')), []);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-20')), ['christmas-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-25')), ['christmas-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-26')), ['christmas-day']);
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-12-27')), []);
});

test('variable lunar and observed dates stay inactive until an annual date is configured', () => {
    assert.deepEqual(ids(getSpecialDaysForDate({}, '2027-05-20')), []);
    assert.deepEqual(ids(getSpecialDaysForDate({
        2027: { vesak: '2027-05-20', poson: '2027-06-18', asala: '2027-07-17', deepavali: '2027-11-01', 'maha-shivaratri': '2027-02-25' }
    }, '2027-05-20')), ['vesak']);
    assert.deepEqual(ids(getSpecialDaysForDate({
        2027: { vesak: '2027-05-20', poson: '2027-06-18', asala: '2027-07-17', deepavali: '2027-11-01', 'maha-shivaratri': '2027-02-25' }
    }, '2027-06-18')), ['poson']);
});

test('an Admin may override a fixed date for a particular year only', () => {
    const schedule = { 2027: { 'thai-pongal': '2027-01-15' } };
    assert.equal(specialDayDateForYear(SPECIAL_DAYS.find(event => event.id === 'thai-pongal'), 2027, schedule), '2027-01-15');
    assert.equal(specialDayDateForYear(SPECIAL_DAYS.find(event => event.id === 'thai-pongal'), 2028, schedule), '2028-01-14');
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-01-14')), []);
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-01-15')), ['thai-pongal']);
});

test('a multi-day Ramadan effect includes its configured start day and 29 following days', () => {
    const schedule = { 2027: { ramadan: '2027-03-10' } };
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-03-10')), ['ramadan']);
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-04-08')), ['ramadan']);
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-04-09')), []);
});

test('individual events can be disabled without removing their saved annual dates', () => {
    const schedule = { disabled: ['new-year'], 2027: { vesak: '2027-05-20' } };
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-01-01')), []);
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-05-20')), ['vesak']);
    assert.deepEqual(normalizeSpecialDaySchedule({ disabled: ['new-year', 'not-real'], 2027: { vesak: '2027-05-20', invalid: '2027-05-20' } }), {
        disabled: ['new-year'], 2027: { vesak: '2027-05-20' }
    });
});

test('malformed dates and unsupported years are ignored safely', () => {
    const schedule = normalizeSpecialDaySchedule({
        2027: { vesak: '2027-02-30', poson: '2027-06-18', 'not-real': '2027-06-19' },
        1800: { vesak: '1800-05-01' },
        nope: { ramadan: '2027-03-10' }
    });
    assert.deepEqual(schedule, { disabled: [], 2027: { poson: '2027-06-18' } });
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-02-30')), []);
    assert.deepEqual(ids(getSpecialDaysForDate(schedule, '2027-06-18')), ['poson']);
});

test('Colombo calendar date changes at Sri Lankan midnight, not UTC midnight', () => {
    assert.equal(colomboDateString(new Date('2026-12-20T18:29:59.000Z')), '2026-12-20');
    assert.equal(colomboDateString(new Date('2026-12-20T18:30:00.000Z')), '2026-12-21');
});

test('invalid target dates and multiple active events are handled deterministically', () => {
    assert.deepEqual(getSpecialDaysForDate({}, 'not-a-date'), []);
    const active = getSpecialDaysForDate({
        2027: { 'new-year': '2027-01-01', 'thai-pongal': '2027-01-01' }
    }, '2027-01-01');
    assert.deepEqual(ids(active), ['new-year', 'thai-pongal']);
    assert.ok(active.every(event => event.label && event.message && event.icon));
});


test('the public special-day API exposes only the active public calendar metadata', async () => {
    const today = colomboDateString();
    const year = today.slice(0, 4);
    const routes = [];
    const app = {
        locals: {
            portalStore: {
                getSystemSettings: async () => ({ specialDaySchedule: { disabled: SPECIAL_DAYS.filter(event => event.id !== 'vesak').map(event => event.id), [year]: { vesak: today } } })
            }
        },
        get(path, handler) { routes.push({ path, handler }); }
    };
    registerSpecialDaysApi(app);
    assert.equal(routes.length, 1);
    assert.equal(routes[0].path, '/api/special-days');

    const response = {
        headers: {}, statusCode: 200, body: null,
        set(name, value) { this.headers[name.toLowerCase()] = value; return this; },
        status(value) { this.statusCode = value; return this; },
        json(value) { this.body = value; return this; }
    };
    await routes[0].handler({ path: '/api/special-days' }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.body.today, today);
    assert.equal(response.body.timeZone, 'Asia/Colombo');
    assert.deepEqual(ids(response.body.events), ['vesak']);
    assert.ok(!JSON.stringify(response.body).includes('birthday'));
    assert.ok(!JSON.stringify(response.body).includes('birthDate'));
});

test('a database error returns an empty public calendar without private details', async () => {
    let recorded = 0;
    const routes = [];
    const app = {
        locals: {
            portalStore: { getSystemSettings: async () => { throw new Error('private database details'); } },
            runtimeMonitor: { recordError: () => { recorded += 1; } }
        },
        get(path, handler) { routes.push({ path, handler }); }
    };
    registerSpecialDaysApi(app);
    const response = {
        headers: {}, statusCode: 200, body: null,
        set(name, value) { this.headers[name.toLowerCase()] = value; return this; },
        status(value) { this.statusCode = value; return this; },
        json(value) { this.body = value; return this; }
    };
    await routes[0].handler({ path: '/api/special-days' }, response);
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.body, { events: [] });
    assert.equal(recorded, 1);
    assert.equal(response.headers['cache-control'], 'no-store');
});

test('special-day banner is premium and theme-aware while Christmas snowfall remains enabled', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');
    assert.match(script, /special-day-banner__inner/);
    assert.match(script, /special-day-mark/);
    assert.match(script, /special-day-title/);
    assert.match(script, /special-day-message/);
    assert.match(script, /showChristmasSnowfall\\(safe\\)/);
    assert.match(script, /special-day-atmosphere/);
    assert.match(script, /special-day-snowflake/);
    assert.ok(script.includes("const KEY = 'ullms-special-days-v4';"));
    assert.ok(script.includes('Array.isArray(cached.events) && cached.events.length > 0'));
    assert.ok(script.includes('if (events.length > 0)'));
    assert.match(css, /var\\(--t-surface/);
    assert.match(css, /var\\(--t-text/);
    assert.match(css, /var\\(--t-muted/);
    assert.match(css, /data-special-day~="christmas-day"/);
    assert.match(css, /special-day-atmosphere/);
    assert.match(css, /special-day-snowfall/);
    assert.match(css, /pointer-events:\\s*none/);
    assert.match(css, /prefers-reduced-motion:\\s*reduce/);
});

test('special-day script is loaded for public/student pages only and receives content-hash cache versioning', () => {
    const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    const scriptStart = server.indexOf('const scripts = `');
    const staffStart = server.indexOf('const staffScripts = `');
    const htmlStart = server.indexOf('const html = withFavicon');
    const scriptBundle = scriptStart >= 0 && staffStart > scriptStart ? server.slice(scriptStart, staffStart) : '';
    const staffBundle = staffStart >= 0 && htmlStart > staffStart ? server.slice(staffStart, htmlStart) : '';
    assert.ok(scriptBundle.includes('<script src="/js/special-day-effects.js" defer></script>'));
    assert.equal(scriptBundle.includes('special-day-effects.js?'), false);
    assert.equal(staffBundle.includes('special-day-effects.js'), false);
    assert.ok(server.includes('function versionAssets(html) {'));
    assert.ok(server.includes('const version = assetVersion(url);'));
    assert.ok(server.includes('?v='));
});
