// Tests for: LOAD-17 (Back and Forward return to the same place on a page that draws late).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function boot({ navigationType = 'back_forward', saved, pageHeight = 3000, viewport = 800, path = '/account/learn', search = '' } = {}) {
    const store = new Map(saved === undefined ? [] : [['ullms-scroll-v1:' + path + search, String(saved)]]);
    const scrolls = [];
    const win = {
        location: { pathname: path, search }, scrollY: 640, innerHeight: viewport,
        scrollTo: (x, y) => scrolls.push(y),
        addEventListener: (name, fn) => { (win.listeners[name] ||= []).push(fn); }, listeners: {}
    };
    const doc = { documentElement: { scrollHeight: pageHeight }, visibilityState: 'visible', addEventListener: (name, fn) => { (doc.listeners[name] ||= []).push(fn); }, listeners: {} };
    const sandbox = {
        window: win, document: doc, Number, String, Math, Boolean,
        sessionStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
        performance: { getEntriesByType: () => [{ type: navigationType }] }
    };
    vm.runInNewContext(read('pages/js/scroll-memory.js'), sandbox);
    return { win, doc, store, scrolls, setHeight: height => { doc.documentElement.scrollHeight = height; } };
}

test('the key is kept in sessionStorage with the "ullms-" prefix, so signing out removes it', () => {
    const script = read('pages/js/scroll-memory.js');
    assert.match(script, /'ullms-scroll-v1:'/);
    assert.ok(!/localStorage/.test(script));
});

test('the position is saved when the page is hidden or left', () => {
    const page = boot({});
    page.win.listeners.pagehide[0]();
    assert.equal(page.store.get('ullms-scroll-v1:/account/learn'), '640');
    page.win.scrollY = 120.6; page.doc.visibilityState = 'hidden';
    page.doc.listeners.visibilitychange[0]();
    assert.equal(page.store.get('ullms-scroll-v1:/account/learn'), '121');
    page.win.scrollY = 300; page.doc.visibilityState = 'visible';
    page.doc.listeners.visibilitychange[0]();
    assert.equal(page.store.get('ullms-scroll-v1:/account/learn'), '121', 'a visible page does not save');
});

test('Back: the saved position is restored once the page is tall enough', () => {
    const page = boot({ saved: 1500, pageHeight: 900 });
    page.win.ullmsScroll.restore();                   // content not drawn yet: go as far as possible, keep waiting
    assert.deepEqual(page.scrolls, [100]);
    page.setHeight(4000);
    page.win.ullmsScroll.restore();                   // content drawn: the real position
    assert.deepEqual(page.scrolls, [100, 1500]);
    page.win.ullmsScroll.restore();
    assert.equal(page.scrolls.length, 2, 'once reached, it never scrolls again');
});

test('a normal visit (link, reload or typed address) is never scrolled', () => {
    for (const navigationType of ['navigate', 'reload']) {
        const page = boot({ navigationType, saved: 900 });
        page.win.ullmsScroll.restore();
        assert.deepEqual(page.scrolls, [], navigationType);
    }
});

test('nothing saved, or a saved zero or a broken value: no scrolling', () => {
    for (const saved of [undefined, 0, 'abc', -5]) {
        const page = boot({ saved });
        page.win.ullmsScroll.restore();
        assert.deepEqual(page.scrolls, [], String(saved));
    }
});

test('the address (with its query) decides which position belongs to a page', () => {
    const page = boot({ saved: 700, search: '?c=notes', path: '/account/learn' });
    page.win.ullmsScroll.restore();
    assert.deepEqual(page.scrolls, [700]);
    const other = boot({ saved: 700, search: '', path: '/account/learn' });
    other.store.delete('ullms-scroll-v1:/account/learn?c=notes');
    other.win.ullmsScroll.restore();
    assert.deepEqual(other.scrolls, [700]);
});

test('a blocked sessionStorage or performance API never throws', () => {
    const win = { location: { pathname: '/', search: '' }, scrollY: 5, innerHeight: 1, scrollTo() {}, addEventListener() {} };
    const sandbox = { window: win, document: { documentElement: { scrollHeight: 10 }, addEventListener() {} }, Number, String, Math, Boolean,
        sessionStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }, performance: { getEntriesByType() { throw new Error('no'); } } };
    vm.runInNewContext(read('pages/js/scroll-memory.js'), sandbox);
    assert.doesNotThrow(() => win.ullmsScroll.restore());
});

test('the library and dashboard scripts ask for the restore after each drawing, and only if the helper is there', () => {
    const library = read('pages/js/library.js');
    const dashboard = read('pages/js/dashboard.js');
    assert.equal((library.match(/if \(window\.ullmsScroll\) window\.ullmsScroll\.restore\(\);/g) || []).length, 2);
    assert.equal((dashboard.match(/if \(window\.ullmsScroll\) window\.ullmsScroll\.restore\(\);/g) || []).length, 2);
});
