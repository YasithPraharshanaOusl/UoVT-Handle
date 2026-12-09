// Tests for: optional e-mail, config helpers, read-only SQL console, developer sign-in fallback.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { cleanEnv, checkConfig, isMailConfigured, featureStatus, envReport } from '../lib/config.js';
import { validateQuery, maskRows, isSecretColumn } from '../lib/dev-console.js';
import { createMailService } from '../lib/mail-service.js';
import { createPortalStore } from '../lib/portal-store.js';
import { createDeveloperAuth } from '../lib/developer-auth.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import * as devUi from '../lib/developer-ui.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- config ----------
test('cleanEnv trims stray spaces in names and values', () => {
    const cleaned = cleanEnv({ 'SUPABASE_HOST ': ' db.example.com ', ADMIN_USERNAME: 'a' });
    assert.equal(cleaned.SUPABASE_HOST, 'db.example.com');
    assert.equal(cleaned.ADMIN_USERNAME, 'a');
});

test('mail is optional: off when keys are missing, on when complete', () => {
    assert.equal(isMailConfigured({}), false);
    assert.equal(isMailConfigured({ SMTP_HOST: 'h', SMTP_USER: 'u' }), false);
    assert.equal(isMailConfigured({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' }), true);
    assert.equal(featureStatus({}).mail, false);
    const warnings = checkConfig({ SMTP_HOST: 'h', SUPABASE_DB_CONNECTION_STRING: 'x', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }).join('\n');
    assert.match(warnings, /partly configured/);
    assert.deepEqual(checkConfig({ SUPABASE_DB_CONNECTION_STRING: 'x', MONGODB_CONNECTION_STRING: 'mongodb://x', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }), []);
    // the support chat uses the main database unless MongoDB is chosen: only an explicit choice without a connection string is called out
    assert.deepEqual(checkConfig({ SUPABASE_DB_CONNECTION_STRING: 'x', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }), []);
    assert.match(checkConfig({ SUPABASE_DB_CONNECTION_STRING: 'x', SUPPORT_CHAT_DB: 'mongodb', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }).join('\n'), /MONGODB_CONNECTION_STRING/);
    assert.match(checkConfig({ SUPABASE_DB_CONNECTION_STRING: 'x', SUPPORT_CHAT_DB: 'nonsense', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }).join('\n'), /SUPPORT_CHAT_DB/);
    assert.match(checkConfig({ SUPABASE_DB_CONNECTION_STRING: 'x', SUPPORT_CHAT_CONNECTION: 'chat', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-1' }).join('\n'), /SUPPORT_CHAT_CONNECTION/);
    assert.equal(featureStatus({ MONGODB_CONNECTION_STRING: 'mongodb://x' }).supportChatDatabase, true);
    assert.equal(featureStatus({ NODE_ENV: 'production' }).supportChatDatabase, false); // production assumes nothing: no MongoDB and no database set
    assert.equal(featureStatus({}).supportChatDatabase, true); // development: the chat lives in the local MySQL
    assert.equal(featureStatus({ SUPPORT_CHAT_DB: 'mongodb' }).supportChatDatabase, false);
    assert.equal(featureStatus({ SUPPORT_CHAT_DB: 'mongodb' }).supportChatStore, 'mongodb');
});

test('envReport lists names and set/unset only, never values', () => {
    const report = envReport({ ADMIN_PASSWORD: 'super-secret-value' });
    assert.ok(report.find(item => item.name === 'ADMIN_PASSWORD').set);
    assert.equal(JSON.stringify(report).includes('super-secret-value'), false);
});

test('mail service reports whether it is configured instead of throwing', () => {
    const saved = { ...process.env };
    for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_PASS', 'SMTP_FROM', 'APP_BASE_URL']) delete process.env[key];
    try {
        assert.equal(createMailService().isConfigured(), false);
        Object.assign(process.env, { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u@example.com', SMTP_PASS: 'pw', APP_BASE_URL: 'https://example.com' });
        assert.equal(createMailService().isConfigured(), true);
    } finally {
        for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_PASS', 'SMTP_FROM', 'APP_BASE_URL']) delete process.env[key];
        Object.assign(process.env, saved);
    }
});

// ---------- SQL console rules ----------
test('console accepts read-only queries', () => {
    for (const sql of ['SELECT * FROM portal_users', 'select 1;', 'WITH a AS (SELECT 1) SELECT * FROM a', 'EXPLAIN SELECT 1', 'SHOW server_version',
        "SELECT 'drop table x; delete' AS text", 'SELECT updated_at, account_locked FROM portal_users']) {
        assert.equal(validateQuery(sql).ok, true, sql);
    }
});

test('console refuses writes, extra statements and secret tables', () => {
    const bad = ['DROP TABLE portal_users', 'DELETE FROM portal_users', 'SELECT 1; SELECT 2', 'WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x',
        'SELECT pg_sleep(10)', 'SELECT * FROM portal_sessions', 'SELECT * FROM "portal_sessions"', 'EXPLAIN ANALYZE SELECT 1', 'SELECT * INTO t FROM portal_users',
        'SELECT set_config(\'a\',\'b\',false)', 'select * from pg_shadow', '', '   ', 'UPDATE portal_users SET active=false'];
    for (const sql of bad) assert.equal(validateQuery(sql).ok, false, sql);
    assert.equal(validateQuery('x'.repeat(6000)).ok, false);
});

test('console hides secret-looking columns', () => {
    assert.equal(isSecretColumn('password_hash'), true);
    assert.equal(isSecretColumn('token'), true);
    assert.equal(isSecretColumn('username'), false);
    const rows = maskRows(['username', 'password_hash', 'created_at'], [{ username: 'a', password_hash: 'abc', created_at: new Date('2026-01-01T00:00:00Z') }]);
    assert.deepEqual(rows[0], { username: 'a', password_hash: '[hidden]', created_at: '2026-01-01T00:00:00.000Z' });
});

test('console cannot be used to read secrets through aliases, expressions or row functions', () => {
    for (const sql of ['SELECT password_hash AS x FROM portal_users', 'SELECT password_hash::text AS a FROM portal_users', 'SELECT u.password_salt n FROM portal_users u',
        'SELECT token_hash AS t FROM portal_email_verifications2', 'SELECT to_jsonb(u) FROM portal_users u', 'SELECT row_to_json(u) FROM portal_users u']) {
        assert.equal(validateQuery(sql).ok, false, sql);
    }
    // Whole-row output (SELECT u FROM ...) comes back as text: long hex values are hidden by their shape, and JSON keys by name.
    const hex = 'a'.repeat(128);
    const rows = maskRows(['u', 'j', 'plain'], [{ u: `(alice,${hex})`, j: { password_hash: 'x', nested: { v: hex }, ok: 'fine' }, plain: 'hello' }]);
    assert.equal(rows[0].u, '[hidden]');
    assert.deepEqual(JSON.parse(rows[0].j), { password_hash: '[hidden]', nested: { v: '[hidden]' }, ok: 'fine' });
    assert.equal(rows[0].plain, 'hello');
});

class FakePool {
    constructor() { this.log = []; FakePool.last = this; }
    async connect() {
        const log = this.log;
        return {
            async query(q) {
                const text = typeof q === 'string' ? q : q.text;
                log.push(text);
                if (/^SELECT \* FROM \(/.test(text)) {
                    return { fields: [{ name: 'username' }, { name: 'password_hash' }], rows: [['a', 'x'], ['b', 'y'], ['c', 'z']] };
                }
                return { fields: [], rows: [] };
            },
            release() { log.push('RELEASE'); }
        };
    }
}

test('runReadOnlyQuery uses a READ ONLY transaction, caps rows, masks secrets and always rolls back', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@aws-0-x.pooler.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: FakePool });
    const result = await store.runReadOnlyQuery('SELECT * FROM portal_users', { limit: 2 });
    const log = FakePool.last.log;
    assert.equal(log[0], 'BEGIN READ ONLY');
    assert.match(log[1], /statement_timeout/);
    assert.ok(log.includes('ROLLBACK'));
    assert.equal(log.at(-1), 'RELEASE');
    assert.equal(result.rows.length, 2);
    assert.equal(result.truncated, true);
    assert.equal(result.rows[0].password_hash, '[hidden]');
    await assert.rejects(() => store.runReadOnlyQuery('DELETE FROM portal_users'), { code: 'PORTAL_QUERY_REJECTED' });
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

test('SQL console page renders for a signed-in developer and embeds the safe config', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/develop/console');
    let html = '';
    const req = {
        method: 'GET',
        app: { locals: {
            portalStore: { initialize: async () => {}, countUnreadNotifications: async () => 0 },
            developerAuth: { require: async () => 'dev' },
            devUi
        } }
    };
    await handler(req, { send: body => { html = body; }, status() { return this; } });
    assert.match(html, /id="sql"/);
    assert.match(html, /Read-only/);
    assert.match(html, /\/develop\/api\/query/);
    assert.match(html, /SQL console/);
    assert.doesNotMatch(html, /<\/script><script>alert/);
});

// ---------- developer sign-in without working mail ----------
function developerHarness({ mailWorks, mailConfigured = true }) {
    const challenges = new Map();
    const cookies = {};
    const store = {
        getSession: async () => null,
        isDeveloperLoginChallengeOpen: async hash => challenges.has(hash),
        createDeveloperLoginChallenge: async (hash, codeHash) => { challenges.set(hash, codeHash); },
        deleteDeveloperLoginChallenge: async hash => { challenges.delete(hash); },
        failDeveloperLoginChallenge: async hash => { challenges.delete(hash); },
        verifyDeveloperLoginChallenge: async (hash, codeHash) => {
            if (challenges.get(hash) === codeHash) { challenges.delete(hash); return true; }
            return false;
        },
        consumeDeveloperLoginChallenge: async hash => challenges.delete(hash),
        deleteSessionsFor: async () => {}, createSession: async () => {}, recordSecurityEvent: async () => {}
    };
    const security = {
        checkThrottle: async () => ({ blocked: false }),
        parseCookies: () => ({ ...cookies }),
        appendCookie: (res, value) => { const [pair] = value.split(';'); const [k, v] = pair.split('='); cookies[k] = v; if (!v) delete cookies[k]; },
        safeEqual: (a, b) => a === b ? 1 : 0,
        isSecureRequest: () => false,
        recordFailure: async () => ({ deviceBlocked: false }),
        recordSuccess: async () => {},
        identify: () => ({ deviceHash: 'd' }),
        describeWait: () => '1 minute'
    };
    const mailService = {
        isConfigured: () => mailConfigured,
        sendDeveloperLoginCode: async () => { if (!mailWorks) throw Object.assign(new Error('smtp down'), { code: 'ESOCKET' }); }
    };
    const auth = createDeveloperAuth({ store, security, mailService });
    const send = async body => {
        const out = { status: 200, html: '', redirect: null };
        const res = {
            setHeader() {}, status(code) { out.status = code; return this; },
            send(html) { out.html = html; return this; }, redirect(code, url) { out.redirect = url; return this; }
        };
        await auth.handle({ method: 'POST', params: { action: 'login' }, body, headers: {} }, res);
        return out;
    };
    return { send, challenges };
}

function withDeveloperEnv(fn) {
    return async () => {
        const saved = { ...process.env };
        Object.assign(process.env, {
            DEV_USERNAME: 'devuser', DEV_PASSWORD: 'a-long-developer-pw', DEV_VERIFY_TOKEN: 'a-long-verify-token', DEV_EMAIL: 'dev@example.com',
            ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'a-different-admin-pw'
        });
        try { await fn(); } finally {
            for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
            Object.assign(process.env, saved);
        }
    };
}

test('developer sign-in works with the verification token when e-mail sending fails', withDeveloperEnv(async () => {
    const h = developerHarness({ mailWorks: false });
    const first = await h.send({ step: 'credentials', username: 'devuser', password: 'a-long-developer-pw' });
    assert.equal(first.status, 200);
    assert.match(first.html, /could not be sent/);
    const second = await h.send({ step: 'verify', verifyToken: 'a-long-verify-token', code: '' });
    assert.equal(second.redirect, '/team/develop/dashboard');
}));

test('developer sign-in works with the verification token when SMTP is not configured', withDeveloperEnv(async () => {
    const h = developerHarness({ mailWorks: true, mailConfigured: false });
    await h.send({ step: 'credentials', username: 'devuser', password: 'a-long-developer-pw' });
    const second = await h.send({ step: 'verify', verifyToken: 'a-long-verify-token', code: '' });
    assert.equal(second.redirect, '/team/develop/dashboard');
}));

test('when e-mail works, a blank code is refused and the real code is required', withDeveloperEnv(async () => {
    const h = developerHarness({ mailWorks: true });
    await h.send({ step: 'credentials', username: 'devuser', password: 'a-long-developer-pw' });
    const blank = await h.send({ step: 'verify', verifyToken: 'a-long-verify-token', code: '' });
    assert.equal(blank.redirect, null);
    assert.equal(blank.status, 401);
}));

test('a wrong verification token is always refused', withDeveloperEnv(async () => {
    const h = developerHarness({ mailWorks: false });
    await h.send({ step: 'credentials', username: 'devuser', password: 'a-long-developer-pw' });
    const bad = await h.send({ step: 'verify', verifyToken: 'nope', code: '' });
    assert.equal(bad.redirect, null);
    assert.equal(bad.status, 401);
}));
