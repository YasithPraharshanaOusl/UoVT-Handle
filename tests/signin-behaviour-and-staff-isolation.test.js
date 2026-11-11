// Tests for: sign-in behaviour of the admin page (TST-15, ADM-02: busy spinner) and staff pages carry no student scripts (TST-14, whole page list).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import { createStaffCredentials } from '../lib/staff-credentials.js';
import { pageTitle } from '../lib/ui-config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

async function adminLogin({ method = 'GET', body = {}, blocked = 0, query = {} } = {}) {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/login');
    const out = { status: 200, html: '' };
    const res = { setHeader() {}, send(value) { out.html = String(value); return this; }, status(code) { out.status = code; return this; }, redirect() { return this; } };
    const security = {
        checkThrottle: async () => (blocked ? { blocked: true, retryAfter: blocked } : { blocked: false }),
        recordFailure: async () => ({ deviceBlocked: false }),
        identify: () => ({ deviceHash: 'd' }),
        describeWait: seconds => `${seconds} s`
    };
    const store = { getSession: async () => null, staffCredentials: createStaffCredentials({ store: { getStaffCredential: async () => null, insertStaffCredentialIfMissing: async () => true } }) };
    const env = { u: process.env.ADMIN_USERNAME, p: process.env.ADMIN_PASSWORD };
    process.env.ADMIN_USERNAME = 'boss'; process.env.ADMIN_PASSWORD = 'the-right-password';
    try {
        await handler({ method, params: { action: 'login' }, headers: {}, secure: true, body, query, app: { locals: { portalStore: store, security } } }, res);
    } finally {
        if (env.u === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = env.u;
        if (env.p === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = env.p;
    }
    return out;
}

test('fresh sign-in page: password-manager attributes, first field focused, Enter submits, Caps Lock hint is a status line', async () => {
    const { html, status } = await adminLogin();
    assert.equal(status, 200);
    assert.match(html, /<input id="username" name="username" autocomplete="username" value=""\s*autofocus required>/);
    assert.match(html, /<input id="password" name="password" type="password" autocomplete="current-password" required>/);
    assert.match(html, /<form action="\/team\/admin\/login" method="POST">/);
    assert.match(html, /<button class="admin-button" id="loginButton" type="submit">Login<\/button>/);
    assert.match(html, /<p class="admin-caps-hint" id="capsHint" role="status" hidden>Caps Lock is on\.<\/p>/);
    assert.match(html, /<label for="username">Username<\/label>/);
    assert.match(html, /<label for="password">Password<\/label>/);
});

test('wrong password: the username stays, the cursor goes to the password, the password is never written back, the error is an alert', async () => {
    const { html, status } = await adminLogin({ method: 'POST', body: { username: 'boss', password: 'a-secret-guess' } });
    assert.equal(status, 401);
    assert.match(html, /<input id="username" name="username" autocomplete="username" value="boss" required>/, 'username kept, not focused');
    assert.match(html, /autocomplete="current-password" autofocus required>/, 'password focused');
    assert.doesNotMatch(html, /a-secret-guess/);
    assert.match(html, /<p class="admin-alert" role="alert">Username or password is incorrect\.<\/p>/);
});

test('locked device: the message counts down from the real wait, and the button is disabled', async () => {
    const { html } = await adminLogin({ method: 'POST', body: { username: 'boss', password: 'x' }, blocked: 272 });
    assert.match(html, /id="lockTimer" data-seconds="272">4:32<\/span>/);
    assert.match(html, /<button class="admin-button" id="loginButton" type="submit" disabled>Login<\/button>/);
    assert.match(html, /role="alert">Too many failed attempts\./);
});

// A tiny fake page, enough to run the three scripts of the sign-in page exactly as shipped.
function runScripts(html) {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
    assert.equal(scripts.length, 1, 'one inline script block');
    const make = (extra = {}) => {
        const listeners = {}, attrs = {}, classes = new Set();
        return Object.assign({
            hidden: true, type: 'password', textContent: 'Show', disabled: false,
            addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
            setAttribute(key, value) { attrs[key] = String(value); }, getAttribute(key) { return attrs[key] ?? null; },
            removeAttribute(key) { delete attrs[key]; },
            classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
            fire(name, event = {}) { (listeners[name] || []).forEach(fn => fn(event)); }
        }, extra);
    };
    const els = { password: make(), showPassword: make(), capsHint: make({ hidden: true }), loginButton: make({ textContent: 'Login', type: 'submit' }) };
    const form = make();
    const windowListeners = {};
    const document = { getElementById: id => els[id] || null, querySelector: selector => selector === 'form[action$="/login"]' ? form : null };
    const window = { addEventListener: (name, fn) => { (windowListeners[name] ||= []).push(fn); } };
    vm.runInNewContext(scripts[0], { document, window, setInterval: () => 0, clearInterval() {}, parseInt, String, Math });
    return { els, form, windowListeners };
}

test('page script: Caps Lock hint shows while Caps Lock is on, hides on blur; Show / Hide switches the field', async () => {
    const { els } = runScripts((await adminLogin()).html);
    els.password.fire('keydown', { getModifierState: key => key === 'CapsLock' });
    assert.equal(els.capsHint.hidden, false);
    els.password.fire('keyup', { getModifierState: () => false });
    assert.equal(els.capsHint.hidden, true);
    els.password.fire('keydown', { getModifierState: () => true });
    els.password.fire('blur');
    assert.equal(els.capsHint.hidden, true);
    els.showPassword.fire('click');
    assert.equal(els.password.type, 'text'); assert.equal(els.showPassword.textContent, 'Hide');
    els.showPassword.fire('click');
    assert.equal(els.password.type, 'password'); assert.equal(els.showPassword.getAttribute('aria-pressed'), 'false');
});

test('page script: sending the form shows the spinner state, keeps the text, blocks a double send, and a Back-button return clears it', async () => {
    const { els, form, windowListeners } = runScripts((await adminLogin()).html);
    let prevented = 0;
    form.fire('submit', { preventDefault() { prevented += 1; } });
    assert.equal(els.loginButton.getAttribute('aria-busy'), 'true');
    assert.ok(els.loginButton.classList.contains('is-busy'));
    assert.equal(els.loginButton.textContent, 'Login', 'the text stays, so the width stays');
    assert.equal(els.loginButton.disabled, false, 'not disabled: a disabled button would drop out of the tab order mid-request');
    assert.equal(prevented, 0, 'the first send goes through');
    form.fire('submit', { preventDefault() { prevented += 1; } });
    assert.equal(prevented, 1, 'a second send is stopped');
    windowListeners.pageshow[0]({ persisted: false });
    assert.equal(els.loginButton.getAttribute('aria-busy'), 'true', 'a normal pageshow does not clear it');
    windowListeners.pageshow[0]({ persisted: true });
    assert.equal(els.loginButton.getAttribute('aria-busy'), null);
    assert.ok(!els.loginButton.classList.contains('is-busy'));
});

test('the spinner is drawn inside the button without changing its width, tokens only, and still when motion is reduced', async () => {
    const css = read('pages/css/admin-a11y.css');
    const busy = css.slice(css.indexOf('.admin-button.is-busy {'));
    assert.match(busy, /\.admin-button\.is-busy::after \{[^}]*position: absolute;[^}]*right: var\(--sp-4/s);
    assert.match(busy, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.admin-button\.is-busy::after \{ animation: admin-spin/);
    assert.doesNotMatch(busy.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\([^)]*\)/g, ''), /#[0-9a-fA-F]{3,8}\b/, 'no raw colours');
    assert.match((await adminLogin()).html, /<link href="\/css\/admin-a11y\.css" rel="stylesheet">/);
});

test('support sign-in has the same password-manager attributes', () => {
    const source = read('pages/team/support/login.jsx');
    assert.match(source, /name="username"[^>]*autocomplete="username"/);
    assert.match(source, /name="password" type="password"[^>]*autocomplete="current-password"/);
    assert.match(source, /<button class="admin-button" type="submit">Sign in<\/button>/);
});

// ---------- TST-14: every staff page file is a staff page for the student scripts ----------
function staffPattern() {
    const boot = read('pages/js/theme-boot.js');
    const literal = /var STAFF_PAGE = (\/.*\/);/.exec(boot)[1];
    return vm.runInNewContext(literal);
}
const urlOf = (file) => file.replace(/^pages/, '').replace(/\.jsx$/, '').replace(/\/index$/, '') || '/';
const filesIn = (dir) => fs.readdirSync(path.join(root, dir)).filter(name => name.endsWith('.jsx')).map(name => `${dir}/${name}`);

test('every page file of the admin, developer and support spaces, the /team hub and collaboration is a staff page', () => {
    const staff = staffPattern();
    const files = [...filesIn('pages/team/admin'), ...filesIn('pages/team/develop'), ...filesIn('pages/team/support'), 'pages/team/index.jsx', 'pages/team/collaboration.jsx'];
    assert.ok(files.length >= 30, `found ${files.length} files`);
    for (const file of files) assert.ok(staff.test(urlOf(file)), `${urlOf(file)} must be a staff page`);
});

test('the representative workspace and the public and student pages are not staff pages (they keep the gear and the chat button)', () => {
    const staff = staffPattern();
    for (const url of ['/team/representative', '/team/representative/login', '/', '/about', '/services', '/contact', '/account', '/account/login', '/status', '/teamwork']) {
        assert.equal(staff.test(url), false, url);
    }
    assert.equal(staff.test('/team'), true);
    assert.equal(staff.test('/team/'), true);
});

test('no staff page file asks for a student script or the chat panel itself', () => {
    const files = [...filesIn('pages/team/admin'), ...filesIn('pages/team/develop'), ...filesIn('pages/team/support'), 'pages/team/index.jsx', 'pages/team/collaboration.jsx', 'lib/admin-layout.js', 'lib/developer-ui.js', 'component/team-ui.js'];
    for (const file of files) {
        assert.doesNotMatch(read(file), /site-preferences\.js|support-widget\.(?:js|css)|\/api\/site-languages|translator\.js/, file);
    }
});

test('the server and the boot script use the same staff pattern', () => {
    const server = /const STAFF_PAGE = (\/.*\/);/.exec(read('server.js'))[1];
    const boot = /var STAFF_PAGE = (\/.*\/);/.exec(read('pages/js/theme-boot.js'))[1];
    assert.equal(server, boot);
});

// ---------- UXD-01: stylesheets on the spacing and radius tokens ----------
for (const file of ['pages/css/admin-storage.css', 'pages/css/site-editor.css', 'pages/css/team.css', 'pages/css/workspace-chat.css']) {
    test(`${file} uses the spacing and radius tokens; no value that is on the scale stays in pixels`, () => {
        const css = read(file);
        const tokens = read('pages/css/tokens.css');
        const used = [...new Set([...css.matchAll(/var\((--(?:sp-\d|r-[a-z]+))\)/g)].map(m => m[1]))];
        assert.ok(used.length >= 2, `uses ${used.join(', ')}`);
        for (const name of used) assert.match(tokens, new RegExp(`${name}\\s*:`), `${name} is defined in tokens.css`);
        const bad = [];
        for (const match of css.matchAll(/(?<![\w-])(gap|margin(?:-[a-z]+)?|padding(?:-[a-z]+)?|border-radius)\s*:\s*([^;{}\n]*)/g)) {
            if (match[2].includes('(')) continue;
            const table = match[1] === 'border-radius' ? /^(6|10|16|99|999)px$/ : /^(4|8|12|16|24|32)px$/;
            for (const value of match[2].trim().split(/\s+/)) if (table.test(value)) bad.push(`${match[1]}: ${value}`);
        }
        assert.deepEqual(bad, []);
    });
}

// ---------- ADM-04: the Log out confirm page (the no-JavaScript fallback) uses the shared admin layout ----------
async function adminLogoutPage({ signedIn }) {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/login');
    const out = { status: 200, html: '', redirect: null };
    const res = { setHeader() {}, send(value) { out.html = String(value); return this; }, status(code) { out.status = code; return this; }, redirect(...args) { out.redirect = args; return this; } };
    const store = {
        getSession: async token => (token === 'good-token' ? 'boss' : null),
        staffCredentials: createStaffCredentials({ store: { getStaffCredential: async () => null, insertStaffCredentialIfMissing: async () => true } })
    };
    const env = { u: process.env.ADMIN_USERNAME, p: process.env.ADMIN_PASSWORD };
    process.env.ADMIN_USERNAME = 'boss'; process.env.ADMIN_PASSWORD = 'the-right-password';
    try {
        const headers = signedIn ? { cookie: 'adminSessionToken=good-token' } : {};
        await handler({ method: 'GET', params: { action: 'logout' }, headers, secure: true, body: {}, query: {}, app: { locals: { portalStore: store, security: {} } } }, res);
    } finally {
        if (env.u === undefined) delete process.env.ADMIN_USERNAME; else process.env.ADMIN_USERNAME = env.u;
        if (env.p === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = env.p;
    }
    return out;
}

test('Log out confirm page: drawn in the shared admin layout (one head, skip link, top bar, one main landmark, one heading)', async () => {
    const { html, status } = await adminLogoutPage({ signedIn: true });
    assert.equal(status, 200);
    assert.ok(html.includes(`<title>${pageTitle('Log out', { space: 'admin' })}</title>`), 'title from the one helper');
    assert.equal((html.match(/<title>/g) || []).length, 1);
    assert.equal((html.match(/<meta charset/g) || []).length, 1);
    for (const sheet of ['global.css', 'admin.css', 'admin-polish.css', 'admin-a11y.css']) assert.ok(html.includes(`href="/css/${sheet}"`), `${sheet} linked`);
    assert.match(html, /<a class="admin-skip-link" href="#admin-main">/);
    assert.match(html, /<header class="admin-topbar">/);
    assert.equal((html.match(/<main\b/g) || []).length, 1);
    assert.match(html, /<main id="admin-main" tabindex="-1" class="admin-auth-container">/);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
});

test('Log out confirm page: one POST to sign out, a Cancel link back to the dashboard, and no page for someone who is not signed in', async () => {
    const { html } = await adminLogoutPage({ signedIn: true });
    assert.match(html, /<form action="\/team\/admin\/logout" method="POST"><button class="admin-button" type="submit">Logout<\/button><\/form>/);
    assert.match(html, /<a class="admin-back-link" href="\/team\/admin\/dashboard">Cancel<\/a>/);
    const anonymous = await adminLogoutPage({ signedIn: false });
    assert.equal(anonymous.html, '', 'nothing drawn');
    assert.deepEqual(anonymous.redirect, [302, '/team/admin/login']);
});
