// Tests for: one-click admin sign out (ADM-04), unread count in the staff chat tab title (TTL-07),
// the "Loaded" announcement and focus on arrival (LOAD-09), and the shared tokens in loading.css (UXD-01).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- ADM-04: one-click sign out ----------
async function adminLogin({ method, action, query = {}, signedIn = false }) {
    const keep = { u: process.env.ADMIN_USERNAME, p: process.env.ADMIN_PASSWORD };
    process.env.ADMIN_USERNAME = 'boss';
    process.env.ADMIN_PASSWORD = 'the-right-password';
    try {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/admin/login');
        const out = { status: 200, html: '', redirect: null, cookie: '', deleted: [] };
        const res = {
            setHeader(name, value) { if (/set-cookie/i.test(name)) out.cookie = value; },
            send(body) { out.html = String(body); return this; },
            status(code) { out.status = code; return this; },
            redirect(code, where) { out.status = code; out.redirect = where; return this; }
        };
        const store = {
            getSession: async () => (signedIn ? 'boss' : null),
            deleteSession: async (token, kind) => { out.deleted.push([token, kind]); }
        };
        const security = { checkThrottle: async () => ({ blocked: false }), identify: () => ({ deviceHash: 'd' }) };
        await handler({
            method, params: { action }, query, headers: { cookie: signedIn ? 'adminSessionToken=abc' : '' }, secure: true,
            body: {}, app: { locals: { portalStore: store, security } }
        }, res);
        return out;
    } finally {
        if (keep.u === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = keep.u;
        if (keep.p === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = keep.p;
    }
}

test('POST logout ends the session in one step and goes to the sign-in page with the signed-out flag', async () => {
    const out = await adminLogin({ method: 'POST', action: 'logout', signedIn: true });
    assert.equal(out.status, 303);
    assert.equal(out.redirect, '/team/admin/login?signedout=1');
    assert.deepEqual(out.deleted, [['abc', 'admin']]);
    assert.match(out.cookie, /Max-Age=0/);
});

test('the sign-in page says "You have been signed out." only when the flag is there, as a status (not an alert)', async () => {
    const withFlag = await adminLogin({ method: 'GET', action: 'login', query: { signedout: '1' } });
    assert.match(withFlag.html, /<p class="admin-alert success" role="status">You have been signed out\.<\/p>/);
    const without = await adminLogin({ method: 'GET', action: 'login' });
    assert.doesNotMatch(without.html, /You have been signed out/);
    const other = await adminLogin({ method: 'GET', action: 'login', query: { signedout: '<b>x</b>' } });
    assert.doesNotMatch(other.html, /You have been signed out|<b>x/);
});

test('the flag grants nothing: a signed-in admin who opens the flagged address still goes to the dashboard', async () => {
    const out = await adminLogin({ method: 'GET', action: 'login', query: { signedout: '1' }, signedIn: true });
    assert.equal(out.redirect, '/team/admin/dashboard');
});

test('the admin layout signs out with one POST button (no confirm page in between)', () => {
    assert.match(read('lib/admin-layout.js'), /<form action="\/team\/admin\/logout" method="POST"><button class="admin-logout-button" type="submit">/);
});

// ---------- TTL-07: unread count in the staff chat tab title ----------
function chatSetup({ title = 'Chat 12 · Support · ULLMS', hidden = true } = {}) {
    const timers = [];
    const nodes = [];
    const listeners = {};
    const thread = {
        dataset: { id: '12', last: '5' }, scrollHeight: 0, scrollTop: 0, clientHeight: 0,
        querySelectorAll: () => nodes.map((n) => ({ dataset: n.dataset })),
        append: (n) => nodes.push(n)
    };
    const doc = {
        title, hidden,
        getElementById: (id) => (id === 'thread' ? thread : null),
        createElement: () => {
            const t = { content: { children: [] } };
            Object.defineProperty(t, 'innerHTML', {
                set(html) {
                    t.content.children = [...String(html).matchAll(/<div class="([^"]*)" data-id="(\d+)">/g)].map(([, cls, id]) => {
                        const set = new Set(cls.split(/\s+/));
                        return { dataset: { id }, classList: { contains: (c) => set.has(c) } };
                    });
                }
            });
            return t;
        },
        addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }
    };
    let reply = { html: '', last: 5 };
    const sandbox = {
        document: doc, location: { href: '' }, URLSearchParams, FormData: class {},
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {},
        fetch: async () => ({ ok: true, status: 200, redirected: false, json: async () => reply })
    };
    sandbox.window = sandbox;
    vm.runInNewContext(read('pages/js/team-chat.js'), sandbox);
    const runPoll = async (next) => {
        reply = next;
        const t = timers.shift();
        t.fn();
        await new Promise((resolve) => setImmediate(resolve));
    };
    return { doc, runPoll, listeners };
}
const bubble = (id, who, extra = '') => `<div class="team-msg from-${who}${extra}" data-id="${id}"><p>x</p></div>`;

test('new student and guest messages in a hidden tab show as "(n) Title"; staff replies and notes are not counted', async () => {
    const { doc, runPoll } = chatSetup({ hidden: true });
    await runPoll({ html: bubble(6, 'student') + bubble(7, 'staff') + bubble(8, 'student', ' internal') + bubble(9, 'guest'), last: 9 });
    assert.equal(doc.title, '(2) Chat 12 · Support · ULLMS');
});

test('the count keeps growing while the tab stays hidden and is cleared when the tab is visible again', async () => {
    const { doc, runPoll, listeners } = chatSetup({ hidden: true });
    await runPoll({ html: bubble(6, 'student'), last: 6 });
    assert.equal(doc.title, '(1) Chat 12 · Support · ULLMS');
    await runPoll({ html: bubble(7, 'student') + bubble(8, 'student'), last: 8 });
    assert.equal(doc.title, '(3) Chat 12 · Support · ULLMS');
    doc.hidden = false;
    listeners.visibilitychange.forEach((fn) => fn());
    assert.equal(doc.title, 'Chat 12 · Support · ULLMS');
});

test('a visible tab never gets a count, and a repeated message is not counted twice', async () => {
    const visible = chatSetup({ hidden: false });
    await visible.runPoll({ html: bubble(6, 'student'), last: 6 });
    assert.equal(visible.doc.title, 'Chat 12 · Support · ULLMS');
    const hidden = chatSetup({ hidden: true });
    await hidden.runPoll({ html: bubble(6, 'student'), last: 6 });
    await hidden.runPoll({ html: bubble(6, 'student'), last: 6 });
    assert.equal(hidden.doc.title, '(1) Chat 12 · Support · ULLMS');
});

// ---------- LOAD-09: announcement and focus on arrival ----------
function arrivalSetup({ flag = false, active = 'body', hash = '', main = true, storage = true } = {}) {
    let clock = 0; let nextId = 1; let timers = [];
    const store = new Map(flag ? [['ullms-arrived', '1']] : []);
    const attrs = () => { const m = new Map(); return { set: (k, v) => m.set(k, String(v)), get: (k) => m.get(k), has: (k) => m.has(k), m }; };
    const body = { ...attrs(), appended: [], classList: { add() {}, remove() {}, contains: () => false }, setAttribute(k, v) { this.set(k, v); }, removeAttribute() {}, appendChild(n) { this.appended.push(n); n.parentNode = this; }, removeChild(n) { n.parentNode = null; } };
    const mainEl = { ...attrs(), focused: 0, setAttribute(k, v) { this.set(k, v); }, hasAttribute(k) { return this.has(k); }, focus(opts) { this.focused += 1; this.focusOptions = opts; } };
    const doc = {
        body, title: 'Dashboard · Student · ULLMS', documentElement: {}, listeners: {},
        activeElement: active === 'body' ? body : { tag: 'input' },
        getElementById: () => null, querySelectorAll: () => [],
        querySelector: () => (main ? mainEl : null),
        createElement: () => ({ ...attrs(), textContent: '', children: [], setAttribute(k, v) { this.set(k, v); }, appendChild(n) { this.children.push(n); } }),
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    };
    const win = {
        location: { href: 'https://x.test/account', origin: 'https://x.test', pathname: '/account', search: '', hash, assign() {} },
        setTimeout(fn, ms) { const id = nextId++; timers.push({ id, at: clock + ms, fn }); return id; },
        clearTimeout(id) { timers = timers.filter((t) => t.id !== id); },
        addEventListener(type, fn) { (this.listeners ||= {})[type] ||= []; this.listeners[type].push(fn); },
        getComputedStyle: () => ({ color: 'rgb(1, 2, 3)' }), stop() {}
    };
    if (storage) win.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    vm.runInNewContext(read('pages/js/loading.js'), { window: win, document: doc, navigator: { onLine: true }, URL, HTMLFormElement: class {}, Date: { now: () => clock } });
    const advance = (ms) => {
        const end = clock + ms;
        for (;;) {
            const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            timers = timers.filter((t) => t.id !== due.id); clock = due.at; due.fn();
        }
        clock = end;
    };
    return { store, body, mainEl, doc, win, advance };
}

test('arriving after a click: a polite status says "Loaded: <title>" and the focus moves to the main area without scrolling', () => {
    const t = arrivalSetup({ flag: true });
    assert.equal(t.store.has('ullms-arrived'), false, 'the flag is used once');
    assert.equal(t.body.appended.length, 1);
    const live = t.body.appended[0];
    assert.equal(live.className, 'arrival-status');
    assert.equal(live.m.get('role'), 'status');
    assert.equal(live.m.get('aria-live'), 'polite');
    assert.equal(live.children.length, 0, 'text is added a moment later so a screen reader notices the change');
    t.advance(100);
    assert.equal(live.children.map((c) => c.textContent).join(''), 'Loaded: Dashboard · Student · ULLMS');
    assert.equal(t.mainEl.focused, 1);
    assert.equal(t.mainEl.get('tabindex'), '-1');
    assert.equal(t.mainEl.has('data-arrival-focus'), true);
    assert.equal(t.mainEl.focusOptions.preventScroll, true);
    t.advance(4000);
    assert.equal(live.parentNode, null, 'the status line removes itself');
});

test('a first visit, a reload or back/forward (no flag) announces nothing and moves no focus', () => {
    const t = arrivalSetup({ flag: false });
    assert.equal(t.body.appended.length, 0);
    assert.equal(t.mainEl.focused, 0);
});

test('the focus is left alone when the page already placed it, when the address has a #hash, or when there is no main area', () => {
    const placed = arrivalSetup({ flag: true, active: 'input' });
    assert.equal(placed.mainEl.focused, 0);
    assert.equal(placed.body.appended.length, 1, 'still announced');
    const hashed = arrivalSetup({ flag: true, hash: '#section' });
    assert.equal(hashed.mainEl.focused, 0);
    const noMain = arrivalSetup({ flag: true, main: false });
    assert.equal(noMain.body.appended.length, 1);
});

test('a click or a form sets the flag; a cancelled navigation clears it; blocked storage breaks nothing', () => {
    const t = arrivalSetup();
    const link = { href: 'https://x.test/account/settings', target: '', hasAttribute: () => false };
    t.doc.listeners.click.forEach((fn) => fn({ target: { closest: () => link }, defaultPrevented: false, button: 0 }));
    assert.equal(t.store.get('ullms-arrived'), '1');
    // Another script handles the click: nothing arrives, so the flag goes away.
    const t2 = arrivalSetup();
    t2.doc.listeners.click.forEach((fn) => fn({ target: { closest: () => link }, defaultPrevented: true, button: 0 }));
    t2.advance(1);
    assert.equal(t2.store.has('ullms-arrived'), false);
    // No sessionStorage at all (private mode, blocked): the script still loads and shows nothing.
    assert.doesNotThrow(() => arrivalSetup({ flag: true, storage: false }));
});

test('a page that comes back from the back/forward cache is not announced again', () => {
    const t = arrivalSetup();
    t.store.set('ullms-arrived', '1');
    t.win.listeners.pageshow.forEach((fn) => fn({ persisted: true }));
    assert.equal(t.store.has('ullms-arrived'), false);
});

test('the status line and the main-area focus have their own styles in loading.css (no ring on a non-control)', () => {
    const css = read('pages/css/loading.css');
    assert.match(css, /\.arrival-status\s*\{[^}]*clip:\s*rect\(0, 0, 0, 0\)/);
    assert.match(css, /\[data-arrival-focus\]:focus\s*\{\s*outline:\s*none;\s*\}/);
});

// ---------- UXD-01: loading.css reads the shared tokens ----------
test('loading.css takes spacing, radii, shadow and fade time from tokens.css', () => {
    const css = read('pages/css/loading.css');
    const tokens = read('pages/css/tokens.css');
    const used = [...new Set([...css.matchAll(/var\((--(?:sp-\d|r-[a-z]+|elev-\d|dur-[a-z]+|ease))\b/g)].map((m) => m[1]))];
    assert.ok(used.length >= 8, `uses ${used.join(', ')}`);
    for (const name of used) assert.match(tokens, new RegExp(`${name}\\s*:`), `${name} is defined in tokens.css`);
    assert.doesNotMatch(css, /(?:gap|margin(?:-[a-z]+)?|padding|border-radius):[^;{}]*\b\d+px/, 'no spacing or radius in pixels');
    assert.doesNotMatch(css, /transition:[^;]*\b\.?\d+m?s\b/, 'no fixed fade time');
    assert.doesNotMatch(css, /rgba\(0, 0, 0/, 'the shadow is a token');
});
