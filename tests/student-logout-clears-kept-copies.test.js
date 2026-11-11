// Signing out must clear the copies the student pages keep in sessionStorage (library, menu, dashboard).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('every kept copy of a student page has a key that starts with "uovt-" (the prefix the logout cleanup removes)', () => {
    const account = read('pages/account.jsx');
    const keys = [...account.matchAll(/'(uovt-[a-z0-9-]+?)'\s*\+/g)].map(match => match[1]);
    assert.ok(keys.includes('uovt-library-v4-') && keys.includes('uovt-portal-v1-') && keys.includes('uovt-dashboard-v1-'), keys.join(', '));
    for (const file of ['library.js', 'portal-menu.js', 'dashboard.js']) {
        const script = read('pages/js/' + file);
        for (const match of script.matchAll(/sessionStorage\.(?:getItem|setItem|removeItem)\(\s*'([^']+)'/g)) {
            assert.ok(match[1].startsWith('uovt-'), `${file}: ${match[1]}`);
        }
        assert.ok(!/localStorage/.test(script), `${file} keeps nothing in localStorage`);
    }
});

test('app-runtime.js: the logout form and the logout event in another tab remove every "uovt-" key and go to sign-in', () => {
    const store = new Map([['uovt-portal-v1-x-nimal', '1'], ['uovt-dashboard-v1-x-nimal', '2'], ['uovt-library-v4-x-nimal', '3'], ['other', '4']]);
    const session = new Proxy({ removeItem: key => store.delete(key), setItem: (key, value) => store.set(key, value), getItem: key => store.get(key) ?? null },
        { ownKeys: () => [...store.keys(), 'removeItem', 'setItem', 'getItem'], getOwnPropertyDescriptor: (target, key) => (store.has(key) || key in target ? { enumerable: store.has(key), configurable: true, value: target[key] } : undefined) });
    const listeners = {}, docListeners = {};
    const where = { assigned: null };
    const sandbox = {
        console: { warn() {}, error() {} }, Object, String, Date, encodeURIComponent,
        sessionStorage: session, localStorage: { setItem() {}, getItem: () => null },
        navigator: {}, caches: undefined,
        document: { documentElement: { dataset: { appVersion: 'v' } }, addEventListener: (name, fn) => { docListeners[name] = fn; } },
        window: { addEventListener: (name, fn) => { listeners[name] = fn; }, location: { assign: u => { where.assigned = u; } } }
    };
    vm.runInNewContext(read('pages/js/app-runtime.js'), sandbox);
    store.set('uovt-dashboard-v1-x-nimal', '2'); store.set('uovt-portal-v1-x-nimal', '1');
    listeners.storage({ key: 'uovt-logout' });
    assert.deepEqual([...store.keys()].filter(key => key.startsWith('uovt-')), [], 'cross-tab logout');
    assert.equal(where.assigned, '/account/login');
    store.set('uovt-dashboard-v1-x-nimal', '2');
    docListeners.submit({ target: { closest: selector => (selector.includes('/logout') ? {} : null) } });
    assert.deepEqual([...store.keys()].filter(key => key.startsWith('uovt-')), [], 'this tab logout form');
    assert.equal(store.get('other'), '4', 'other keys stay');
});

test('library.js has no logout listener of its own any more', () => {
    assert.ok(!/uovt-logout/.test(read('pages/js/library.js')));
});
