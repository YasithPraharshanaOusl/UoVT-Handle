// Tests for: DEV-12 (warning five minutes before the developer session ends).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function boot(cookie, now) {
    const make = tag => ({ tag, textContent: '', attrs: {}, children: [], setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.children.push(...c); }, remove() { this.gone = true; doc.body.items = doc.body.items.filter(x => x !== this); } });
    const doc = { cookie, createElement: make, body: { items: [], prepend(el) { this.items.push(el); } } };
    let tick; const clock = { now };
    const DateStub = { now: () => clock.now };
    vm.runInNewContext(read('pages/js/developer-session.js'), { document: doc, window: { setInterval: fn => { tick = fn; } }, Date: DateStub, Number, String, Math });
    return { doc, tick: () => tick(), clock };
}

test('more than five minutes left, no cookie or an old value: no banner', () => {
    assert.equal(boot('devSessionEnds=' + (1e12 + 6 * 60000), 1e12).doc.body.items.length, 0);
    assert.equal(boot('', 1e12).doc.body.items.length, 0);
    assert.equal(boot('other=1', 1e12).doc.body.items.length, 0);
});

test('five minutes left: an alert counts down and offers "Sign in again" in a new tab; at the end it says so', () => {
    const page = boot('devSessionEnds=' + (1e12 + 4 * 60000 + 5000), 1e12);
    const [banner] = page.doc.body.items;
    assert.equal(banner.attrs.role, 'alert');
    assert.match(banner.children[0].textContent, /ends in 4:05\./);
    assert.equal(banner.children[1].href, '/team/develop/login');
    assert.equal(banner.children[1].target, '_blank');
    page.clock.now += 5000; page.tick();
    assert.match(banner.children[0].textContent, /ends in 4:00\./);
    page.clock.now += 5 * 60000; page.tick();
    assert.match(banner.children[0].textContent, /has ended/);
    assert.equal(page.doc.body.items.length, 1, 'one banner only');
});

test('a new sign-in (a later end time in the cookie) removes the banner', () => {
    const page = boot('devSessionEnds=' + (1e12 + 60000), 1e12);
    assert.equal(page.doc.body.items.length, 1);
    page.doc.cookie = 'devSessionEnds=' + (1e12 + 7200000);
    page.tick();
    assert.equal(page.doc.body.items.length, 0);
});

test('the cookie is set at sign-in and cleared at sign-out without HttpOnly (and holds only a time); the shell loads the script; styles use tokens', () => {
    const auth = read('lib/developer-auth.js');
    assert.match(auth, /ENDS_COOKIE, String\(Date\.now\(\) \+ SESSION_TTL_SECONDS \* 1000\), SESSION_TTL_SECONDS\)\.replace\('HttpOnly; ', ''\)/);
    assert.match(auth, /ENDS_COOKIE, '', 0\)\.replace\('HttpOnly; ', ''\)/);
    assert.match(auth, /SESSION_COOKIE, token/);
    assert.match(read('lib/developer-ui.js'), /<script src="\/js\/developer-session\.js" defer><\/script>/);
    assert.match(read('lib/developer-ui.js'), /\/css\/developer-session\.css/);
    const rules = read('pages/css/developer-session.css');
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(/i.test(rules));
});
