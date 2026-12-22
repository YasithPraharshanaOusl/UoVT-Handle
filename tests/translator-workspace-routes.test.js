import test from 'node:test';
import assert from 'node:assert/strict';
import { registerTranslatorTeam } from '../lib/translator-team.js';
import { hashPassword } from '../lib/password-hash.js';
import { createTranslatorStore } from '../lib/translator-store.js';
import { translatorShell } from '../lib/translator-layout.js';

const credentials = await hashPassword('TranslatorTest123!');
const token = 'a'.repeat(43);
const csrf = scope => 'csrf:' + scope;
const activeRow = { id: 1, username: 'translator1', display_name: 'Test translator', status: 'active', password_salt: credentials.salt, password_hash: credentials.hash };
const language = { code: 'si', name: 'Sinhala', enabled: true };

function fixture({ row = activeRow, languages = [language], adminMustChange = false } = {}) {
    const calls = [];
    const handlers = [];
    const store = {
        initialize: async () => {},
        staffCredentials: { currentUsername: async () => 'site-admin', mustChange: async () => adminMustChange },
        getSession: async (key, type) => type === 'translator' && key === token ? row.username : type === 'admin' && key === 'admin-token' ? 'site-admin' : null,
        findTranslator: async username => username === row.username ? row : null,
        getTranslatorLanguages: async () => languages,
        listTranslatorTasks: async id => { calls.push(['tasks', id]); return []; },
        getTranslationTaskForTranslator: async (owner, batch) => { calls.push(['task', owner, batch]); return null; },
        createSession: async (...args) => calls.push(['session', ...args]),
        touchTranslatorLogin: async () => {},
        recordSecurityEvent: async () => {},
        deleteSession: async (...args) => calls.push(['logout', ...args])
    };
    const security = {
        parseCookies: req => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => part.trim().split('='))),
        createCsrfToken: csrf,
        verifyCsrfToken: (value, scope) => value === csrf(scope),
        rateLimit: async () => true,
        identify: () => ({ deviceHash: 'test' }),
        appendCookie: (res, value) => { res.cookie = value; },
        isSecureRequest: () => true
    };
    const app = { locals: { portalStore: store, security }, get: (path, handler) => handlers.push({ path, handler, method:'GET' }), all: (path, handler) => handlers.push({ path, handler }) };
    registerTranslatorTeam(app, { renderPage: (page, req, res) => { res.page = page; res.translator = req.translator; return res.send('<form method="POST"></form>'); } });
    async function request(path, { method = 'GET', cookie = '', body = {} } = {}) {
        const route = handlers.find(item => (!item.method || item.method === method) && (typeof item.path === 'string' ? item.path === path : item.path.test(path)));
        assert.ok(route, 'route should exist');
        const match = typeof route.path === 'string' ? [] : route.path.exec(path);
        const result = { code: 200, set(key, value) { this[key] = value; return this; }, status(code) { this.code = code; return this; }, redirect(code, location) { this.code = code; this.location = location; return this; }, send(body) { this.body = body; return this; } };
        await route.handler({ method, params: { 0: match[1] }, headers: { cookie }, query: {}, body, app }, result, () => assert.fail('Unexpected fallthrough'));
        return result;
    }
    return { request, calls };
}

test('legacy entry and unauthenticated workspace link lead to independent login', async () => {
    const { request } = fixture();
    assert.equal((await request('/translate')).location, '/team/translator');
    assert.equal((await request('/team/translator')).location, '/team/translator/login');
    const login = await request('/team/translator/login');
    assert.equal(login.page, 'team/translator/login');
    assert.match(login.body, /csrf:translator-public/);
    assert.equal((await request('/translator/login')).page, 'team/translator/login');
});

test('Admin oversight uses Admin authentication without impersonating a Translator', async () => {
    const { request, calls } = fixture();
    const cookie = 'adminSessionToken=admin-token';
    assert.equal((await request('/team/translator', { cookie })).location, '/team/translator/admin');
    assert.equal((await request('/team/translator/admin', { cookie })).page, 'team/translator/admin');
    assert.equal((await request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
    assert.equal((await request('/team/translator/admin', { cookie: 'translatorSessionToken=' + token })).location, '/team/admin/login');
    assert.equal((await fixture({ adminMustChange:true }).request('/team/translator/admin', { cookie })).location, '/team/admin/login');
    assert.equal(calls.length, 0);
});

test('translator login validates CSRF, credentials and enabled language; creates only a translator session', async () => {
    const { request, calls } = fixture();
    const body = { username: 'translator1', password: 'TranslatorTest123!', _csrf: csrf('translator-public') };
    assert.equal((await request('/team/translator/login', { method:'POST', body: { ...body, _csrf:'bad' } })).code, 403);
    assert.equal((await request('/team/translator/login', { method:'POST', body: { ...body, password:'wrong' } })).code, 401);
    assert.equal((await fixture({ languages:[{ ...language, enabled:false }] }).request('/team/translator/login', { method:'POST', body })).code, 403);
    const response = await request('/team/translator/login', { method:'POST', body });
    assert.equal(response.location, '/team/translator');
    assert.match(response.cookie, /^translatorSessionToken=.+; HttpOnly; Path=\/; SameSite=Strict; Max-Age=28800; Secure$/);
    assert.equal(calls.filter(call => call[0] === 'session').length, 1);
    assert.equal(calls.find(call => call[0] === 'session')[3], 'translator');
});

test('assigned translator reaches dashboard; forced change, revoked language, suspension and ownership are enforced', async () => {
    const cookie = 'translatorSessionToken=' + token;
    const { request, calls } = fixture();
    assert.equal((await request('/team/translator', { cookie })).page, 'team/translator/dashboard');
    assert.equal((await request('/team/translator/tasks', { cookie })).page, 'team/translator/tasks');
    assert.equal((await request('/team/translator/tasks/77', { cookie })).code, 404);
    assert.deepEqual(calls.at(-1), ['task', 1, 77]);
    assert.equal((await request('/team/translator/tasks/0', { cookie })).code, 404);
    assert.equal((await request('/team/translator/tasks/77/extra', { cookie })).code, 404);
    assert.equal((await fixture({ row:{ ...activeRow, must_change_password:true } }).request('/team/translator/tasks', { cookie })).location, '/team/translator/account');
    assert.equal((await fixture({ row:{ ...activeRow, status:'suspended' } }).request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
    assert.equal((await fixture({ languages:[{ ...language, enabled:false }] }).request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
});

test('logout is POST-only and protected by translator-scoped CSRF', async () => {
    const { request, calls } = fixture();
    const cookie = 'translatorSessionToken=' + token;
    assert.equal((await request('/team/translator/logout', { cookie })).code, 405);
    assert.equal((await request('/team/translator/logout', { method:'POST', cookie, body:{ _csrf:'bad' } })).code, 403);
    const response = await request('/team/translator/logout', { method:'POST', cookie, body:{ _csrf:csrf('translator:translator1') } });
    assert.equal(response.location, '/team/translator/login');
    assert.deepEqual(calls, [['logout', token, 'translator']]);
    assert.match(response.cookie, /Max-Age=0/);
});

test('Admin oversight shell has separate navigation and no Translator logout form', () => {
    const admin = translatorShell({ title:'Admin oversight', user:{name:'<Admin>', role:'admin'}, active:'admin', body:'' });
    assert.match(admin, /&lt;Admin&gt;/);
    assert.match(admin, /\/team\/admin\/translators/);
    assert.match(admin, /\/team\/admin\/translation-review/);
    assert.doesNotMatch(admin, /action="\/team\/translator\/logout"/);
    const translator = translatorShell({ title:'Overview', user:{name:'Test'}, body:'' });
    assert.match(translator, /action="\/team\/translator\/logout"/);
    assert.doesNotMatch(translator, /href="\/team\/admin\/translators"/);
});

test('submission aggregate has SELECT, checks enabled language and rolls back when no editable work remains', async () => {
    const queries = [];
    const client = { query:async sql => {
        queries.push(sql);
        if (sql.includes('eligible_count')) {
            assert.match(sql, /^SELECT SUM/);
            assert.match(sql, /language\.enabled = TRUE/);
            return { rows:[{eligible_count:1, empty_count:0}] };
        }
        if (sql.includes('UPDATE portal_translation_work')) {
            assert.match(sql, /language\.enabled = TRUE/);
            return {rowCount:0, rows:[]};
        }
        return {rows:[]};
    }, release(){} };
    const store = createTranslatorStore({getPool:()=>({connect:async()=>client}), ensurePlatformSchema:async()=>{}});
    assert.equal((await store.submitTranslationBatch(1, 2, 'test')).ok, false);
    assert.equal(queries.at(-1), 'ROLLBACK');
});
