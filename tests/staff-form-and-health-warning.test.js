// Tests for: show/hide password and strength hint on the staff account forms, and the default-details warning in the deep health check (ACC-12 rest).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { staffAccountForm, passwordStrength, STAFF_FORM_SCRIPT } from '../lib/staff-account-form.js';
import { checkNewCredentials } from '../lib/staff-credentials.js';
import { deepHealth } from '../lib/health.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const adminCls = { card: 'admin-management-card', note: 'admin-page-intro', alert: 'admin-alert error', field: 'admin-form-group', input: '', button: 'admin-button', split: true };
const devCls = { card: 'dev-card', note: 'dev-login-note', alert: 'dev-alert is-error', field: 'dev-field', input: 'dev-input', button: 'dev-btn' };

test('strength hint: too short, needs letter and digit, easy to guess, username inside, then three good levels', () => {
    assert.deepEqual(passwordStrength(''), { level: 0, text: '' });
    assert.match(passwordStrength('abc1').text, /8 more characters/);
    assert.match(passwordStrength('abcdefghijk1').text, /acceptable|Acceptable/i);
    assert.match(passwordStrength('abcdefghijklmn').text, /letter and one digit/);
    assert.match(passwordStrength('111111111111a').text, /easy to guess/);
    assert.match(passwordStrength('MyNameIsSamantha1', 'samantha').text, /username/);
    assert.equal(passwordStrength('abcdefghijk1').level, 1);
    assert.equal(passwordStrength('abcdefghijklm1').level, 2);
    assert.equal(passwordStrength('correct-horse-battery9').level, 3);
    assert.match(passwordStrength('x1').text, /10 more characters/);
    assert.match(passwordStrength('password12345').text, /common words/);
    assert.equal(passwordStrength('a-long-and-unusual-admin-phrase-42').level, 3, 'a long phrase may contain a common word');
    assert.match(passwordStrength('abcdefghijk').text, /1 more character needed/);
});

test('the hint never says "acceptable" for a password the server refuses (same rules, shorter list)', () => {
    const samples = ['short1', 'allletterslong', '123456789012345', 'aaaaaaaaaaaa1', 'password12345', 'Tr0ub4dor-and-three', 'blue-river-stone-77', 'x'.repeat(13) + '9'];
    for (const password of samples) {
        const hint = passwordStrength(password, 'somebody');
        const refused = checkNewCredentials({ role: 'admin', username: 'somebody', password, env: { ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'b' } }).length > 0;
        if (hint.level > 0 && refused) {
            // the only things the hint does not know are the default details and the other account: those are not in `samples`
            assert.fail(`hint accepted "${password}" but the server refuses it`);
        }
    }
});

test('the form: a show/hide button on the three password fields (not the token), live hints, no button inside a label', () => {
    for (const [cls, withToken] of [[adminCls, false], [devCls, true]]) {
        const html = staffAccountForm({ action: '/x', username: 'sam', cls, withToken });
        assert.equal((html.match(/<button class="staff-show-password"/g) || []).length, 3, 'current, new and confirm only');
        for (const id of ['currentPassword', 'password', 'confirm']) assert.match(html, new RegExp(`data-staff-toggle aria-controls="${id}" aria-pressed="false">Show</button>`));
        if (withToken) assert.match(html, /<input class="dev-input" id="verifyToken" name="verifyToken" type="password"/);
        assert.doesNotMatch(html, /aria-controls="verifyToken"/);
        assert.match(html, /id="staffStrength"[^>]*role="status"[^>]*aria-live="polite"/);
        assert.match(html, /id="staffMatch"[^>]*role="status"[^>]*aria-live="polite"/);
        assert.match(html, /aria-describedby="staffStrength"/);
        assert.match(html, /<form [^>]*data-staff-account>/);
        assert.doesNotMatch(html, /<label[^>]*>[^<]*<(?:input|button)/, 'no control inside a label: every label uses for=');
        assert.equal((html.match(/<label /g) || []).length, (html.match(/<label for=/g) || []).length);
        assert.equal((html.match(/<label/g) || []).length, withToken ? 5 : 4);
        assert.match(html, /autocomplete="new-password"/);
    }
});

test('the form keeps escaping: a hostile username cannot break the page', () => {
    const html = staffAccountForm({ action: '/x', username: '"><script>alert(1)</script>', cls: adminCls });
    assert.ok(!html.includes('"><script>alert(1)'));
    assert.match(html, /&lt;script&gt;/);
});

function fakeElement(extra = {}) {
    const listeners = {}, attrs = {};
    return Object.assign({
        value: '', type: 'password', textContent: '',
        addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
        setAttribute(key, value) { attrs[key] = value; },
        getAttribute(key) { return attrs[key]; },
        fire(name) { (listeners[name] || []).forEach(fn => fn()); }
    }, extra);
}

test('the page script: Show / Hide switches the field type and the label, and the hints follow typing', () => {
    const password = fakeElement(), confirm = fakeElement(), user = fakeElement({ type: 'text' });
    const strength = fakeElement({ type: 'status' }), match = fakeElement({ type: 'status' });
    const toggle = fakeElement({ type: 'button', textContent: 'Show' });
    toggle.setAttribute('aria-controls', 'password');
    const byId = { password, confirm, username: user };
    const form = {
        querySelectorAll: selector => selector === '[data-staff-toggle]' ? [toggle] : [],
        querySelector: selector => ({ '#password': password, '#confirm': confirm, '#username': user, '[data-staff-strength]': strength, '[data-staff-match]': match })[selector] || null
    };
    const document = { querySelectorAll: selector => selector === 'form[data-staff-account]' ? [form] : [], getElementById: id => byId[id] || null };
    vm.runInNewContext(STAFF_FORM_SCRIPT, { document });

    toggle.fire('click');
    assert.equal(password.type, 'text'); assert.equal(toggle.textContent, 'Hide'); assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    toggle.fire('click');
    assert.equal(password.type, 'password'); assert.equal(toggle.textContent, 'Show'); assert.equal(toggle.getAttribute('aria-pressed'), 'false');

    password.value = 'abc1'; password.fire('input');
    assert.match(strength.textContent, /more characters/); assert.equal(strength.getAttribute('data-level'), '0');
    password.value = 'correct-horse-battery9'; password.fire('input');
    assert.equal(strength.textContent, 'Strong password.'); assert.equal(strength.getAttribute('data-level'), '3');
    confirm.value = 'correct-horse'; confirm.fire('input');
    assert.match(match.textContent, /not the same yet/); assert.equal(match.getAttribute('data-same'), 'false');
    confirm.value = 'correct-horse-battery9'; confirm.fire('input');
    assert.match(match.textContent, /are the same/); assert.equal(match.getAttribute('data-same'), 'true');
    user.value = 'horse-battery'; user.fire('input');
    assert.match(strength.textContent, /username/);
});

test('the page script is harmless where the form is missing, and sends nothing anywhere', () => {
    vm.runInNewContext(STAFF_FORM_SCRIPT, { document: { querySelectorAll: () => [], getElementById: () => null } });
    assert.doesNotMatch(STAFF_FORM_SCRIPT, /fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|console\./);
});

test('the styles for the button and the hints exist in the shared stylesheet, with tokens only', () => {
    const css = read('pages/css/admin-a11y.css');
    for (const selector of ['.staff-password-row', '.staff-show-password', '.staff-hint']) assert.ok(css.includes(selector), selector);
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\([^)]*\)/g, 'var(--x)');
    assert.equal((stripped.match(/#[0-9a-fA-F]{3,8}\b(?![\w-])/g) || []).length, 0, 'no raw colours');
    assert.match(read('lib/admin-layout.js'), /admin-a11y\.css/);
    assert.match(read('lib/developer-ui.js'), /admin-a11y\.css/);
});

test('both account pages use the shared form (so both get the buttons and hints)', () => {
    assert.match(read('pages/team/admin/account.jsx'), /staffAccountForm\(/);
    assert.match(read('pages/team/develop/account.jsx'), /staffAccountForm\(/);
});

const postgresOn = { DATABASE_URL: 'postgres://example' };
const postgresOk = async () => {};

test('deep health: a role that still uses the default is a warning, not a failure', async () => {
    const report = await deepHealth({ pingPostgres: postgresOk, env: postgresOn, staffDefaults: async () => ({ admin: true, developer: false }) });
    assert.equal(report.ok, true);
    assert.deepEqual(report.staff, { admin: 'default', developer: 'own' });
    assert.equal(report.warnings.length, 1);
    assert.match(report.warnings[0], /^The admin still signs in with the default details/);
});

test('deep health: both roles on their own details gives no warnings', async () => {
    const report = await deepHealth({ pingPostgres: postgresOk, env: postgresOn, staffDefaults: async () => ({ admin: false, developer: false }) });
    assert.deepEqual(report.staff, { admin: 'own', developer: 'own' });
    assert.deepEqual(report.warnings, []);
});

test('deep health: without the option (the public /status page) there is no staff part at all', async () => {
    const report = await deepHealth({ pingPostgres: postgresOk, env: postgresOn });
    assert.equal('staff' in report, false);
    assert.equal('warnings' in report, false);
});

test('deep health: a failing or hanging read says "unknown", never an error text, and does not fail the check', async () => {
    const failing = await deepHealth({ pingPostgres: postgresOk, env: postgresOn, staffDefaults: async () => { throw new Error('connection string postgres://user:secret@host'); } });
    assert.deepEqual(failing.staff, { admin: 'unknown', developer: 'unknown' });
    assert.equal(failing.ok, true);
    assert.ok(!JSON.stringify(failing).includes('secret'));
    const hanging = await deepHealth({ pingPostgres: postgresOk, env: postgresOn, timeoutMs: 30, staffDefaults: () => new Promise(() => {}) });
    assert.deepEqual(hanging.staff, { admin: 'unknown', developer: 'unknown' });
});

test('deep health: the staff read is skipped when no database is set up, and the answer holds no names or passwords', async () => {
    let called = false;
    // In production nothing is assumed, so an empty environment means "no database". (In development an empty environment means the local MySQL.)
    const report = await deepHealth({ pingPostgres: postgresOk, env: { NODE_ENV: 'production' }, staffDefaults: async () => { called = true; return { admin: true, developer: true }; } });
    assert.equal(called, false);
    assert.equal('staff' in report, false);
    const withNames = await deepHealth({ pingPostgres: postgresOk, env: postgresOn, staffDefaults: async () => ({ admin: true, developer: true, username: 'root', password: 'hunter2' }) });
    assert.ok(!JSON.stringify(withNames).includes('hunter2') && !JSON.stringify(withNames).includes('root'));
});

test('server: only the developer-only deep check passes staffDefaults; the public status check does not', () => {
    const server = read('server.js');
    const deep = server.slice(server.indexOf('async function sendDeepHealth'), server.indexOf("app.get('/healthz'"));
    assert.match(deep, /staffDefaults:/);
    assert.match(deep, /usingDefaults\('admin'\)/);
    assert.match(deep, /usingDefaults\('developer'\)/);
    const status = server.slice(server.indexOf('app.locals.statusChecker'), server.indexOf("app.get('/sitemap.xml'"));
    assert.doesNotMatch(status, /staffDefaults/);
});
