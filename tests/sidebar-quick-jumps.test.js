import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const source = read('pages/js/portal-sidebar-jumps.js');
function element() {
    const attributes = new Map(), classes = new Set(), handlers = new Map();
    return {
        attributes, classes, handlers, children: [], dataset: {}, hidden: false,
        append(...children) { this.children.push(...children); },
        setAttribute(key, value) { attributes.set(key, value); },
        removeAttribute(key) { attributes.delete(key); },
        addEventListener(type, handler) { handlers.set(type, handler); },
        classList: { toggle(key, value) { if (value) classes.add(key); else classes.delete(key); }, add(key) { classes.add(key); }, contains(key) { return classes.has(key); } }
    };
}
test('quick jumps are loaded after the menu on every student sidebar route and not on pages without it', () => {
    const script = '<script src="/js/portal-menu.js" defer></script><script src="/js/portal-sidebar-jumps.js" defer></script>';
    assert.equal(read('pages/account.jsx').split(script).length - 1, 3);
    assert.ok(read('lib/public-resources.js').includes(script));
    assert.doesNotThrow(() => vm.runInNewContext(source, { document: { querySelector: () => null } }));
});
test('quick jump rail creates accessible navigation and scrolls without animation when reduced motion is requested', () => {
    const shell = element(), scroller = element(), rail = element(), library = element();
    Object.assign(scroller, { id: 'sidebarFold', scrollHeight: 1000, clientHeight: 300, scrollTop: 0, getBoundingClientRect: () => ({ top: 0 }), scrollTo(options) { this.lastScroll = options; } });
    Object.assign(rail, { contains: () => false });
    const target = (top) => ({ offsetParent: {}, getClientRects: () => [{}], getBoundingClientRect: () => ({ top }) });
    const overview = target(30), board = target(600);
    library.open = false;
    shell.querySelector = selector => ({ '.sidebar-fold': scroller, '.sidebar-dot-rail': rail, '.sidebar-library': library, '.sidebar-nav-zone > ul a': overview, '#menuPins': board })[selector] || null;
    const frames = [];
    vm.runInNewContext(source, {
        document: { querySelector: () => shell, createElement: element },
        window: { addEventListener() {} }, matchMedia: () => ({ matches: true }),
        requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
        setTimeout: () => 1, clearTimeout() {}, performance: { now: () => 0 }
    });
    frames.shift()();
    assert.equal(rail.children.length, 6);
    assert.equal(rail.children[0].attributes.get('aria-current'), 'location');
    assert.equal(rail.children[0].attributes.get('aria-controls'), 'sidebarFold');
    assert.equal(rail.children[4].attributes.get('aria-label'), 'Jump to Pin Board');
    assert.equal(rail.children[1].hidden, true, 'closed library categories cannot receive quick jumps');
    rail.children[4].handlers.get('click')();
    assert.equal(scroller.lastScroll.top, 584);
    assert.equal(scroller.lastScroll.behavior, 'auto');
});
