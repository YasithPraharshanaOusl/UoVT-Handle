import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../pages/js/special-day-effects.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../pages/css/special-day-effects.css', import.meta.url), 'utf8');

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.className = '';
        this.children = [];
        this.attributes = {};
        this.style = { setProperty() {} };
        this.dataset = {};
        this.handlers = {};
        this.classList = {
            contains: name => this.className.split(' ').includes(name),
            add: name => { if (!this.classList.contains(name)) this.className += ' ' + name; },
            remove: name => { this.className = this.className.split(' ').filter(item => item !== name).join(' '); },
            toggle: (name, force) => {
                const has = this.classList.contains(name);
                if (force === has) return has;
                this.className = has ? this.className.split(' ').filter(item => item !== name).join(' ') : this.className + ' ' + name;
                return !has;
            }
        };
        if (tag === 'template') this.content = { firstElementChild: new Element('svg') };
    }
    append(...nodes) { for (const node of nodes) node.parentElement = this; this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, handler) { this.handlers[name] = handler; }
    dispatchEvent(event) { this.handlers[event.type]?.(event); }
    remove() {
        if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this);
        this.parentElement = null;
    }
    querySelector(selector) { return find(this, selector.slice(1)) || null; }
}
const find = (node, cls) => node.classList.contains(cls) ? node : node.children.map(child => find(child, cls)).find(Boolean);

function setup(hidden = false) {
    let intervals = 0;
    const root = new Element('html');
    const storage = new Map();
    const context = {
        document: { documentElement: root, body: new Element('body'), createElement: tag => new Element(tag), addEventListener() {}, visibilityState: hidden ? 'hidden' : 'visible' },
        window: { location: { search: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, dispatchEvent() {} },
        URLSearchParams, Intl, Date, CustomEvent: class {}, Event: class { constructor(type) { this.type = type; } },
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        setInterval: () => ++intervals,
        clearInterval() {}
    };
    // Test the real builder without fetching calendars or opening a browser.
    const startup = '\n    refreshCalendar();\n    document.addEventListener';
    assert.ok(js.includes(startup));
    vm.runInNewContext(js.slice(0, js.indexOf(startup)) + '\n globalThis.build = buildBanner;\n})();', context);
    return { ...context, root, intervalCount: () => intervals };
}
const occasion = (id, extra = {}) => ({ id, label: id, message: 'Wishing you peace.', icon: '*', ...extra });

test('all fourteen occasions use a common mark, greeting and accessible animation control', () => {
    const app = setup();
    for (const id of ['new-year','thai-pongal','valentines-day','maha-shivaratri','womens-day','sinhala-tamil-new-year','vesak','poson','asala','teachers-day','deepavali','mens-day','christmas-day','ramadan']) {
        const event = occasion(id);
        const banner = app.build([event], event, id === 'christmas-day', id === 'sinhala-tamil-new-year');
        const inner = find(banner, 'special-day-banner__inner');
        assert.deepEqual(inner.children.map(el => el.className), ['special-day-mark','special-day-copy','christmas-fx-toggle']);
        assert.equal(banner.tagName, 'section');
        assert.ok(banner.attributes['aria-label']);
        assert.ok(find(banner, 'special-day-title').textContent);
        assert.equal(find(banner, 'christmas-fx-toggle').attributes['aria-label'], 'Pause festive animations');
    }
});

test('Christmas retains sleigh, sparkles, localized snowfall and garlands; pause persists', () => {
    const app = setup();
    const event = occasion('christmas-day');
    const banner = app.build([event], event, true, false);
    assert.ok(find(banner, 'christmas-sleigh-flight'));
    assert.equal(find(banner, 'christmas-ribbon-snow').children.length, 8);
    assert.ok(find(banner, 'christmas-sparkles'));
    const button = find(banner, 'christmas-fx-toggle');
    button.handlers.click();
    assert.equal(button.attributes['aria-pressed'], 'true');
    assert.equal(app.localStorage.getItem('ullms-festive-effects'), 'off');
    button.handlers.click();
    assert.equal(button.attributes['aria-pressed'], 'false');
});

test('New Year countdown also works with overlapping Christmas and initializes when hidden', () => {
    const app = setup(true);
    const christmas = occasion('christmas-day');
    const ny = occasion('new-year', { countdownAt: Date.now() + 7200000 });
    const banner = app.build([christmas, ny], christmas, true, false);
    assert.ok(find(banner, 'special-day-banner__inner').classList.contains('has-countdown'));
    const timer = find(banner, 'special-day-countdown');
    assert.equal(timer.attributes.role, 'timer');
    assert.match(timer.textContent, /\d\d:\d\d:\d\d/);
    assert.equal(app.intervalCount(), 2); // the countdown and the year-progress refresh
});

test('expired countdown welcomes the new year without a repeating timer', () => {
    const app = setup();
    const event = occasion('new-year', { countdownAt: Date.now() - 1000 });
    const banner = app.build([event], event, false, false);
    assert.match(find(banner, 'special-day-title').textContent, /^Happy New Year \d{4}$/);
    assert.equal(find(banner, 'special-day-message').textContent, 'May the year ahead bring new ideas, steady progress and success.');
    assert.equal(find(banner, 'special-day-countdown'), undefined);
    assert.equal(find(banner, 'ny-year-progress'), undefined);
    assert.equal(app.intervalCount(), 0);
});

test('seasonal art stays bounded and control/countdown participate in responsive grid', () => {
    assert.match(css, /\.special-day-banner\{[^}]*overflow:hidden/);
    assert.match(css, /\.special-day-banner__inner\{[^}]*grid-template-columns:auto minmax\(0,1fr\) auto/);
    assert.match(css, /\.christmas-fx-toggle\{[^}]*position:static[^}]*min-width:44px/);
    assert.match(css, /\.christmas-scene\{[^}]*pointer-events:none/);
    assert.match(css, /@media\(max-width:768px\)[\s\S]*\.special-day-banner__inner\.has-countdown \.special-day-countdown\{[^}]*grid-row:2/);
    assert.match(css, /@media\(prefers-reduced-motion:reduce\)[\s\S]*\.christmas-ribbon-snow\{display:none\}/);
});
