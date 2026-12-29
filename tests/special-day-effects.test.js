import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    SPECIAL_DAYS,
    AVURUDU_EFFECTS,
    avuruduEnabledEffects,
    normalizeSpecialDaySchedule,
    colomboDateString,
    specialDayDateForYear,
    getSpecialDaysForDate
} from '../lib/special-day-effects.js';
import { registerSpecialDaysApi } from '../api/special-days.js';
import { registerAdminApi } from '../api/admin.js';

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

test('Christmas edition draws a theme-aware scene, garlands and both snowfall layers', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');

    assert.ok(script.includes("const KEY = 'ullms-special-days-v7';"));
    assert.ok(script.includes('showChristmasSnowfall(safe)'));
    assert.ok(script.includes('document.body.append(atmosphere)'));
    assert.ok(script.includes('christmas-scene'));
    assert.ok(script.includes('christmas-sleigh-flight'));
    assert.ok(script.includes('christmas-sparkles'));
    assert.ok(script.includes('fairy-garland'));
    assert.ok(script.includes('data-special-day-deco'));

    assert.ok(css.includes('var(--t-surface'));
    assert.ok(css.includes('var(--t-text'));
    assert.ok(css.includes('var(--t-muted'));
    assert.ok(css.includes('var(--t-accent'));
    assert.ok(css.includes('.special-day-banner.is-christmas'));
    assert.ok(css.includes('.christmas-sleigh-flight'));
    assert.ok(css.includes('@keyframes xm-fly'));
    assert.ok(css.includes('.fairy-garland'));
    assert.ok(css.includes('.special-day-atmosphere'));
    assert.ok(css.includes('@keyframes special-day-snowfall'));
    assert.ok(css.includes('pointer-events:none'));
    assert.ok(css.includes('prefers-reduced-motion:reduce'));
    assert.ok(css.includes('festive-effects-off'));
});
test('Christmas edition stays plain CSS, follows the theme tokens and never draws emoji art', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');

    // no utility-class framework, CDN or build step
    for (const source of [script, css]) {
        assert.equal(/tailwind|@apply|@tailwind|cdn\.tailwindcss/i.test(source), false);
    }
    // every colour is a palette variable mixed from the active theme: no raw hex outside var() fallbacks
    const withoutFallbacks = css.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '');
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(withoutFallbacks), false);
    assert.ok(css.includes('--xm-gold:color-mix('));
    assert.ok(css.includes('--xm-red:color-mix('));
    assert.ok(css.includes('--xm-green:color-mix('));
    // the layer reads the theme and never overwrites its tokens
    assert.equal(/--t-(bg|text|muted|surface|accent)\s*:/.test(css), false);
    // art is inline SVG, not emoji reindeer or sleighs
    assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(script.replace(/'icon'/g, '').replace("earth.textContent = '🌍';", '')), false); // the New Year year-progress marker
    // the ribbon is a named landmark built with textContent
    assert.ok(script.includes("createElement('section')"));
    assert.ok(script.includes('aria-label'));
    assert.equal(script.includes('role="status"'), false);
    assert.equal(/\.innerHTML\s*=\s*[^'"`;\n]*(event|message|label)/.test(script), false);
});
test('Christmas special-day styling preserves the Standard Theme layout and typography', () => {
    const css = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const protectedParts = [
        '.nav-container', '.logo', '.nav-links', '.home-shell', '.home-landing',
        '.home-hero-grid', '.home-hero-copy', '.home-hero-description', '.home-button',
        '.home-preview-card', '.home-preview-row', '.home-feature-card', '.home-start-card',
        '.site-footer'
    ];
    const forbidden = /(?:^|;)\s*(?:font-size|font-family|font-weight|letter-spacing|line-height|width|min-width|max-width|height|min-height|max-height|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|gap|row-gap|column-gap|grid-template(?:-[a-z-]+)?|flex(?:-[a-z-]+)?)\s*:/i;
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const targetsComponentRoot = selector => {
        const rootSelector = selector.replace(/:(?:hover|focus-visible|active)\b/g, '').trim();
        return protectedParts.some(part => rootSelector.endsWith(part));
    };
    for (const [selector, body] of rules) {
        if (!selector.includes('body.public-home-page')) continue;
        if (targetsComponentRoot(selector)) {
            assert.equal(forbidden.test(body), false, selector + ' must inherit Standard Theme geometry and typography');
        }
    }
    assert.doesNotMatch(script, /decorateNavigation|xm-login|\/account\/login/);
    assert.doesNotMatch(css, /xm-login/);
});

test('Avurudu theme uses the supplied cultural artwork as a decorative layer only', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../pages/css/avurudu-special-effects.css', import.meta.url), 'utf8');
    const assets = [
        'erabadu-blossom-left.svg', 'erabadu-blossom-right.svg', 'fairy-string-lights.svg',
        'kolam-divider.svg', 'pahana-oil-lamp.svg', 'surya-sun-emblem.svg',
        'kit-avurudu-sunrise.svg', 'kit-raban.svg', 'kit-village-swing.svg', 'kit-koha-bird.svg', 'kit-betel-leaf-garland.svg'
    ];
    for (const asset of assets) {
        const content = readFileSync(new URL('../public/images/special-days/avurudu-2027/' + asset, import.meta.url), 'utf8');
        assert.match(content, /<svg[\s>]/);
    }
    assert.ok(script.includes("event.id === 'sinhala-tamil-new-year'"));
    assert.ok(script.includes('decorateAvuruduHome'));
    assert.ok(script.includes('showAvuruduPetals'));
    assert.ok(!script.includes('showAvuruduEmbers'));
    assert.ok(script.includes('avurudu-studio.svg'));
    assert.ok(script.includes('ullmsThemePreview'));
    assert.ok(script.includes('/team/admin/api/special-day-preview'));
    assert.ok(script.includes('avurudu-hero-art'));
    assert.ok(css.includes('.special-day-banner.is-avurudu'));
    assert.ok(css.includes('.avurudu-erabadu'));
    assert.ok(css.includes('.avurudu-surya-halo'));
    assert.ok(css.includes('.avurudu-atmosphere'));
    assert.ok(css.includes('pointer-events:none'));
    assert.ok(css.includes('prefers-reduced-motion:reduce'));
    assert.equal(/--t-(?:bg|text|muted|surface|accent)\s*:/.test(css), false);
});

test('Avurudu decorations do not set the homepage layout, component sizes, or type scale', () => {
    const css = readFileSync(new URL('../pages/css/avurudu-special-effects.css', import.meta.url), 'utf8');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const protectedParts = [
        '.home-shell', '.home-landing', '.home-hero-grid', '.home-hero-copy',
        '.home-hero-description', '.home-button', '.home-preview-card',
        '.home-preview-row', '.home-feature-card', '.home-start-card'
    ];
    const forbidden = /(?:^|;)\s*(?:font-size|font-family|font-weight|letter-spacing|line-height|width|min-width|max-width|height|min-height|max-height|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|gap|row-gap|column-gap|grid-template(?:-[a-z-]+)?|flex(?:-[a-z-]+)?)\s*:/i;
    const targetsComponentRoot = selector => {
        const rootSelector = selector.replace(/:(?:hover|focus-visible|active)\b/g, '').trim();
        return protectedParts.some(part => rootSelector.endsWith(part));
    };
    for (const [selector, body] of rules) {
        if (!selector.includes('public-home-page')) continue;
        if (targetsComponentRoot(selector)) {
            assert.equal(forbidden.test(body), false, selector + ' must not override Standard Theme dimensions');
        }
    }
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

test('every calendar event has a deliberate visual family or its preserved legacy artwork', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    assert.ok(script.includes('const EVENT_ARTWORK = Object.freeze({'));
    const legacy = new Set(['christmas-day', 'sinhala-tamil-new-year']);
    for (const event of SPECIAL_DAYS) {
        if (legacy.has(event.id)) continue;
        assert.ok(script.includes("'" + event.id + "':") || script.includes(event.id + ':'), event.id + ' must have its own visual mapping');
    }
    assert.ok(script.includes('decorateEventHome(featured)'));
    assert.ok(script.includes('special-day-theme-layers.css'));
    assert.ok(script.includes('dataset.eventTheme'));
});

test('seasonal artwork assets are present, valid, and separate from page templates', () => {
    const assets = [
        'new-year/fairy-lights-ribbon.svg', 'new-year/radial-sparklines-backdrop.svg', 'new-year/corner-starburst-accent.svg',
        'thai-pongal/hero.webp', 'thai-pongal/pongal-pot.svg', 'thai-pongal/paddy-stalk.svg',
        'valentines-day/hero.webp', 'valentines-day/friendship-hands.svg', 'valentines-day/book-heart.svg',
        'womens-day/hero.webp', 'womens-day/parity-emblem.svg', 'womens-day/floral-corner.svg',
        'vesak/vesak-full-moon-backdrop.svg', 'vesak/atapattama-lantern.svg', 'vesak/lotus-accent-inline.svg',
        'poson/poson-mihintale-moon-backdrop.svg', 'poson/poson-atapattama-lantern.svg', 'poson/poson-dharmachakra-badge.svg',
        'ramadan/crescent-moon.svg', 'ramadan/ramadan-lantern.svg', 'ramadan/geometric-star.svg', 'ramadan/ramadan-campus-hero.webp',
        'maha-shivaratri/temple-arch.svg', 'maha-shivaratri/trishula.svg', 'maha-shivaratri/damaru.svg',
        'mens-day/hero.jpg', 'mens-day/growth-tree.svg', 'mens-day/community-hands.svg',
        'deepavali/hero.webp', 'deepavali/rangoli-mandala.svg', 'deepavali/diya.svg',
        'teachers-day/hero.webp', 'teachers-day/knowledge-rays.svg', 'teachers-day/teacher.svg'
    ];
    for (const asset of assets) {
        const bytes = readFileSync(new URL('../public/images/special-days/' + asset, import.meta.url));
        assert.ok(bytes.length > 100, asset + ' must be a real asset');
        if (asset.endsWith('.svg')) assert.ok(bytes.toString('utf8').includes('<svg'), asset + ' must contain an SVG root');
    }
});

test('the shared seasonal overlay cannot change Standard Theme component geometry or typography', () => {
    const css = readFileSync(new URL('../pages/css/special-day-theme-layers.css', import.meta.url), 'utf8');
    const protectedParts = ['.nav-container', '.logo', '.nav-links', '.home-shell', '.home-landing', '.home-hero-grid', '.home-hero-copy', '.home-hero-description', '.home-button', '.home-preview-card', '.home-preview-row', '.home-feature-card', '.home-start-card', '.site-footer'];
    for (const selector of protectedParts) assert.equal(css.includes(selector), false, selector + ' must remain owned by the Standard Theme');
    const hasThemeTokenOverride = css.split('\n').some(line => line.trim().startsWith('--t-'));
    assert.equal(hasThemeTokenOverride, false, 'event styles read, never redefine, user theme tokens');
    assert.ok(css.includes('pointer-events: none'));
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
    assert.ok(css.includes('festive-effects-off'));
});

test('special-day effects remain isolated from staff workspaces and birthday data', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    const birthday = readFileSync(new URL('../pages/js/birthday.js', import.meta.url), 'utf8');
    assert.ok(script.includes("document.body.classList.contains('public-home-page')"));
    assert.equal(script.includes('/api/birthday'), false);
    assert.equal(script.includes('birthday-card'), false);
    const staffStart = server.indexOf('const staffScripts = `');
    const htmlStart = server.indexOf('const html = withFavicon');
    assert.ok(staffStart >= 0 && htmlStart > staffStart);
    assert.equal(server.slice(staffStart, htmlStart).includes('special-day-effects.js'), false);
    assert.ok(birthday.includes("fetch('/api/birthday'"));
});

test('Every Admin theme preview is guarded and does not update the public calendar', async () => {
    const routes = [];
    const originalUsername = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'admin';
    const store = {
        getSession: async token => token === 'valid-preview-session' ? 'admin' : null,
        getSystemSettings: async () => ({ specialDaySchedule: { avuruduDisabledEffects: ['raban', 'glow'] } })
    };
    const app = {
        locals: { portalStore: store, runtimeMonitor: { recordError() {} } },
        get(path, handler) { routes.push({ path, handler }); },
        post() {}
    };
    registerAdminApi(app);
    const previewRoute = routes.find(route => route.path === '/team/admin/api/special-day-preview');
    assert.ok(previewRoute);

    const response = {
        headers: {}, statusCode: 200, body: null,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
        status(value) { this.statusCode = value; return this; },
        json(value) { this.body = value; return this; }
    };
    await previewRoute.handler({ headers: { cookie: 'adminSessionToken=invalid' }, query: { event: 'sinhala-tamil-new-year' }, path: previewRoute.path }, response);
    assert.equal(response.statusCode, 401);
    assert.equal(response.headers['cache-control'], 'no-store');

    response.statusCode = 200;
    response.body = null;
    await previewRoute.handler({ headers: { cookie: 'adminSessionToken=valid-preview-session' }, query: { event: 'sinhala-tamil-new-year' }, path: previewRoute.path }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.preview, true);
    assert.deepEqual(ids(response.body.events), ['sinhala-tamil-new-year']);
    assert.ok(!response.body.events[0].effects.includes('raban'));
    assert.ok(!response.body.events[0].effects.includes('glow'));
    assert.equal(response.headers['cache-control'], 'no-store');
    await previewRoute.handler({ headers: { cookie: 'adminSessionToken=valid-preview-session' }, query: { event: 'sinhala-tamil-new-year', all: '1' }, path: previewRoute.path }, response);
    assert.deepEqual(response.body.events[0].effects, AVURUDU_EFFECTS.map(effect => effect.id));

    for (const event of SPECIAL_DAYS.filter(event => event.id !== 'sinhala-tamil-new-year')) {
        response.statusCode = 200;
        response.body = null;
        await previewRoute.handler({ headers: { cookie: 'adminSessionToken=valid-preview-session' }, query: { event: event.id, all: '1' }, path: previewRoute.path }, response);
        assert.equal(response.statusCode, 200, event.id);
        assert.equal(response.body.preview, true);
        assert.deepEqual(ids(response.body.events), [event.id]);
        assert.equal(response.body.events[0].effects, undefined);
        assert.equal(response.headers['cache-control'], 'no-store');
    }

    response.statusCode = 200;
    response.body = null;
    await previewRoute.handler({ headers: { cookie: 'adminSessionToken=valid-preview-session' }, query: { event: 'not-an-event' }, path: previewRoute.path }, response);
    assert.equal(response.statusCode, 400);
    if (originalUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = originalUsername;
});

test('Admin preview control is visible only on the protected Special-day Admin page', () => {
    const page = readFileSync(new URL('../pages/team/admin/special-days.jsx', import.meta.url), 'utf8');
    const api = readFileSync(new URL('../api/admin.js', import.meta.url), 'utf8');
    const registry = readFileSync(new URL('../api/registry.js', import.meta.url), 'utf8');
    assert.ok(page.includes('Preview Avurudu on live site'));
    assert.ok(page.includes('sd-admin-event-preview'));
    assert.ok(page.includes('ullmsThemePreview=sinhala-tamil-new-year'));
    assert.ok(api.includes("adminMay(req, store, 'admin.settings.manage')"));
    assert.ok(registry.includes("path: '/team/admin/api/special-day-preview', access: 'admin'"));
});

test('Avurudu validated decoration settings retain calendar dates and default to all approved effects', () => {
    const all = AVURUDU_EFFECTS.map(effect => effect.id);
    assert.deepEqual(avuruduEnabledEffects({}), all);
    const schedule = normalizeSpecialDaySchedule({
        avuruduDisabledEffects: ['raban', 'glow', 'raban', 'invalid', 123],
        2027: { 'sinhala-tamil-new-year': '2027-04-15' }
    });
    assert.deepEqual(schedule.avuruduDisabledEffects, ['raban', 'glow']);
    assert.equal(schedule[2027]['sinhala-tamil-new-year'], '2027-04-15');
    assert.deepEqual(getSpecialDaysForDate(schedule, '2027-04-14'), []);
    assert.deepEqual(getSpecialDaysForDate(schedule, '2027-04-15')[0].effects, all.filter(id => !['raban', 'glow'].includes(id)));
    assert.equal(getSpecialDaysForDate(schedule, '2027-01-01')[0].effects, undefined);
    assert.deepEqual(avuruduEnabledEffects({ avuruduDisabledEffects: all }), []);
});

test('shared seasonal motion stays in existing upper padding and Poya artwork is calm and visible', () => {
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../pages/css/special-day-theme-layers.css', import.meta.url), 'utf8');
    const shared = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');
    assert.match(script, /POYA_EVENTS = new Set\(\['vesak', 'poson', 'asala'\]\)/);
    assert.match(script, /POYA_EVENTS\.has\(event\.id\)\) return;/);
    assert.match(script, /landing\.prepend\(mark\(strip\)\)/);
    assert.match(script, /host\.append\(mark\(field\)\)/);
    assert.match(script, /index < 6/);
    assert.match(css, /special-day-top-art \{[^}]+height: 64px/);
    assert.match(css, /special-day-top-art \{ height: 48px; \}/);
    assert.match(css, /special-day-top-art \{ height: 40px; \}/);
    assert.match(css, /special-day-top-ornament--moon \{[^}]+object-position: center top/);
    assert.match(css, /special-day-particle-field \{\s*position: absolute/);
    assert.match(css, /avurudu-document-hidden .special-day-particle \{ animation-play-state: paused !important; \}/);
    assert.match(shared, /avurudu-document-hidden \[data-special-day-deco\] \* \{\s*animation-play-state: paused !important;/);
    assert.match(script, /previewData.events\[0\]\?\.id !== previewEvent/);
    assert.match(script, /if \(previewRequested\) return;/);
});

test('premium New Year and Poya editions use local artwork and preserve Standard geometry', () => {
    const css = readFileSync(new URL('../pages/css/special-day-occasion-premium.css', import.meta.url), 'utf8');
    const script = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
    assert.match(script, /PREMIUM_OCCASIONS = new Set\(\['new-year', 'vesak', 'poson', 'asala'\]\)/);
    assert.match(script, /!isChristmas && !isAvurudu && PREMIUM_OCCASIONS.has/);
    assert.match(script, /delete root.dataset.occasionPremium/);
    assert.match(script, /if \(premiumReady\) root.dataset.occasionPremium = featured.id/);
    assert.match(script, /matchingLanterns/);
    assert.match(css, /data-theme="dark"/);
    for (const asset of ['new-year/midnight-fireworks.webp', 'poson/mihintale-night.webp', 'esala/perahera-night.webp']) {
        const bytes = readFileSync(new URL('../public/images/special-days/' + asset, import.meta.url));
        assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
        assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
        assert.ok(bytes.length < 200_000, asset + ' must be lightweight');
        assert.ok(css.includes(asset));
    }
    for (const [selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (selector.includes('.home-') && !selector.includes('special-day-')) {
            assert.doesNotMatch(body, /(?:^|;)\s*(?:font-size|font-family|width|height|min-width|max-width|min-height|max-height|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap|grid-template(?:-[a-z]+)?|display)\s*:/i, selector);
        }
    }
    assert.doesNotMatch(css, /--t-[a-z-]+\s*:/);
    const shared = readFileSync(new URL('../pages/css/special-day-theme-layers.css', import.meta.url), 'utf8');
    assert.match(script, /sd-new-year-fireworks/);
    assert.match(script, /\[28, 50, 72\]/);
    assert.match(shared, /sd-new-year-rocket-rise/);
    assert.match(shared, /sd-new-year-rocket-burst/);
    assert.match(shared, /sd-new-year-ribbon-drift/);
    assert.match(shared, /festive-effects-off[^}]*sd-new-year-rocket/s);
    assert.match(shared, /avurudu-document-hidden[^}]*sd-new-year-rocket/s);
    assert.match(css, /prefers-reduced-motion:reduce/);
});
