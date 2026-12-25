import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('pages/css/dashboard-calm.css');
const svg = read('public/images/special-days/christmas/overview-winter.svg');
const runtime = read('pages/js/overview-hero.js');

test('Overview has a permanent full-bleed centered hero and the other routes are not targeted', () => {
    assert.match(css, /html body:not\(\.is-tv-focus\) #dashboard\.portal-content > \.account-hero \{[^}]*align-items: center;[^}]*min-height: 340px;[^}]*margin: 0 calc\(-1 \* var\(--overview-gutter\)\) 24px;[^}]*border-radius: 0;/);
    assert.match(css, /#dashboard \.account-hero \.dash-quick-bar \{[^}]*justify-content: center;/);
    assert.match(css, /#dashboard\.portal-content > :not\(\.account-hero, \.account-bell, \.student-tools-bar\)/);
    const page = read('pages/account.jsx');
    assert.equal((page.match(/\/js\/overview-hero\.js/g) || []).length, 1);
    assert.match(page, /<script src="\/js\/dashboard\.js" defer><\/script><script src="\/js\/overview-hero\.js" defer>/);
    assert.doesNotMatch(read('lib/public-resources.js'), /overview-hero\.js/);
    assert.match(read('pages/css/account-bell.css'), /\.portal-content:is\(#library, :has\(\.public-filters\)\)/);
});

test('every Winter SVG color is bound to a normal-theme token and only one picture is drawn', () => {
    const variables = new Set([...svg.matchAll(/var\((--wm-[\w-]+)/g)].map(match => match[1]));
    assert.equal(variables.size, 33);
    for (const variable of variables) {
        const declaration = css.match(new RegExp(variable + ': ([^;]+);'));
        assert.ok(declaration, variable);
        assert.match(declaration[1], /var\(--t-/);
    }
    assert.match(svg, /viewBox="0 0 1600 420"/);
    assert.equal((svg.match(/class="wm-layer-moon"/g) || []).length, 1);
    assert.match(css, /html\[data-student-hero-event="christmas-day"\] #dashboard\.portal-content > \.account-hero::before \{\s*background-image: none;/);
    assert.match(runtime, /image\/svg\+xml/);
    assert.match(runtime, /document\.importNode\(template, true\)/);
});

test('overview artwork only fetches for Christmas, caches it, and removes it when the event changes', async () => {
    let observer, requests = 0, mounted = 0, resolveFetch;
    const root = { dataset: {} };
    const svgNode = { localName: 'svg', namespaceURI: 'http://www.w3.org/2000/svg', attributes: [], querySelectorAll: () => [], setAttribute() {} };
    const hero = { prepend(node) { node.isConnected = true; mounted++; } };
    class MutationObserver { constructor(callback) { observer = callback; } observe(_, config) { assert.deepEqual([...config.attributeFilter], ['data-student-hero-event']); } }
    class DOMParser { parseFromString() { return { documentElement: svgNode }; } }
    vm.runInNewContext(runtime, {
        document: { documentElement: root, querySelector: () => hero, importNode: () => ({ isConnected: false, remove() { this.isConnected = false; mounted--; } }) },
        MutationObserver, DOMParser, fetch: () => { requests++; return new Promise(resolve => { resolveFetch = resolve; }); }, encodeURIComponent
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
