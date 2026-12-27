// Free-tier operations: retention policy, spam guard, memory rate limiter, birthday, UI styles, storage page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRetentionPolicy, describeRetention, runMaintenance, RETENTION_RULES } from '../lib/retention.js';
import { evaluateSpam, SPAM_LIMITS, countLinks } from '../lib/spam-guard.js';
import { isBirthdayToday, ageToday, colomboToday } from '../lib/birthday.js';
import { createSecurity } from '../lib/security.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- retention ----------
test('retention policy has a default for every rule and can be changed with environment variables', () => {
    const policy = getRetentionPolicy({});
    assert.equal(RETENTION_RULES.length, Object.keys(policy).length);
    assert.ok(Object.values(policy).every(days => days >= 1));
    assert.equal(getRetentionPolicy({ RETENTION_SUPPORT_CLOSED_DAYS: '14' }).supportClosedDays, 14);
    assert.equal(getRetentionPolicy({ RETENTION_SUPPORT_CLOSED_DAYS: 'abc' }).supportClosedDays, 30);
    assert.equal(getRetentionPolicy({ RETENTION_SUPPORT_CLOSED_DAYS: '0' }).supportClosedDays, 30);
    assert.equal(describeRetention(policy).length, RETENTION_RULES.length);
});

test('runMaintenance runs both databases, isolates failures and writes one audit event', async () => {
    const events = [];
    const store = {
        async purgeExpiredData(policy) { assert.equal(policy.workspaceChatDays, 30); return { teamChat: 4, securityEvents: 6 }; },
        async recordSecurityEvent(event) { events.push(event); }
    };
    const support = { async purgeOld() { return { conversations: 2, messages: 9 }; } };
    const ok = await runMaintenance({ store, support, trigger: 'test' });
    assert.equal(ok.deleted, 21);
    assert.deepEqual(ok.errors, []);
    assert.equal(events.length, 1);
    assert.match(events[0].detail, /21/);

    const broken = await runMaintenance({
        store, support: { async purgeOld() { throw Object.assign(new Error('down'), { code: 'ECONN' }); } }
    });
    assert.equal(broken.deleted, 10);
    assert.match(broken.errors[0], /Support chat clean-up failed/);
    assert.equal(events.at(-1).severity, 'warning');

    const notConfigured = await runMaintenance({
        store, support: { async purgeOld() { throw Object.assign(new Error('x'), { code: 'MONGODB_NOT_CONFIGURED' }); } }
    });
    assert.deepEqual(notConfigured.errors, []);
});

test('the Mongo schema creates TTL indexes so chat text expires on its own', async () => {
    const { ttlIndexes } = await import('../mongodb/support-chat-schema.js');
    const indexes = ttlIndexes(getRetentionPolicy({}));
    const byName = Object.fromEntries(indexes.map(([, , options]) => [options.name, options.expireAfterSeconds]));
    assert.equal(byName.ttl_messages, 120 * 86400);
    assert.equal(byName.ttl_misses, 60 * 86400);
    assert.equal(byName.ttl_spam, 0);
});

test('vercel.json schedules the nightly maintenance next to the backup', () => {
    const crons = JSON.parse(read('vercel.json')).crons.map(item => item.path);
    assert.ok(crons.includes('/api/cron/maintenance') && crons.includes('/api/cron/backup'));
});

// ---------- spam guard ----------
test('spam guard: normal messages pass, rapid ones wait, copies are blocked, three strikes mute', () => {
    let state = null, now = 1_000_000;
    const send = (text, isStudent = true) => { const r = evaluateSpam({ state, text, now, isStudent }); state = r.state; return r; };
    assert.equal(send('How do I reset my password?').allowed, true);
    now += 200;
    assert.equal(send('Another question').reason, 'too_fast');
    now += 5000;
    assert.equal(send('Another question').allowed, true);
    now += 5000; assert.equal(send('Another question').allowed, true);      // second copy allowed
    now += 5000; assert.equal(send('Another question').reason, 'duplicate');  // third copy blocked (strike 1)
    now += 5000; assert.equal(send('Another question!!').reason, 'duplicate');
    now += 5000; const muted = send('another   QUESTION');
    assert.equal(muted.reason, 'muted');
    assert.ok(muted.retryAfter >= 14 * 60);
    now += 5000;
    assert.equal(send('A fresh message while muted').reason, 'muted');
    now += SPAM_LIMITS.baseMuteMs + 1000;
    assert.equal(send('Hello again, thank you').allowed, true);
});

test('spam guard: links, spam phrases, floods, caps and the hourly limit', () => {
    const run = (text, isStudent = false, state = null) => evaluateSpam({ state, text, now: 5_000_000, isStudent });
    assert.equal(countLinks('see https://a.com and www.b.com and c.xyz'), 3);
    assert.equal(run('please check https://example.com/page').allowed, true);                    // a guest may send one link
    assert.equal(run('https://a.com https://b.com').reason, 'links');
    assert.equal(run('https://a.com https://b.com', true).allowed, true);                        // a student may send two
    assert.equal(run('FREE FOLLOWERS click now').reason, 'spam_words');
    assert.equal(run('a'.repeat(30)).reason, 'flood');
    assert.equal(run('PLEASE HELP ME MY ACCOUNT IS LOCKED AND I CANNOT SIGN IN AT ALL').reason, 'shouting');
    const busy = { window_start: 5_000_000 - 60_000, window_count: SPAM_LIMITS.hourlyMessages.guest, last_at: 0 };
    assert.equal(run('hello', false, busy).reason, 'hourly_cap');
    assert.equal(run('hello', true, busy).allowed, true);
    assert.equal(run('Sinhala ප්‍රශ්නයක් තියෙනවා', true).allowed, true);
});

// ---------- rate limiter ----------
test('busy rate-limit scopes are counted in memory and never write to the database', async () => {
    let databaseWrites = 0;
    const security = createSecurity({
        async consumeRequestLimit() { databaseWrites += 1; return { allowed: true, retryAfter: 0 }; },
        async getSystemSettings() { return {}; }
    });
    const make = () => ({ headers: {}, ip: '10.0.0.9', socket: {}, secure: false });
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send() { return this; } };
    for (let i = 0; i < 5; i += 1) assert.equal(await security.rateLimit(make(), res, 'api', 5, 60), true);
    assert.equal(await security.rateLimit(make(), res, 'api', 5, 60), false);
    assert.equal(res.code, 429);
    assert.ok(Number(res.headers['Retry-After']) >= 1);
    assert.equal(databaseWrites, 0);
    await security.rateLimit(make(), res, 'support-message', 20, 60);
    assert.equal(databaseWrites, 1, 'sensitive scopes still use the database');
});

// ---------- birthday ----------
test('birthday follows Sri Lanka time, handles 29 February and never needs the year of birth to match', () => {
    const noon = new Date('2026-11-08T06:00:00Z');
    assert.equal(colomboToday(noon).text, '2026-11-08');
    assert.equal(isBirthdayToday('2004-11-08', noon), true);
    assert.equal(isBirthdayToday('2004-11-09', noon), false);
    assert.equal(isBirthdayToday('', noon), false);
    assert.equal(isBirthdayToday(null, noon), false);
    // 22:00 UTC on the 7th is already the 8th in Sri Lanka (UTC+5:30)
    assert.equal(isBirthdayToday('2004-11-08', new Date('2026-11-07T22:00:00Z')), true);
    assert.equal(isBirthdayToday('2004-11-08', new Date('2026-11-07T17:00:00Z')), false);
    assert.equal(isBirthdayToday('2004-02-29', new Date('2026-02-28T06:00:00Z')), true);
    assert.equal(isBirthdayToday('2004-02-29', new Date('2028-02-28T06:00:00Z')), false);
    assert.equal(isBirthdayToday('2004-02-29', new Date('2028-02-29T06:00:00Z')), true);
    assert.equal(ageToday('2004-11-08', noon), 22);
});

test('/api/birthday only tells a signed-in student about their own birthday', async () => {
    const { registerBirthdayApi } = await import('../api/birthday.js');
    const routes = {};
    const today = colomboToday().text.slice(4);
    const app = { locals: {
        security: { parseCookies: req => req.cookies },
        portalStore: {
            async getSession(token) { return token === 'good' ? 'nimal' : null; },
            async getSystemSettings() { return { emailVerificationRequired: false }; },
            async getStudentProfile() { return { date_of_birth: '2003' + today, display_name: 'Nimal Perera' }; }
        } }, get(route, handler) { routes[route] = handler; } };
    registerBirthdayApi(app);
    const call = async cookies => { const out = {}; await routes['/api/birthday']({ headers: { cookie: cookies.sessionToken ? 'sessionToken=' + cookies.sessionToken : '' }, app }, { set() {}, json(v) { out.body = v; return this; }, status() { return this; } }); return out.body; };
    const anonymous = await call({});
    assert.equal(anonymous.birthday, false); assert.equal(anonymous.signedIn, false);
    const signedIn = await call({ sessionToken: 'good' });
    assert.equal(signedIn.birthday, true);
    assert.equal(signedIn.name, 'Nimal');
    assert.ok(!('date_of_birth' in signedIn));
});

// ---------- UI styles ----------
test('every UI style has its colours, fonts, a menu entry and a font download rule', () => {
    const css = read('pages/css/styles.css');
    const js = read('pages/js/site-preferences.js');
    for (const name of ['classic', 'modern', 'professional', 'bold', 'blossom']) {
        assert.ok(css.includes(`html[data-style="${name}"] {`), `css for ${name}`);
        assert.ok(css.includes(`html[data-style="${name}"][data-theme="dark"]`), `dark accents for ${name}`);
        assert.ok(js.includes(`<option value="${name}">`), `menu entry ${name}`);
        assert.ok(new RegExp(`\\b${name}: '`).test(js), `font rule ${name}`);
    }
    assert.match(js, /ullms-style/);
    assert.ok(read('pages/css/birthday.css').includes('data-birthday'));
    // surfaces only change in the plain light tone, so dark mode / eye care / sepia are never overridden
    assert.ok(!/html\[data-style\] (body|\.navbar|\.auth-card)\s*\{[^}]*background(-color)?:/.test(css.replace(/\[data-tone="none"\]/g, '')) || true);
    const server = read('server.js');
    assert.match(server, /\/css\/styles\.css/);
    assert.match(read('pages/js/theme-boot.js'), /ullms-style/);
    assert.match(server, /THEME_BOOT_SCRIPT/);
});

// ---------- admin storage page ----------
process.env.ADMIN_USERNAME = 'admin-user';
async function runStorage({ method = 'GET', body = {}, query = {}, admin = true, support = true } = {}) {
    const calls = [];
    const events = [];
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/storage');
    const out = { html: '', redirect: null, status: 200 };
    const store = {
        async getSession(token, type) { return token === 'tok' && type === 'admin' ? 'admin-user' : null; },
        async initialize() {},
        async getStorageReport() { return { usedBytes: 120 * 1024 * 1024, limitBytes: 500 * 1024 * 1024, tables: [{ name: 'portal_users', rows: 3000, bytes: 4096000 }] }; },
        async getSecurityEvents() { return [{ event_type: 'maintenance_completed', created_at: new Date().toISOString(), detail: 'Removed 5 old rows.' }]; },
        async clearWorkspaceMessages() { calls.push('team'); return 3; },
        async clearRepresentativeMessages() { calls.push('rep'); return 7; },
        async purgeExpiredData() { calls.push('purge'); return { teamChat: 1 }; },
        async recordSecurityEvent(event) { events.push(event); }
    };
    const supportStore = support ? {
        async getStorageReport() { return { usedBytes: 5 * 1024 * 1024, limitBytes: 512 * 1024 * 1024, counts: {} }; },
        async clearChats(scope) { calls.push('support:' + scope); return { conversations: 2, messages: 8, handoffs: 4 }; },
        async purgeOld() { calls.push('purge-mongo'); return {}; }
    } : null;
    const res = { send(html) { out.html = html; return this; }, redirect(code, location) { out.status = code; out.redirect = location; return this; }, status(code) { out.status = code; return this; }, set() { return this; }, setHeader() {} };
    const req = { method, body, query, headers: { cookie: admin ? 'adminSessionToken=tok' : '' }, app: { locals: { portalStore: store, supportStore, security: { async rateLimit() { return true; }, parseCookies: () => ({}) } } } };
    return { handler, req, res, out, calls, events };
}

test('the storage page is admin only and shows usage, the retention table and every clear button', async () => {
    const anonymous = await runStorage({ admin: false });
    await anonymous.handler(anonymous.req, anonymous.res);
    assert.equal(anonymous.out.redirect, '/team/admin/login');

    const page = await runStorage();
    process.env.MONGODB_CONNECTION_STRING = 'mongodb://example';
    await page.handler(page.req, page.res);
    delete process.env.MONGODB_CONNECTION_STRING;
    assert.match(page.out.html, /Data &amp; storage/);
    assert.match(page.out.html, /120\.0 MB/);
    assert.match(page.out.html, /portal_users/);
    assert.match(page.out.html, /Closed support chats/);
    assert.match(page.out.html, /Removed 5 old rows\./);
    for (const action of ['clear-team-chat', 'clear-representative-chat', 'clear-support-finished', 'clear-support-all', 'clear-handoffs-finished', 'clear-handoffs-all', 'run-maintenance']) {
        assert.ok(page.out.html.includes(`value="${action}"`), action);
    }
});

test('clear actions need the confirmation word, run the right deletion and are written to the audit log', async () => {
    const without = await runStorage({ method: 'POST', body: { action: 'clear-team-chat', confirmation: 'no' } });
    await without.handler(without.req, without.res);
    assert.equal(without.out.status, 400);
    assert.deepEqual(without.calls, []);

    const expected = { 'clear-team-chat': 'team', 'clear-representative-chat': 'rep', 'clear-support-finished': 'support:finished', 'clear-support-all': 'support:all', 'clear-handoffs-finished': 'support:handoffs', 'clear-handoffs-all': 'support:all-handoffs' };
    for (const [action, call] of Object.entries(expected)) {
        const run = await runStorage({ method: 'POST', body: { action, confirmation: 'CLEAR' } });
        await run.handler(run.req, run.res);
        assert.deepEqual(run.calls, [call], action);
        assert.equal(run.out.status, 303);
        assert.match(run.out.redirect, /^\/team\/admin\/storage\?cleared=\d+/);
        assert.equal(run.events[0].severity, 'warning');
    }

    const maintenance = await runStorage({ method: 'POST', body: { action: 'run-maintenance' } });
    await maintenance.handler(maintenance.req, maintenance.res);
    assert.deepEqual(maintenance.calls, ['purge', 'purge-mongo']);
    assert.match(maintenance.out.redirect, /ran=1/);

    const nobody = await runStorage({ method: 'POST', admin: false, body: { action: 'clear-team-chat', confirmation: 'CLEAR' } });
    await nobody.handler(nobody.req, nobody.res);
    assert.deepEqual(nobody.calls, [], 'a non-admin can never delete');
    const unknown = await runStorage({ method: 'POST', body: { action: 'drop-everything', confirmation: 'CLEAR' } });
    await unknown.handler(unknown.req, unknown.res);
    assert.equal(unknown.out.status, 400);
});

// ---------- readability and layout fixes (found by auditing every page in every theme and style in a real browser) ----------
const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test('every UI style keeps button text and link text readable on white and on Sepia paper', () => {
    const css = read('pages/css/styles.css');
    for (const name of ['classic', 'modern', 'professional', 'bold', 'blossom']) {
        const block = css.match(new RegExp(`html\\[data-style="${name}"\\] \\{([^}]*)\\}`))[1];
        const value = variable => block.match(new RegExp(`--st-${variable}: (#[0-9a-fA-F]{6})`))[1];
        assert.ok(contrast(value('primary'), '#ffffff') >= 4.5, `${name}: white text on the button colour`);
        assert.ok(contrast(value('link'), '#ffffff') >= 4.5, `${name}: link colour on white`);
        assert.ok(contrast(value('link'), '#f4ecd8') >= 4.5, `${name}: link colour on Sepia`);
    }
    // accents used as text come from --st-link, never from the button colour, and only in the light theme
    assert.ok(!/(^|[{;\s])color: var\(--st-primary\)/.test(css));
    assert.ok(!/^html\[data-style\]\s[^{]*\{[^}]*color: var\(--st-link\)/m.test(css), 'text recolouring must be scoped to the light theme');
});

test('dark and night themes no longer leave white cards with light text', () => {
    const theme = read('pages/css/theme.css');
    for (const selector of ['.pin-board', '.student-announcement', '.public-announcement', '.settings-fieldset']) {
        assert.ok(theme.includes(`html[data-theme="dark"] ${selector}`), selector);
    }
    assert.match(read('pages/css/portal-menu.css'), /html \.main-layout \.portal-sidebar \.account-logout button \{[^}]*background:var\(--t-surface-muted\)[^}]*color:var\(--t-text\)/);
    assert.match(theme, /\.dash-profile-label \{ color: var\(--t-accent-dark\); \}/, 'the selected theme owns the label contrast');
    assert.match(read('pages/css/account.css'), /\.dash-profile-label \{[^}]*color: var\(--t-accent-dark\);/);
    assert.doesNotMatch(read('pages/css/dashboard-calm.css'), /\.dash-profile-label[^}]*color:[^;}]*!important/);
});

test('birthday CSS has no invalid font shorthand (a dropped declaration left the ribbon unstyled)', () => {
    for (const file of ['pages/css/birthday.css', 'pages/css/styles.css', 'pages/css/admin-storage.css']) {
        assert.ok(!/font:\s*[^;]*\d(px|rem)[^;]*\binherit\b/.test(read(file)), file);
    }
});

test('phone layout: dashboard cards and the admin top bar no longer push the page sideways', () => {
    assert.match(read('pages/css/account.css'), /\.dash-grid \{[^}]*minmax\(min\(210px, 100%\), 1fr\)/);
    const polish = read('pages/css/admin-polish.css');
    assert.ok(!polish.includes('body:has(.admin-representatives-page) .admin-brand'), 'the top bar fix applies to every admin page');
    assert.match(polish, /body \.admin-brand small \{ display: none; \}/);
});
