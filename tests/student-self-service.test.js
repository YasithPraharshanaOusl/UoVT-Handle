// Tests for: student dashboard, deactivate / delete own account, self-deactivated accounts coming back, new themes.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SALT = 'abcdef0123456789';
const PASSWORD = 'correct-horse-1';
const HASH = scryptSync(PASSWORD, SALT, 64).toString('hex');

function harness(overrides = {}) {
    const calls = [];
    const user = { username: 'nimal', salt: SALT, passwordHash: HASH, account_active: true, accountApproved: true, accountLocked: false, emailVerified: true };
    const store = {
        getSession: async () => 'nimal',
        getSystemSettings: async () => ({ emailVerificationRequired: false, requireAdminApproval: false }),
        getStudentProfile: async () => ({
            username: 'nimal', display_name: 'Nimal', university_index_no: 'ET2024001', department: 'BST', faculty: 'Engineering Technology',
            university: 'ULLMS', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01',
            university_email: 'n@example.com', terms_accepted_at: '2026-01-01', telephone: null
        }),
        getStudentActivity: async () => ({ created_at: new Date(Date.now() - 10 * 86400000), previous_login_at: null, login_count: 3 }),
        getStudentAnnouncements: async () => [{ id: 7, severity: 'warning', title: 'Exam notice', message: 'Read the timetable.' }],
        getPortalDatabase: async () => ({
            lectureVideo: { 2: [{ title: 'Maths', links: [{ type: 'yt', label: 'a', url: 'https://x.y' }, { type: 'yt', label: 'b', url: 'https://x.z' }] }] },
            pastPaper: {}, lecturePresenNote: {}, shortNote: {}
        }),
        findUser: async () => user,
        selfDeactivateAccount: async name => { calls.push(['deactivate', name]); return true; },
        deleteUser: async name => { calls.push(['delete', name]); return true; },
        recordSecurityEvent: async event => { calls.push(['event', event.eventType]); },
        ...overrides
    };
    const security = { rateLimit: async () => true, identify: () => ({ deviceHash: 'dev' }) };
    return { store, calls, security };
}

async function run(action, { method = 'GET', body = {}, query = {}, ...rest } = {}) {
    const { store, calls, security } = harness(rest.storeOverrides);
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('account');
    const out = { html: '', status: 200, redirect: null, headers: {} };
    const res = {
        send(body) { out.html = body; return this; },
        status(code) { out.status = code; return this; },
        redirect(code, location) { out.status = code; out.redirect = location; return this; },
        setHeader(name, value) { out.headers[name] = value; }
    };
    const req = { method, body, query, params: { action }, headers: { cookie: 'sessionToken=abc' }, secure: true, app: { locals: { portalStore: store, security } } };
    await handler(req, res);
    return { ...out, calls };
}

test('dashboard is a frame: no numbers in the page (they come from GET /api/student/dashboard), the welcome-back note stays', async () => {
    const page = await run('dashboard');
    assert.equal(page.status, 200);
    assert.equal(page.headers['Cache-Control'], 'private, no-cache', 'a frame without personal data: the browser may keep it for Back (portal-menu.js re-checks the session)');
    for (const id of ['dashName', 'dashProfile', 'dashStats', 'dashCategories', 'dashPins', 'dashBars', 'menuNotices', 'menuCategories']) assert.match(page.html, new RegExp('id="' + id + '"'));
    assert.match(page.html, /\/js\/portal-menu\.js[\s\S]*\/js\/dashboard\.js/);
    assert.doesNotMatch(page.html, /Total sign-ins|10 days|Exam notice/);
    const back = await run('dashboard', { query: { welcome: 'back' } });
    assert.match(back.html, /Your account has been reactivated/);
});

test('learning pages are a frame (the active announcements come from GET /api/student/portal) and may be kept only privately by the browser', async () => {
    const page = await run('learn', { query: { class: 'lectureVideo', semNumber: '2' } });
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.html, /Exam notice/);
    assert.match(page.html, /id="menuNotices"/);
    assert.equal(page.headers['Cache-Control'], 'private, no-cache', 'a frame without personal data: the browser may keep it for Back (portal-menu.js re-checks the session)');
});

test('dashboard sends signed-out visitors to the login page', async () => {
    const page = await run('dashboard', { storeOverrides: { getSession: async () => null } });
    assert.equal(page.redirect, '/account/login');
});

test('student login and signup render the separate campus-auth theme and keep their form contracts', async () => {
    const login = await run('login', {
        storeOverrides: { getSession: async () => null },
        query: { next: '/team/representative' }
    });
    assert.match(login.html, /class="student-auth-page student-auth-login"/);
    assert.match(login.html, /Your study space is waiting|YOUR STUDY SPACE IS WAITING/);
    assert.match(login.html, /action="\/account\/login"/);
    assert.match(login.html, /name="username"/);
    assert.match(login.html, /name="password"/);
    assert.match(login.html, /\/css\/account\.css/);
    assert.doesNotMatch(login.html, /\/css\/representative\.css/);

    const signup = await run('signup', { storeOverrides: { getSession: async () => null } });
    assert.match(signup.html, /class="student-auth-page student-auth-signup"/);
    assert.match(signup.html, /Your next chapter starts here/);
    assert.match(signup.html, /action="\/account\/signup"/);
    assert.match(signup.html, /data-organization-form/);
    assert.match(signup.html, /name="universityId"/);
    assert.match(signup.html, /name="facultyId"/);
    assert.match(signup.html, /name="departmentId"/);
    assert.match(signup.html, /name="termsAccepted"/);
    assert.doesNotMatch(signup.html, /\/css\/representative\.css/);

    const sharedNavigation = html => html.match(/<nav class="navbar">[\s\S]*?<\/nav>/)[0];
    assert.equal(sharedNavigation(login.html), sharedNavigation(signup.html));
    const accountCss = fs.readFileSync(path.join(root, 'pages/css/account.css'), 'utf8');
    assert.doesNotMatch(accountCss, /\.student-auth-page\s+\.(?:navbar|nav-container|logo|nav-links)\b/);
});

test('settings page offers deactivate and delete', async () => {
    const page = await run('settings');
    assert.match(page.html, /name="section" value="deactivate"/);
    assert.match(page.html, /name="section" value="delete"/);
});

test('deactivate needs the right password, then signs the student out', async () => {
    const wrong = await run('settings', { method: 'POST', body: { section: 'deactivate', confirmPassword: 'nope' } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.calls.some(call => call[0] === 'deactivate'), false);

    const ok = await run('settings', { method: 'POST', body: { section: 'deactivate', confirmPassword: PASSWORD } });
    assert.equal(ok.redirect, '/account/login?deactivated=1');
    assert.deepEqual(ok.calls[0], ['deactivate', 'nimal']);
    assert.match(ok.headers['Set-Cookie'], /Max-Age=0/);
});

test('delete needs the password AND the word DELETE', async () => {
    const noWord = await run('settings', { method: 'POST', body: { section: 'delete', confirmPassword: PASSWORD, confirmText: 'delete me' } });
    assert.equal(noWord.status, 400);
    assert.equal(noWord.calls.some(call => call[0] === 'delete'), false);

    const wrongPassword = await run('settings', { method: 'POST', body: { section: 'delete', confirmPassword: 'bad', confirmText: 'DELETE' } });
    assert.equal(wrongPassword.status, 400);
    assert.equal(wrongPassword.calls.some(call => call[0] === 'delete'), false);

    const ok = await run('settings', { method: 'POST', body: { section: 'delete', confirmPassword: PASSWORD, confirmText: 'DELETE' } });
    assert.equal(ok.redirect, '/account/login?deleted=1');
    assert.deepEqual(ok.calls[0], ['delete', 'nimal']);
});

test('a self-deactivated student is reactivated by signing in; an admin-disabled one is not', async () => {
    const security = {
        checkThrottle: async () => ({ blocked: false }), recordFailure: async () => ({}), recordSuccess: async () => {},
        rateLimit: async () => true, identify: () => ({ deviceHash: 'dev' })
    };
    async function login(userExtra, query = {}) {
        const calls = [];
        const store = {
            getSystemSettings: async () => ({ emailVerificationRequired: false }),
            findUser: async () => ({ username: 'nimal', salt: SALT, passwordHash: HASH, accountApproved: true, accountLocked: false, emailVerified: true, ...userExtra }),
            reactivateSelfDeactivated: async () => { calls.push('reactivate'); return true; },
            clearLoginFailures: async () => {}, createSession: async () => { calls.push('session'); },
            recordStudentLogin: async () => { calls.push('recorded'); }
        };
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('account');
        const out = { html: '', redirect: null };
        const res = { send(body) { out.html = body; return this; }, status() { return this; }, setHeader() {}, redirect(code, location) { out.redirect = location; return this; } };
        await handler({ method: 'POST', body: { username: 'nimal', password: PASSWORD }, query, params: { action: 'login' }, headers: {}, secure: true, app: { locals: { portalStore: store, security } } }, res);
        return { ...out, calls };
    }
    const paused = await login({ account_active: false, selfDeactivatedAt: new Date() });
    assert.equal(paused.redirect, '/account/dashboard?welcome=back');
    assert.deepEqual(paused.calls, ['reactivate', 'session', 'recorded']);

    const adminDisabled = await login({ account_active: false, selfDeactivatedAt: null });
    assert.equal(adminDisabled.redirect, null);
    assert.match(adminDisabled.html, /has been disabled/);

    const representative = await login({ account_active: true, selfDeactivatedAt: null }, { next: '/team/representative' });
    assert.equal(representative.redirect, '/team/representative');
});

test('rose and lavender themes are offered and styled', () => {
    const script = fs.readFileSync(path.join(root, 'pages/js/site-preferences.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'pages/css/theme.css'), 'utf8');
    for (const theme of ['rose', 'lavender']) {
        assert.ok(script.includes(`value="${theme}"`));
        assert.ok(css.includes(`html[data-tone="${theme}"]`));
    }
});

test('language preferences populate the language selector, not the support topic selector', () => {
    const script = fs.readFileSync(path.join(root, 'pages/js/site-preferences.js'), 'utf8');
    assert.match(script, /<select class="site-language-select" aria-label="Choose language"><\/select>/);
    assert.match(script, /panel\.querySelector\('\.site-language-select'\)/);
    assert.doesNotMatch(script, /const language = controls\.querySelector\('select'\)/);
});

test('site language translation is disabled only on the Admin Translator route', () => {
    const script = fs.readFileSync(path.join(root, 'pages/js/site-preferences.js'), 'utf8');
    const translator = fs.readFileSync(path.join(root, 'pages/js/site-translator.js'), 'utf8');
    assert.match(script, /window\.location\.pathname === '\/team\/admin\/translator'/);
    assert.match(script, /disabledOnPage: translationDisabledOnPage/);
    assert.match(translator, /if \(options\.disabledOnPage\) \{\s+document\.documentElement\.lang = 'en';\s+activeTranslations = \{\};\s+if \(observer\) observer\.disconnect\(\);\s+return;/);
    assert.match(script, /language\.addEventListener\('change', \(\) => applyLanguage\(language\.value\)\)/);
});

test('support panel offers retry when its status endpoint is unavailable', () => {
    const script = fs.readFileSync(path.join(root, 'pages/js/support-widget.js'), 'utf8');
    assert.match(script, /data-support-retry hidden>Retry connection/);
    assert.match(script, /supportRetry\.hidden = !\(support\.mode === 'off' && support\.canRetry\)/);
    assert.match(script, /supportRetry\.addEventListener\('click', \(\) => \{\s+supportRetry\.disabled = true;\s+setSupportMessage\('Reconnecting to support…'\);\s+checkSupportStatus\(\)\.finally\(\(\) => \{ supportRetry\.disabled = false; \}\);/);
    assert.match(script, /support\.mode = 'ready'; support\.canRetry = false;/, 'a working status check takes the retry button away');
});
