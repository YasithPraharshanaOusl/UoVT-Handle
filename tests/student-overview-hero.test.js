import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('pages/css/dashboard-calm.css');
const svg = read('public/images/special-days/christmas/overview-winter.svg');
const runtime = read('pages/js/overview-hero.js');
const palette = read('pages/css/special-day-effects.css');
const publicSvg = read('public/images/special-days/christmas/christmas-hero.svg');
const bell = read('pages/css/account-bell.css');
const banners = read('pages/css/banners.css');

test('Overview retains its permanent layout; all existing student and public heroes share the artwork loader', () => {
    assert.match(css, /html body:not\(\.is-tv-focus\) #dashboard\.portal-content > \.account-hero \{[^}]*align-items: center;[^}]*min-height: 340px;[^}]*margin: 0 calc\(-1 \* var\(--overview-gutter\)\) 24px;[^}]*border-radius: 0;/);
    assert.match(css, /#dashboard \.account-hero \.dash-quick-bar \{[^}]*justify-content: center;/);
    assert.match(css, /#dashboard\.portal-content > :not\(\.account-hero, \.account-bell, \.student-tools-bar\)/);
    const page = read('pages/account.jsx');
    assert.equal((page.match(/\/js\/overview-hero\.js/g) || []).length, 3);
    assert.match(page, /<script src="\/js\/dashboard\.js" defer><\/script><script src="\/js\/overview-hero\.js" defer>/);
    assert.match(page, /<script src="\/js\/library\.js" defer><\/script><script src="\/js\/overview-hero\.js" defer>/);
    assert.match(read('lib/public-resources.js'), /overview-hero\.js/);
    for (const page of ['about', 'services', 'contact']) assert.match(read('pages/' + page + '.jsx'), /overview-hero\.js/);
    assert.match(read('pages/css/account-bell.css'), /\.portal-content:is\(#library, :has\(\.public-filters\)\)/);
});

test('every Winter SVG color is bound to a normal-theme token and only one picture is drawn', () => {
    const variables = new Set([...svg.matchAll(/var\((--wm-[\w-]+)/g)].map(match => match[1]));
    assert.equal(variables.size, 33);
    for (const variable of variables) {
        const declaration = palette.match(new RegExp(variable + ': ([^;]+);'));
        assert.ok(declaration, variable);
        assert.match(declaration[1], /var\(--t-/);
    }
    assert.match(svg, /viewBox="0 0 1600 420"/);
    assert.equal((svg.match(/class="wm-layer-moon"/g) || []).length, 1);
    assert.match(css, /html\[data-student-hero-event="christmas-day"\] #dashboard\.portal-content > \.account-hero::before \{\s*background-image: none;/);
    const publicVariables = new Set([...publicSvg.matchAll(/var\((--wmc-[\w-]+)/g)].map(match => match[1]));
    assert.equal(publicVariables.size, 33);
    for (const variable of publicVariables) {
        const declaration = palette.match(new RegExp(variable + ': var\\((--wm-[\\w-]+)\\);'));
        assert.ok(declaration, variable);
        assert.ok(variables.has(declaration[1]), variable);
    }
    assert.doesNotMatch(bell, /christmas-hero2\.svg/);
    assert.doesNotMatch(banners, /christmas-hero\.svg/);
    assert.doesNotMatch(palette, /christmas-hero\.svg/);
    assert.match(bell, /account-hero::before \{ background-image: none; \}/);
    assert.match(bell, /html body:not\(\.is-tv-focus\) \.portal-content:is\(#library, :has\(\.public-filters\)\) > \.account-hero \{[^}]*min-height: 340px;/);
    assert.match(bell, /html body:not\(\.is-tv-focus\) \.portal-content:is\(#library, :has\(\.public-filters\)\) \.public-filters \{[^}]*margin-top: -64px;/);
    assert.equal(bell.split('\n').filter(line => line.includes('data-student-hero-event')).length, 1);
    assert.match(bell, /margin-top: -64px;/);
    assert.match(runtime, /image\/svg\+xml/);
    assert.match(runtime, /document\.importNode\(template, true\)/);
});

test('overview artwork only fetches for Christmas, caches it, and removes it when the event changes', async () => {
    let observer, requests = 0, mounted = 0, resolveFetch;
    const root = { dataset: {} };
    const svgNode = { localName: 'svg', namespaceURI: 'http://www.w3.org/2000/svg', attributes: [], querySelectorAll: () => [], setAttribute() {} };
    const hero = { prepend(node) { node.isConnected = true; node.parentNode = this; mounted++; } };
    class MutationObserver { constructor(callback) { observer = callback; } observe(_, config) { assert.deepEqual([...config.attributeFilter], ['data-student-hero-event']); } }
    class DOMParser { parseFromString() { return { documentElement: svgNode }; } }
    vm.runInNewContext(runtime, {
        document: { documentElement: root, querySelector: () => hero, importNode: () => ({ isConnected: false, remove() { this.isConnected = false; mounted--; } }) },
        location: { pathname: '/account' }, MutationObserver, DOMParser, fetch: () => { requests++; return new Promise(resolve => { resolveFetch = resolve; }); }, encodeURIComponent
    });
    const tick = () => new Promise(resolve => setImmediate(resolve));
    assert.equal(requests, 0);
    root.dataset.studentHeroEvent = 'christmas-day'; observer();
    assert.equal(requests, 1);
    delete root.dataset.studentHeroEvent; observer();
    resolveFetch({ ok: true, text: async () => '<svg/>' }); await tick();
    assert.equal(mounted, 0);
    root.dataset.studentHeroEvent = 'christmas-day'; observer();
    assert.equal(mounted, 1); assert.equal(requests, 1);
    observer(); assert.equal(mounted, 1);
    root.dataset.studentHeroEvent = 'vesak'; observer();
    assert.equal(mounted, 0);
});

test('public heroes wait for API content and mount the existing local public SVG exactly once', async () => {
    let observer, ready, currentHero = null, requested = [], mounted = 0;
    const root = { dataset: { studentHeroEvent: 'christmas-day' } };
    const svgNode = { localName: 'svg', namespaceURI: 'http://www.w3.org/2000/svg', attributes: [], querySelectorAll: () => [], setAttribute() {} };
    const makeHero = () => ({ prepend(node) { node.parentNode = this; node.isConnected = true; mounted++; } });
    class MutationObserver { constructor(callback) { observer = callback; } observe() {} }
    class DOMParser { parseFromString() { return { documentElement: svgNode }; } }
    vm.runInNewContext(runtime, {
        document: { documentElement: root, querySelector: () => currentHero, addEventListener(event, fn) { assert.equal(event, 'site-main-ready'); ready = fn; }, importNode: () => ({ isConnected: false, remove() { this.isConnected = false; mounted--; } }) },
        location: { pathname: '/services' }, MutationObserver, DOMParser, encodeURIComponent,
        fetch: async url => { requested.push(url); return { ok: true, text: async () => '<svg/>' }; }
    });
    assert.equal(requested.length, 0);
    currentHero = makeHero(); ready(); await new Promise(resolve => setImmediate(resolve));
    assert.match(requested[0], /christmas-hero\.svg\?/);
    assert.equal(mounted, 1);
    ready(); observer(); assert.equal(mounted, 1); assert.equal(requested.length, 1);
    currentHero = makeHero(); ready(); assert.equal(mounted, 1); assert.equal(requested.length, 1);
    delete root.dataset.studentHeroEvent; observer(); assert.equal(mounted, 0);
});

test('profile settings use the same seasonal artwork system and keep one profile form', () => {
    const page = read('pages/account.jsx');
    const settings = page.slice(page.indexOf('function renderSettingsPage('), page.indexOf('async function handleVerifyEmail'));
    const profile = settings.slice(settings.indexOf('id="settings-panel-profile"'), settings.indexOf('id="settings-panel-security"'));
    assert.match(profile, /class="settings-profile-hero"/);
    assert.match(profile, /class="settings-fieldset settings-personal"/);
    assert.match(profile, /class="settings-fieldset settings-university"/);
    assert.match(profile, /class="settings-fieldset settings-contact"/);
    assert.equal((profile.match(/<form action="\/account\/settings" method="POST">/g) || []).length, 1);
    for (const name of ['displayName','universityIndexNo','universityId','facultyId','departmentId','currentSemester','gender','dateOfBirth','telephone']) assert.ok(profile.includes('name="' + name + '"'), name);
    assert.match(profile, /name="section" value="profile"/);
    assert.match(profile, /<button type="submit">Save details<\/button>/);
    assert.match(runtime, /\.settings-content \.settings-profile-hero/);
    const style = read('pages/css/settings-tabs.css');
    assert.match(style, /#settings-panel-profile > form \{ display: grid;/);
    assert.match(style, /html body \.main-layout\.settings-layout \{ background:var\(--t-bg\); \}/);
    assert.match(style, /\.settings-content\.portal-content \{[^}]*background:transparent;/);
    assert.match(style, /background: var\(--student-hero-art, none\)/);
    assert.match(style, /settings-profile-hero::before \{ background-image: none; \}/);
});

test('security and account controls are grouped without merging independent protected actions', () => {
    const page = read('pages/account.jsx');
    const security = page.slice(page.indexOf('id="settings-panel-security"'), page.indexOf('id="settings-panel-danger"'));
    assert.match(security, /class="signup-grid settings-security-grid"/);
    assert.match(security, /name="section" value="password"/);
    assert.match(security, /renderRecoveryEmailForm/);
    assert.match(security, /name="section" value="logout-other-devices"/);
    const danger = page.slice(page.indexOf('id="settings-panel-danger"'), page.indexOf('const settingsTabs'));
    assert.match(danger, /class="settings-fieldset danger-fieldset signup-grid"/);
    for (const action of ['deactivate','delete']) assert.ok(danger.includes('name="section" value="' + action + '"'));
    assert.match(danger, /name="confirmText"/);
    assert.match(danger, /onsubmit="return confirm\(/);
    const recovery = read('lib/recovery-email.js');
    assert.match(recovery, /name="section" value="recovery"/);
    assert.match(recovery, /name="currentPassword"[^>]*required/);
});
