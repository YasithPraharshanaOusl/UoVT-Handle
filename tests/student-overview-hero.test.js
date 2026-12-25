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

test('Overview retains its permanent layout; all six existing heroes share the artwork loader', () => {
    assert.match(css, /html body:not\(\.is-tv-focus\) #dashboard\.portal-content > \.account-hero \{[^}]*align-items: center;[^}]*min-height: 340px;[^}]*margin: 0 calc\(-1 \* var\(--overview-gutter\)\) 24px;[^}]*border-radius: 0;/);
    assert.match(css, /#dashboard \.account-hero \.dash-quick-bar \{[^}]*justify-content: center;/);
    assert.match(css, /#dashboard\.portal-content > :not\(\.account-hero, \.account-bell, \.student-tools-bar\)/);
    const page = read('pages/account.jsx');
    assert.equal((page.match(/\/js\/overview-hero\.js/g) || []).length, 2);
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
