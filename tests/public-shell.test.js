import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('pages/css/public-shell.css');

async function renderComponent(name) {
    const source = read('component/' + name + '.comp.jsx');
    const module = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    // Match the page renderer's second template-literal expansion before executing the menu script.
    return new Function('return `' + module.default() + '`')();
}

function mockElement(initial = {}) {
    const attrs = new Map(Object.entries(initial)), listeners = new Map(), classes = new Set();
    return {
        getAttribute: key => attrs.get(key) ?? null,
        setAttribute: (key, value) => attrs.set(key, value),
        removeAttribute: key => attrs.delete(key),
        classList: { contains: x => classes.has(x), remove: x => classes.delete(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x) },
        addEventListener: (event, callback) => listeners.set(event, callback),
        fire: (event, info = {}) => listeners.get(event)?.(info),
        focus() { this.focused = true; }
    };
}

test('public shell keeps the five global destinations and all legal, support and staff footer links', async () => {
    const nav = await renderComponent('nav'), footer = await renderComponent('footer');
    assert.match(nav, /data-public-nav aria-label="Main navigation"/);
    assert.match(nav, /aria-controls="navLinks" aria-expanded="false"/);
    for (const href of ['/', '/about', '/services', '/contact', '/account']) assert.ok(nav.includes('href="' + href + '"'));
    for (const href of ['/privacy', '/terms', '/contact', '/status', '/team']) assert.ok(footer.includes('href="' + href + '"'));
    assert.match(footer, /aria-label="Footer navigation"/);
    assert.match(footer, /lang="si"/);
    for (const href of ['/', '/about', '/services', '/account']) assert.ok(footer.includes('href="' + href + '"'));
    assert.match(footer, /<strong>Explore<\/strong>/);
    assert.match(footer, /href="#top"/);
    assert.match(footer, /class="public-footer-developer"[^>]*>Developed by <strong>YP Creation Studio<\/strong>/);
    assert.match(nav, /class="public-account-arrow" aria-hidden="true"/);
    assert.doesNotMatch(nav, /href="\/account\/(?:login|signup)"/);
});

test('public menu marks the current section, opens, dismisses, and resets on viewport changes', async () => {
    const html = await renderComponent('nav');
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const nav = mockElement(), button = mockElement({ 'aria-expanded': 'false' }), links = mockElement();
    const destinations = ['/', '/about', '/services', '/contact', '/account'].map(href => mockElement({ href }));
    const document = mockElement(), window = mockElement(), mobile = mockElement();
    mobile.matches = true;
    document.querySelector = () => null;
    document.getElementById = id => ({ mobileMenu: button, navLinks: links })[id] ?? null;
    button.closest = () => nav;
    links.querySelectorAll = () => destinations;
    links.contains = target => destinations.includes(target);
    nav.contains = target => target === button || target === links || links.contains(target);
    window.location = { pathname: '/account/settings/' };
    window.matchMedia = query => { assert.equal(query, '(max-width: 900px)'); return mobile; };
    vm.runInNewContext(script, { document, window });
    assert.equal(destinations[4].getAttribute('aria-current'), 'location');
    assert.equal(destinations[0].getAttribute('aria-current'), null);
    assert.equal(nav.getAttribute('data-menu-ready'), '');
    button.fire('click');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.ok(links.classList.contains('active'));
    document.fire('keydown', { key: 'Escape', preventDefault() {} });
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(button.focused, true);
    assert.equal(links.classList.contains('active'), false);
    button.fire('click');
    document.fire('click', { target: {} });
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    button.fire('click');
    destinations[2].fire('click');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    button.fire('click');
    mobile.matches = false;
    mobile.fire('change');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    button.fire('click');
    window.fire('pageshow');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
});

test('shared chrome uses paired palettes, preserves header height and is not included in staff CSS', () => {
    assert.match(css, /--pub-nav-surface: var\(--t-surface\)/);
    assert.match(css, /--pub-footer-muted: var\(--t-muted\)/);
    assert.match(css, /\.nav-links \{[^}]*background: transparent/);
    assert.match(css, /@media \(max-width: 900px\)[\s\S]*?\.nav-links \{[^}]*background: var\(--pub-nav-surface\)/);
    assert.match(css, /--pub-nav-accent: var\(--st-navhover\)/);
    assert.match(css, /--pub-footer-surface: var\(--st-card\)/);
    assert.match(css, /\.nav-container \{[^}]*height: 76px/);
    assert.match(css, /@media \(max-width: 900px\)\s*\{[^}]*height: 68px/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(css, /:not\(\[data-menu-ready\]\) \.nav-links \{[^}]*display: flex/);
    assert.match(css, /padding-inline: 16px 84px/);
    assert.doesNotMatch(css, /#[\da-fA-F]{3,8}\b|!important/);
    const server = read('server.js');
    assert.match(server, /const publicShell = !staffPage && \(withFavicon\.includes\('data-public-nav'\) \|\| withFavicon\.includes\('data-public-footer'\)\)/);
    assert.match(server, /head \+ publicShell \+ '<\/head>'/);
});


test('executive navigation, footer and utility buttons preserve theme pairings and mobility', () => {
    assert.match(css, /--pub-cta-fill: var\(--t-accent\)/);
    assert.match(css, /--pub-cta-ink: var\(--t-on-accent\)/);
    assert.match(css, /\.public-footer-top/);
    assert.match(css, /\.site-preference-controls > \.support-bot-trigger \{[^}]*background: var\(--pub-tool-accent\)[^}]*color: var\(--pub-tool-ink\)/);
    assert.match(css, /\.floating-tool-button \{[^}]*width: 52px[^}]*height: 52px/);
    assert.match(css, /\.floating-tool-button \{[^}]*width: 46px[^}]*height: 46px/);
    assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
    assert.match(css, /content: attr\(aria-label\)/);
});


test('native mobile sheet reuses the links, locks the page, dismisses and restores focus', async () => {
    const html = await renderComponent('nav');
    assert.match(html, /<dialog class="public-mobile-sheet" id="publicMobileSheet" aria-labelledby="publicMobileSheetTitle">/);
    assert.match(html, /id="publicSheetClose" type="button" aria-label="Close menu"/);
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const nav = mockElement(), button = mockElement({ 'aria-expanded': 'false' }), links = mockElement();
    const sheet = mockElement(), closeButton = mockElement(), grip = mockElement(), root = mockElement();
    const container = { insertBefore: child => { child.parentNode = container; } };
    links.parentNode = container;
    links.nextSibling = null;
    sheet.open = false;
    sheet.appendChild = child => { child.parentNode = sheet; };
    sheet.showModal = () => { sheet.open = true; };
    sheet.close = () => { sheet.open = false; sheet.fire('close'); };
    sheet.style = { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } };
    sheet.getBoundingClientRect = () => ({ left: 0, right: 390, top: 390, bottom: 844 });
    const destinations = ['/', '/about', '/services', '/contact', '/account'].map(href => mockElement({ href }));
    const document = mockElement(), window = mockElement(), mobile = mockElement();
    mobile.matches = true;
    document.documentElement = root;
    document.querySelector = () => null;
    document.getElementById = id => ({ mobileMenu: button, navLinks: links, publicMobileSheet: sheet, publicSheetClose: closeButton, publicSheetGrip: grip })[id] ?? null;
    button.closest = () => nav;
    links.querySelectorAll = () => destinations;
    links.contains = target => destinations.includes(target);
    nav.contains = target => [button, links, sheet, closeButton, grip, ...destinations].includes(target);
    window.location = { pathname: '/' };
    window.matchMedia = () => mobile;
    vm.runInNewContext(script, { document, window });
    assert.equal(button.getAttribute('aria-haspopup'), 'dialog');
    assert.equal(button.getAttribute('aria-controls'), 'publicMobileSheet');
    const open = () => {
        button.fire('click');
        assert.equal(sheet.open, true);
        assert.equal(links.parentNode, sheet);
        assert.equal(root.getAttribute('data-public-menu-open'), '');
        assert.equal(button.getAttribute('aria-expanded'), 'true');
        assert.equal(closeButton.focused, true);
    };
    const closed = () => {
        assert.equal(sheet.open, false);
        assert.equal(links.parentNode, container);
        assert.equal(root.getAttribute('data-public-menu-open'), null);
        assert.equal(button.getAttribute('aria-expanded'), 'false');
    };
    open();
    sheet.fire('click', { target: sheet, clientX: 100, clientY: 500 }); // inside padding
    assert.equal(sheet.open, true);
    sheet.fire('click', { target: sheet, clientX: 100, clientY: 100 }); // backdrop
    closed();
    assert.equal(button.focused, true);
    open();
    closeButton.fire('click');
    closed();
    open();
    sheet.fire('cancel', { preventDefault() {} });
    closed();
    open();
    grip.fire('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientY: 400 });
    grip.fire('pointermove', { pointerId: 1, clientY: 480 });
    assert.equal(sheet.style['--public-sheet-drag'], '80px');
    grip.fire('pointerup', { type: 'pointerup', pointerId: 1, clientY: 480 });
    closed();
    open();
    grip.fire('pointerdown', { button: 0, isPrimary: true, pointerId: 2, clientY: 400 });
    grip.fire('pointercancel', { type: 'pointercancel', pointerId: 2 });
    assert.equal(sheet.open, true);
    assert.equal(sheet.style['--public-sheet-drag'], undefined);
    destinations[1].fire('click');
    closed();
    open();
    document.activeElement = closeButton;
    mobile.matches = false;
    mobile.fire('change');
    closed();
    assert.equal(destinations[0].focused, true);
    button.fire('click'); // no modal on desktop
    closed();
    mobile.matches = true;
    open();
    window.fire('pageshow');
    closed();
    sheet.showModal = () => { throw Error('unsupported'); };
    button.fire('click');
    assert.equal(sheet.open, false);
    assert.equal(links.parentNode, container);
    assert.equal(links.classList.contains('active'), true);
    assert.equal(button.getAttribute('aria-controls'), 'navLinks');
    assert.equal(button.getAttribute('aria-haspopup'), null);
    document.fire('keydown', { key: 'Escape', preventDefault() {} });
    closed();
});

test('mobile sheet has viewport-safe scrolling, motion preferences and hidden floating controls', () => {
    assert.match(css, /\.public-nav-icon \{ display: none; \}/);
    assert.match(css, /\.public-mobile-sheet\[open\] \{[^}]*position: fixed[^}]*max-height: calc\(100dvh[^}]*safe-area-inset-bottom/);
    assert.match(css, /html\[data-public-menu-open\] \.site-preference-controls \{[^}]*visibility: hidden[^}]*pointer-events: none/);
    assert.match(css, /html\[data-public-menu-open\][^}]*overflow: hidden/);
    assert.match(css, /\.public-mobile-sheet::backdrop \{[^}]*background: var\(--t-overlay\)/);
    assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?\.public-mobile-sheet::backdrop \{ animation: none/);
});
