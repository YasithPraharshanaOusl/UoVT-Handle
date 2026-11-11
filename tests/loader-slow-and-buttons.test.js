// Runs the real pages/js/loading.js against a small fake page with a fake clock.
// Rules: fast pages show no loader; a slow navigation says so after 8 s and offers Retry (links only) and Cancel;
// a submitting button keeps its text and width; downloads and API links never show the loader; the loader is announced (aria-busy).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'pages/js/loading.js'), 'utf8');

function makeEl(extra = {}) {
    const attrs = new Map();
    const classes = new Set(extra.classes || []);
    const el = {
        hidden: false, textContent: '', disabled: false, dataset: {}, offsetWidth: 120, listeners: {},
        style: { minWidth: '', props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
        setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k),
        getAttribute: (k) => attrs.get(k), hasAttribute: (k) => attrs.has(k),
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
        focus() { el.doc.activeElement = el; },
        classes, attrs
    };
    return Object.assign(el, extra.props || {});
}

function setup({ online = true } = {}) {
    let clock = 0; let nextId = 1; let timers = [];
    const calls = { assign: [], stop: 0 };
    const doc = { listeners: {}, activeElement: null };
    const mk = (props, classes) => { const e = makeEl({ props, classes }); e.doc = doc; return e; };
    const note = mk({ hidden: true }); const actions = mk({ hidden: true }); const retry = mk(); const cancel = mk(); const bar = mk();
    const screen = mk({}, ['app-loading-screen', 'is-hidden']);
    screen.querySelector = (sel) => ({ '[data-loading-note]': note, '[data-loading-actions]': actions, '[data-loading-retry]': retry, '[data-loading-cancel]': cancel, i: bar })[sel] || null;
    const body = mk();
    const submitting = [];
    Object.assign(doc, {
        body, activeElement: body,
        getElementById: (id) => (id === 'app-loading-screen' ? screen : null),
        querySelectorAll: () => submitting.filter((b) => b.dataset.loadingSubmit),
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    });
    class FakeForm { constructor(button) { this.button = button; } querySelector() { return this.button; } }
    const win = {
        location: { href: 'https://x.test/account', origin: 'https://x.test', pathname: '/account', search: '', hash: '', assign: (u) => calls.assign.push(u) },
        setTimeout(fn, ms) { const id = nextId++; timers.push({ id, at: clock + ms, fn }); return id; },
        clearTimeout(id) { timers = timers.filter((t) => t.id !== id); },
        addEventListener(type, fn) { (this.listeners ||= {})[type] ||= []; this.listeners[type].push(fn); },
        stop() { calls.stop += 1; },
        getComputedStyle: () => ({ color: 'rgb(1, 2, 3)' })
    };
    const sandbox = { window: win, document: doc, navigator: { onLine: online }, URL, HTMLFormElement: FakeForm, Date: { now: () => clock } };
    vm.runInNewContext(source, sandbox);
    const advance = (ms) => {
        const end = clock + ms;
        for (;;) {
            const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            timers = timers.filter((t) => t.id !== due.id); clock = due.at; due.fn();
        }
        clock = end;
    };
    const clickLink = (href, extra = {}) => {
        const attrs = new Set(extra.attrs || []);
        const link = { href, target: '', hasAttribute: (n) => attrs.has(n) };
        const event = { target: { closest: () => link }, defaultPrevented: false, button: 0 };
        doc.listeners.click.forEach((fn) => fn(event));
        return event;
    };
    const submitForm = () => {
        const button = mk({ textContent: 'Save changes' }); submitting.push(button);
        const event = { target: new FakeForm(button), defaultPrevented: false };
        doc.listeners.submit.forEach((fn) => fn(event));
        return { button, event };
    };
    return { advance, clickLink, submitForm, screen, body, note, actions, retry, cancel, bar, calls, win, doc };
}

test('a fast page shows only the top bar; the full loader needs 250 ms and then stays 400 ms', () => {
    const t = setup();
    t.clickLink('https://x.test/about');
    assert.ok(t.body.classes.has('is-loading'));
    assert.equal(t.body.attrs.get('aria-busy'), 'true');
    assert.ok(t.screen.classes.has('is-hidden'), 'no overlay yet');
    t.advance(260);
    assert.ok(!t.screen.classes.has('is-hidden'), 'overlay after 250 ms');
    t.win.listeners.pageshow[0]({ persisted: true }); // page restored from the back/forward cache
    assert.ok(!t.screen.classes.has('is-hidden'), 'stays at least 400 ms');
    t.advance(450);
    assert.ok(t.screen.classes.has('is-hidden'));
    assert.equal(t.body.attrs.get('aria-busy'), undefined);
});

test('after 8 s a link navigation says it is slow, offers Retry and Cancel, and Retry goes to the same address again', () => {
    const t = setup();
    t.clickLink('https://x.test/account/learn?semNumber=2');
    t.advance(7900);
    assert.equal(t.note.hidden, true);
    t.advance(200);
    assert.equal(t.note.hidden, false);
    assert.equal(t.note.textContent, 'This is taking longer than usual. Retry or cancel.');
    assert.equal(t.actions.hidden, false);
    assert.equal(t.retry.hidden, false);
    assert.equal(t.bar.hidden, true, 'the endless progress bar is replaced by the message');
    assert.equal(t.doc.activeElement, t.retry, 'keyboard focus moves to the first button');
    t.retry.listeners.click[0]();
    assert.deepEqual(t.calls.assign, ['https://x.test/account/learn?semNumber=2']);
});

test('Cancel stops the load, hides the loader, clears aria-busy and returns the focus', () => {
    const t = setup();
    const before = t.doc.body; t.doc.activeElement = before;
    t.clickLink('https://x.test/slow');
    t.advance(8100);
    t.cancel.listeners.click[0]();
    assert.equal(t.calls.stop, 1);
    t.advance(500);
    assert.ok(t.screen.classes.has('is-hidden'));
    assert.equal(t.note.hidden, true);
    assert.equal(t.actions.hidden, true);
    assert.equal(t.bar.hidden, false, 'the bar is back for the next load');
    assert.equal(t.body.attrs.get('aria-busy'), undefined);
    assert.equal(t.doc.activeElement, before);
});

test('offline gets its own words', () => {
    const t = setup({ online: false });
    t.clickLink('https://x.test/anything');
    t.advance(8100);
    assert.match(t.note.textContent, /offline/i);
});

test('a form never offers Retry (it could send twice) and its button keeps its text and width', () => {
    const t = setup();
    const { button } = t.submitForm();
    assert.equal(button.textContent, 'Save changes', 'text is not replaced by "Loading"');
    assert.equal(button.style.minWidth, '120px', 'width is locked to what it was');
    assert.ok(button.classes.has('is-submitting'));
    assert.equal(button.attrs.get('aria-busy'), 'true');
    assert.equal(button.style.props['--spinner-color'], 'rgb(1, 2, 3)');
    assert.equal(button.disabled, true);
    t.advance(8100);
    assert.equal(t.retry.hidden, true);
    assert.equal(t.note.textContent, 'This is taking longer than usual. Wait or cancel.');
    assert.equal(t.doc.activeElement, t.cancel);
    t.cancel.listeners.click[0]();
    assert.equal(button.disabled, false);
    assert.ok(!button.classes.has('is-submitting'));
    assert.equal(button.style.minWidth, '');
    assert.equal(button.attrs.get('aria-busy'), undefined);
});

test('files and data answers, new tabs, other sites, same-page anchors and opted-out links show no loader', () => {
    const t = setup();
    for (const href of ['https://x.test/team/develop/api/backup?format=csv', 'https://x.test/team/support/export', 'https://x.test/api/departments',
        'https://other.test/page', 'https://x.test/account#top', 'https://x.test/account', 'mailto:a@b.c']) {
        t.clickLink(href);
        assert.ok(!t.body.classes.has('is-loading'), href);
    }
    t.clickLink('https://x.test/optout', { attrs: ['data-no-loading'] });
    assert.ok(!t.body.classes.has('is-loading'));
    t.clickLink('https://x.test/download', { attrs: ['download'] });
    assert.ok(!t.body.classes.has('is-loading'));
});

test('a click that a script cancels after the loader listener leaves no loader behind', () => {
    const t = setup();
    const link = { href: 'https://x.test/spa', target: '', hasAttribute: () => false };
    const event = { target: { closest: () => link }, defaultPrevented: false, button: 0 };
    t.doc.listeners.click.forEach((fn) => fn(event));
    assert.ok(t.body.classes.has('is-loading'));
    event.defaultPrevented = true; // another script handled it
    t.advance(5);
    assert.ok(!t.body.classes.has('is-loading'));
});

test('markup, styles and the script agree with each other', () => {
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'pages/css/loading.css'), 'utf8');
    for (const hook of ['data-loading-note', 'data-loading-actions', 'data-loading-retry', 'data-loading-cancel']) {
        assert.ok(server.includes(hook), `server markup has ${hook}`);
        assert.ok(source.includes(hook), `script uses ${hook}`);
    }
    assert.match(server, /id="app-loading-screen" class="app-loading-screen is-hidden" role="status" aria-live="polite"/);
    assert.ok(css.includes('button.is-submitting') && css.includes('--spinner-color'));
    assert.ok(/prefers-reduced-motion: reduce\)\s*\{[^}]*is-submitting::after\s*\{\s*animation: none/.test(css));
    assert.ok(!/Loading…/.test(source), 'button text is never replaced');
    assert.match(source, /SHOW_DELAY = 250/);
    assert.match(source, /MIN_VISIBLE = 400/);
    assert.match(source, /SLOW_LIMIT = 8000/);
});
