// Tests for: remembered student session for the chat poll, adaptive poll waits with jitter, translator and display panel loaded on demand, dev files.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createSessionCache } from '../lib/session-cache.js';
import { registerSupportApi } from '../api/support.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- session cache ----------
test('session cache: a found user is remembered, a miss is not, and the entry ends after the window', () => {
    let time = 1000;
    const cache = createSessionCache({ ttlMs: 45000, now: () => time });
    assert.equal(cache.get('tok', 'student'), undefined);
    cache.set('tok', 'student', 'kasun');
    assert.equal(cache.get('tok', 'student'), 'kasun');
    assert.equal(cache.get('tok', 'admin'), undefined, 'the session type is part of the key');
    cache.set('other', 'student', null);
    assert.equal(cache.get('other', 'student'), undefined, 'a miss is never stored');
    time += 44999; assert.equal(cache.get('tok', 'student'), 'kasun');
    time += 2; assert.equal(cache.get('tok', 'student'), undefined, 'gone after the window');
    assert.equal(cache.size, 0, 'the expired entry is removed');
});

test('session cache: forget and clear work, the token itself is never a key, and the size is capped', () => {
    const cache = createSessionCache({ maxEntries: 3 });
    cache.set('a', 'student', 'u1'); cache.set('b', 'student', 'u2');
    cache.forget('a', 'student');
    assert.equal(cache.get('a', 'student'), undefined);
    assert.equal(cache.get('b', 'student'), 'u2');
    cache.clear();
    assert.equal(cache.size, 0);
    for (const token of ['t1', 't2', 't3', 't4', 't5']) cache.set(token, 'student', 'u');
    assert.ok(cache.size <= 3, 'never above the cap');
    assert.equal(cache.get('t5', 'student'), 'u', 'the newest entry is kept');
    assert.ok(!read('lib/session-cache.js').includes('entries.set(token'), 'keys are hashes');
});

test('portal store: sign-out and "sign out other devices" clear the remembered session', () => {
    const sessions = read('lib/session-store.js');
    assert.match(sessions, /getSessionCached/);
    for (const name of ['deleteSessionsFor', 'deleteSession', 'deleteStudentSession', 'deleteStudentSessionHash']) {
        const body = sessions.slice(sessions.indexOf(`async function ${name}(`), sessions.indexOf(`async function ${name}(`) + 220);
        assert.match(body, /sessionCache\.(forget|clear)\(/, `${name} clears the cache`);
    }
    const store = read('lib/portal-store.js');
    const other = store.slice(store.indexOf('async function deleteOtherStudentSessions('), store.indexOf('async function deleteOtherStudentSessions(') + 220);
    assert.match(other, /sessionCache\.(forget|clear)\(/, 'deleteOtherStudentSessions clears the cache');
});

// ---------- the poll uses the remembered answer, writes never do ----------
function harness(portalStore) {
    const handlers = new Map();
    const support = {
        async getSettings() { return { chatEnabled: true, botEnabled: true, greeting: 'Hi' }; },
        async pollChanges() { return { unchanged: true }; },
        async findOpenConversation() { return null; },
        async countRecentConversations() { return 0; },
        async checkSpam() { return { allowed: true }; }
    };
    const app = {
        locals: {
            portalStore,
            security: { parseCookies: () => ({ sessionToken: 'tok' }), async rateLimit() { return true; }, identify: () => ({ deviceHash: 'g' }) },
            supportStore: support, runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(route, handler) { handlers.set(`GET ${route}`, handler); },
        post(route, handler) { handlers.set(`POST ${route}`, handler); }
    };
    registerSupportApi(app);
    const response = () => ({ headers: {}, set(n, v) { this.headers[n] = v; return this; }, json(b) { this.body = b; return this; }, status(c) { this.statusCode = c; return this; } });
    return { call: (method, route, req) => handlers.get(`${method} ${route}`)({ path: route, query: {}, body: {}, headers: {}, ...req }, response()) };
}

test('two polls in a row make one session lookup; a message always asks fresh', async () => {
    const counts = { fresh: 0 };
    const known = new Map();
    const getSession = async () => { counts.fresh++; return 'kasun'; };
    const { call } = harness({
        getSession,
        async getSessionCached(token, type) { if (known.has(token + type)) return known.get(token + type); const u = await getSession(); known.set(token + type, u); return u; }
    });
    await call('GET', '/api/support/poll'); await call('GET', '/api/support/poll');
    assert.equal(counts.fresh, 1, 'one Postgres lookup for two polls');
    await call('POST', '/api/support/message', { body: { text: 'hello' } }).catch(() => {});
    assert.ok(counts.fresh >= 2, 'sending a message looked the session up again');
});

test('a store without the cached lookup still works (falls back to the normal one)', async () => {
    let asked = 0;
    const { call } = harness({ async getSession() { asked++; return 'kasun'; } });
    await call('GET', '/api/support/poll'); await call('GET', '/api/support/poll');
    assert.equal(asked, 2);
});

// ---------- adaptive poll waits ----------
test('poll waits: 3 s in a chat, 10 s while waiting, 30 s when quiet, +-20 % spread, no timer when hidden', () => {
    const source = read('pages/js/support-widget.js');
    const match = source.match(/function pollDelay\(chatOpen, idle, random\) \{[\s\S]*?\n    \}/);
    assert.ok(match, 'pollDelay exists in the widget');
    const pollDelay = vm.runInNewContext(`(${match[0].replace('function pollDelay', 'function')})`);
    assert.equal(pollDelay(true, 0, 0.5), 3000);
    assert.equal(pollDelay(true, 3, 0.5), 3000);
    assert.equal(pollDelay(true, 4, 0.5), 10000);
    assert.equal(pollDelay(true, 11, 0.5), 10000);
    assert.equal(pollDelay(true, 12, 0.5), 30000);
    assert.equal(pollDelay(false, 0, 0.5), 30000, 'no open chat: quiet pace');
    assert.equal(pollDelay(true, 0, 0), 2400); assert.equal(pollDelay(true, 0, 1), 3600);
    assert.equal(pollDelay(false, 99, 0), 24000); assert.equal(pollDelay(false, 99, 1), 36000);
    for (let i = 0; i < 200; i++) { const v = pollDelay(true, 5, Math.random()); assert.ok(v >= 8000 && v <= 12000); }
    assert.match(source, /support\.mode !== 'ready' \|\| document\.hidden\) return;/, 'hidden tab: no request and no timer');
    assert.match(source, /if \(!panelOpen && \(!chatOpen \|\| support\.bgIdle >= 20\)\) return;/, 'closed panel: watched only while a chat is running, and stops after about 25 quiet minutes');
    assert.match(source, /75000 \* \(0\.8 \+ 0\.4 \* Math\.random\(\)\)/, 'the closed-panel watch is slow (about 75 s)');
    assert.match(source, /visibilitychange', \(\) => \{ if \(!document\.hidden\) \{ support\.bgIdle = 0; pollSupport\(\); \}/, 'comes back when the tab shows again');
    assert.ok(!/document\.hidden \? 20000/.test(source), 'the old hidden-tab timer is gone');
});

// ---------- translator and display panel on demand ----------
test('site-preferences.js has no translator, no language request and no panel markup at load; the translator is its own file', () => {
    const prefs = read('pages/js/site-preferences.js');
    const translator = read('pages/js/site-translator.js');
    assert.ok(prefs.split('\n').length < 300 && translator.split('\n').length < 300);
    for (const gone of ['MutationObserver', 'translateNode', '/api/translations', '/api/site-languages', 'WeakMap']) assert.ok(!prefs.includes(gone), `not in site-preferences.js: ${gone}`);
    for (const kept of ['MutationObserver', 'translateNode', '/api/translations', '/api/site-languages']) assert.ok(translator.includes(kept), `in site-translator.js: ${kept}`);
    const initial = prefs.slice(prefs.indexOf('controls.innerHTML'), prefs.indexOf('const PANEL_HTML'));
    assert.ok(!initial.includes('site-preference-panel'), 'the first markup is only the buttons');
    assert.match(prefs, /if \(!panel\) buildPanel\(\);/, 'panel built on the first press of the gear');
    assert.match(prefs, /if \(currentLocale !== 'en'\) \{\s+applyLanguage\(currentLocale\)/, 'English visitors never start the translator');
    assert.match(prefs, /\/js\/site-translator\.js\?v=/, 'the translator is fetched with the deploy id');
    assert.match(prefs, /translatorRequest = null; throw error/, 'a failed download can be tried again');
});

test('translator: language list is fetched once, saved locale is checked against it, English restores the original text', () => {
    const translator = read('pages/js/site-translator.js');
    assert.match(translator, /if \(listLoaded\) return listLoaded;/);
    assert.match(translator, /if \(!locales\.includes\(locale\)\) locale = 'en';/);
    assert.match(translator, /if \(window\.ullmsTranslator\) return;/);
    assert.match(translator, /window\.ullmsTranslator = \{ loadLanguages, setLocale, attachPanel \}/);
});

// ---------- development files ----------
test('Node version file, audit script and Dependabot file exist', () => {
    assert.equal(read('.nvmrc').trim(), '20');
    const pkg = JSON.parse(read('package.json'));
    assert.match(pkg.scripts.audit, /npm audit/);
    assert.match(pkg.engines.node, /20/);
    const bot = read('.github/dependabot.yml');
    assert.match(bot, /package-ecosystem: "npm"/);
    assert.match(bot, /interval: "weekly"/);
});
