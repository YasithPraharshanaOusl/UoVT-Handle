// Run with:  npm test
// Fast checks that need no database. Add a test here whenever you fix a bug.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml, getCookie } from '../lib/html.js';
import { checkConfig } from '../lib/config.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import { shouldShowNavigationLoading } from '../lib/loading-policy.js';
import { SCHEDULED_BACKUP_TABLES, shouldStoreScheduledBackup } from '../lib/backup-policy.js';
import { getUiConfig } from '../lib/ui-config.js';
import { adminTopbar } from '../lib/admin-layout.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('escapeHtml neutralises markup and quotes', () => {
    assert.equal(escapeHtml('<script>"x"&\'y\'</script>'), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
    assert.equal(escapeHtml(null), '');
});

test('getCookie finds the right cookie', () => {
    const req = { headers: { cookie: 'a=1; adminSessionToken=abc; b=2' } };
    assert.equal(getCookie(req, 'adminSessionToken'), 'abc');
    assert.equal(getCookie(req, 'missing'), undefined);
});

test('ui config supports rebranding the complete workspace', () => {
    assert.deepEqual(getUiConfig({
        APP_NAME: 'Example System',
        APP_SHORT_NAME: 'Example',
        APP_MARK: 'EX',
        APP_ADMIN_LABEL: 'Control panel',
        APP_DEVELOPER_LABEL: 'Engineering'
    }), {
        appName: 'Example System',
        shortName: 'Example',
        brand: 'ULLMS',
        mark: 'EX',
        adminLabel: 'Control panel',
        developerLabel: 'Engineering'
    });
});

test('admin topbar renders with the configured short name', () => {
    const previousShortName = process.env.APP_SHORT_NAME;
    process.env.APP_SHORT_NAME = 'Test Admin';
    try {
        const html = adminTopbar('dashboard');
        assert.match(html, />Test Admin <small>/);
        assert.match(html, /href="\/team\/admin\/dashboard"/);
    } finally {
        if (previousShortName === undefined) delete process.env.APP_SHORT_NAME;
        else process.env.APP_SHORT_NAME = previousShortName;
    }
});

test('loading policy ignores non-navigations and hash-only links', () => {
    const base = 'https://example.test/account';
    const common = { currentUrl: base, nextUrl: base + '?saved=1' };
    assert.equal(shouldShowNavigationLoading(common), true);
    assert.equal(shouldShowNavigationLoading({ ...common, ctrlKey: true }), false);
    assert.equal(shouldShowNavigationLoading({ ...common, defaultPrevented: true }), false);
    assert.equal(shouldShowNavigationLoading({ currentUrl: base, nextUrl: base + '#details' }), false);
    assert.equal(shouldShowNavigationLoading({ ...common, nextUrl: 'mailto:help@example.test' }), false);
});

test('scheduled backups avoid sessions and are skipped without Redis', () => {
    assert.equal(SCHEDULED_BACKUP_TABLES.includes('portal_sessions'), false);
    assert.equal(shouldStoreScheduledBackup({}), false);
    assert.equal(shouldStoreScheduledBackup({
        UPSTASH_REDIS_REST_URL: 'https://redis.example',
        UPSTASH_REDIS_REST_TOKEN: 'token'
    }), true);
});

test('checkConfig warns about the common mistakes', () => {
    const warnings = checkConfig({
        VERCEL: '1', SUPABASE_DB_CONNECTION_STRING: 'postgresql://u:p@aws-0-x.pooler.supabase.com:5432/postgres',
        ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'short', SUPABASE_ANON_KEY: 'k'
    }).join('\n');
    assert.match(warnings, /6543/);
    assert.match(warnings, /ADMIN_PASSWORD/);
    assert.match(warnings, /SUPABASE_ANON_KEY/);
    assert.deepEqual(checkConfig({
        SUPABASE_DB_CONNECTION_STRING: 'postgresql://x', MONGODB_CONNECTION_STRING: 'mongodb://x', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'a-long-password-123'
    }), []);
});

test('every page compiles, and compiled pages are reused', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const first = await renderer.load('index');
    assert.equal(typeof first, 'function');
    assert.equal(await renderer.load('index'), first, 'second load must come from the cache');
    assert.equal(await renderer.load('does-not-exist'), null);
    assert.equal(await renderer.load('../server'), null, 'paths outside pages/ are refused');
    for (const page of ['team/index', 'team/admin/dashboard', 'team/admin/users', 'team/admin/settings', 'team/admin/submit', 'team/admin/translations',
        'team/admin/login', 'team/admin/support', 'team/collaboration', 'team/translator/dashboard', 'team/translator/tasks', 'team/translator/task', 'team/translator/account', 'team/translator/login',
        'account', 'team/develop/dashboard', 'team/develop/console']) {
        assert.equal(typeof await renderer.load(page), 'function', page);
    }
});

test('team workspace directory lists public workspaces and links Admin separately', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/index');
    let html = '';
    await handler({}, { send: body => { html = body; } });

    assert.match(html, /Welcome to your<br><span>workspace\.<\/span>/);
    assert.match(html, /Skip to workspaces/);
    assert.match(html, /href="\/team\/admin\/login">Admin workspace</);
    assert.doesNotMatch(html, /team-hub-card is-admin/);
    assert.match(html, /07 workspaces/);
    for (const href of ['/team/translator', '/team/develop/login', '/team/support/login', '/team/representative']) {
        assert.ok(html.includes(`href="${href}"`), `missing workspace destination ${href}`);
    }
});

test('home page renders the shared nav and footer', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('index');
    let html = '';
    await handler({}, { send: body => { html = body; } });
    assert.match(html, /class="navbar"/);
    assert.match(html, /site-footer/);
    assert.match(html, /<span>All rights reserved\.<\/span>/);
});
