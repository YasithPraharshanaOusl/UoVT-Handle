import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import * as devUi from '../lib/developer-ui.js';
import { createPortalStore } from '../lib/portal-store.js';
import { registerAdminApi } from '../api/admin.js';
import { registerDeveloperApi } from '../api/developer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const previousAdminUsername = process.env.ADMIN_USERNAME;
process.env.ADMIN_USERNAME = 'admin-user';

function createHarness({ messages = [], developer = 'developer-user' } = {}) {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const records = [];
    const readMarks = [];
    const clearCalls = [];
    const securityEvents = [];
    const store = {
        async getSession(token, type) {
            return token === 'admin-token' && type === 'admin' ? 'admin-user' : null;
        },
        async listWorkspaceMessages(options) {
            if (options.after) return messages.filter(message => message.id > options.after);
            return messages.slice(-options.limit);
        },
        async markWorkspaceMessagesRead(role, throughId) { readMarks.push({ role, throughId }); return 1; },
        async countUnreadWorkspaceMessages(role) { return role === 'admin' ? 3 : 2; },
        async addWorkspaceMessage(message) {
            records.push(message);
            return { id: records.length, ...message, created_at: new Date() };
        },
        async clearWorkspaceMessages() { clearCalls.push(true); return messages.length; },
        async recordSecurityEvent(event) { securityEvents.push(event); }
    };
    const handlerPromise = renderer.load('team/collaboration');
    const app = {
        locals: {
            portalStore: store,
            developerAuth: {
                async require(req, res) {
                    if (developer) return developer;
                    res.redirect(302, '/team/develop/login');
                    return null;
                }
            },
            security: { async rateLimit() { return true; } },
            devUi
        }
    };
    const response = {
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        json(body) { this.body = body; return this; },
        redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    };
    return { handlerPromise, app, store, records, readMarks, clearCalls, securityEvents, response };
}

test.after(() => {
    if (previousAdminUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminUsername;
});

test('workspace message query selects the admin read timestamp in its inner query', async () => {
    const previousConnectionString = process.env.SUPABASE_DB_CONNECTION_STRING;
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgres://workspace-message-test';
    let messageQuery = '';
    class MockPool {
        async connect() {
            return {
                async query() { return { rows: [{ ready: true }] }; },
                release() {}
            };
        }
        async query(sql) {
            messageQuery = sql;
            return { rows: [] };
        }
    }

    try {
        const store = createPortalStore({ PoolClass: MockPool });
        await store.listWorkspaceMessages();
        const innerSelect = messageQuery.match(/FROM\s*\(\s*SELECT([\s\S]*?)FROM portal_workspace_messages/)?.[1];
        assert.ok(innerSelect, 'expected a nested query over workspace messages');
        assert.match(innerSelect, /\badmin_read_at\b/);
    } finally {
        if (previousConnectionString === undefined) delete process.env.SUPABASE_DB_CONNECTION_STRING;
        else process.env.SUPABASE_DB_CONNECTION_STRING = previousConnectionString;
    }
});

test('clearing workspace history deletes rows through the store', async () => {
    const previousConnectionString = process.env.SUPABASE_DB_CONNECTION_STRING;
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgres://workspace-clear-test';
    const queries = [];
    class MockPool {
        async connect() {
            return {
                async query() { return { rows: [{ ready: true }] }; },
                release() {}
            };
        }
        async query(sql) {
            queries.push(sql);
            return { rowCount: 4, rows: [] };
        }
    }

    try {
        const store = createPortalStore({ PoolClass: MockPool });
        assert.equal(await store.clearWorkspaceMessages(), 4);
        assert.ok(queries.includes('DELETE FROM portal_workspace_messages'));
    } finally {
        if (previousConnectionString === undefined) delete process.env.SUPABASE_DB_CONNECTION_STRING;
        else process.env.SUPABASE_DB_CONNECTION_STRING = previousConnectionString;
    }
});

test('admin and developer share a private conversation workspace', async () => {
    const message = {
        id: 8, sender_role: 'developer', sender_name: 'Dev', body: '<script>not html</script>',
        created_at: new Date('2026-01-02T03:04:00Z')
    };
    const { handlerPromise, app, response, readMarks } = createHarness({ messages: [message] });
    const handler = await handlerPromise;
    await handler({ method: 'GET', path: '/team/admin/collaboration', query: {}, headers: { cookie: 'adminSessionToken=admin-token' }, app }, response);
    assert.match(response.body, /Team conversation/);
    assert.match(response.body, /The team room/);
    assert.match(response.body, /workspace-chat-panel-header/);
    assert.match(response.body, /workspace-chat-count/);
    assert.match(response.body, /workspace-chat-avatar/);
    assert.match(response.body, /Message the team/);
    assert.match(response.body, /Clear history/);
    assert.match(response.body, /workspaceClearDialog/);
    assert.match(response.body, /Type <strong>CLEAR<\/strong> to confirm/);
    assert.match(response.body, /Developer messages/);
    assert.match(response.body, /href="\/team\/admin\/collaboration"/);
    assert.match(response.body, /href="\/team\/admin\/handoffs"/); // the admin never leaves the admin panel (CTL-07)
    assert.match(response.body, /Support requests/);
    assert.match(response.body, /data-nav-badge="collaboration"/);
    assert.match(response.body, /data-nav-badge="support"/);
    assert.match(response.body, /&lt;script&gt;not html&lt;\/script&gt;/);
    assert.doesNotMatch(response.body, /<script>not html/);
    assert.deepEqual(readMarks, [{ role: 'admin', throughId: 8 }]);

    const developerResponse = createHarness({ messages: [message] });
    const developerHandler = await developerResponse.handlerPromise;
    await developerHandler({
        method: 'GET', path: '/team/develop/collaboration', query: {}, headers: { cookie: 'developerSessionToken=valid' }, app: developerResponse.app
    }, developerResponse.response);
    assert.match(developerResponse.response.body, /Admin messages/);
    assert.match(developerResponse.response.body, /\/css\/workspace-chat\.css/);
    assert.match(developerResponse.response.body, /data-nav-badge="collaboration"/);
    assert.match(developerResponse.response.body, /Only Admin and Developer workspace accounts can view this thread/);
    assert.doesNotMatch(developerResponse.response.body, /class="workspace-chat-clear-trigger"|<dialog class="workspace-chat-clear-dialog"/);
    assert.deepEqual(developerResponse.readMarks, [{ role: 'developer', throughId: 8 }]);
});

test('workspace messages are attributed to the authenticated role and validated', async () => {
    const { handlerPromise, app, records, response } = createHarness();
    const handler = await handlerPromise;
    await handler({
        method: 'POST', path: '/team/admin/collaboration', query: {}, headers: { cookie: 'adminSessionToken=admin-token' },
        body: { body: '  Please review the deployment.  ' }, app
    }, response);
    assert.deepEqual(records, [{
        senderRole: 'admin', senderName: 'admin-user', body: 'Please review the deployment.'
    }]);
    assert.equal(response.statusCode, 303);
    assert.equal(response.location, '/team/admin/collaboration?sent=1');

    const developer = createHarness();
    await (await developer.handlerPromise)({
        method: 'POST', path: '/team/develop/collaboration', query: {}, headers: { cookie: 'developerSessionToken=valid' },
        body: { body: 'Deployment complete.' }, app: developer.app
    }, developer.response);
    assert.deepEqual(developer.records, [{
        senderRole: 'developer', senderName: 'developer-user', body: 'Deployment complete.'
    }]);
    assert.equal(developer.response.location, '/team/develop/collaboration?sent=1');

    const invalid = createHarness();
    await (await invalid.handlerPromise)({
        method: 'POST', path: '/team/admin/collaboration', query: {}, headers: { cookie: 'adminSessionToken=admin-token' },
        body: { body: '  ' }, app: invalid.app
    }, invalid.response);
    assert.match(invalid.response.body, /Enter a message between 1 and 2,000 characters/);
    assert.equal(invalid.records.length, 0);
});

test('only Admin can clear the conversation and the action requires typed confirmation', async () => {
    const invalid = createHarness({ messages: [{ id: 1 }] });
    const invalidHandler = await invalid.handlerPromise;
    await invalidHandler({
        method: 'POST', path: '/team/admin/collaboration', query: {}, headers: { cookie: 'adminSessionToken=admin-token' },
        body: { action: 'clear', confirmation: 'no' }, app: invalid.app
    }, invalid.response);
    assert.equal(invalid.response.statusCode, 400);
    assert.deepEqual(invalid.clearCalls, []);

    const admin = createHarness({ messages: [{ id: 1 }, { id: 2 }] });
    await (await admin.handlerPromise)({
        method: 'POST', path: '/team/admin/collaboration', query: {}, headers: { cookie: 'adminSessionToken=admin-token' },
        body: { action: 'clear', confirmation: 'CLEAR' }, app: admin.app
    }, admin.response);
    assert.deepEqual(admin.clearCalls, [true]);
    assert.deepEqual(admin.securityEvents, [{
        eventType: 'workspace_messages_cleared',
        severity: 'warning',
        actor: 'admin-user',
        detail: 'Deleted 2 team conversation messages.'
    }]);
    assert.equal(admin.response.statusCode, 303);
    assert.equal(admin.response.location, '/team/admin/collaboration?cleared=2');

    const developer = createHarness();
    await (await developer.handlerPromise)({
        method: 'POST', path: '/team/develop/collaboration', query: {}, headers: { cookie: 'developerSessionToken=valid' },
        body: { action: 'clear', confirmation: 'CLEAR' }, app: developer.app
    }, developer.response);
    assert.equal(developer.response.statusCode, 403);
    assert.deepEqual(developer.clearCalls, []);
});

test('message polling requires authentication and validates its cursor', async () => {
    const { handlerPromise, app, response } = createHarness({
        messages: [{ id: 10, sender_role: 'admin', sender_name: 'Admin', body: 'Update', created_at: new Date() }]
    });
    const handler = await handlerPromise;
    await handler({
        method: 'GET', path: '/team/develop/collaboration', query: { after: '9' }, headers: { cookie: 'developerSessionToken=valid' }, app
    }, response);
    assert.equal(response.body.messages.length, 1);
    assert.equal(response.body.messages[0].body, 'Update');

    const invalid = createHarness();
    await (await invalid.handlerPromise)({
        method: 'GET', path: '/team/develop/collaboration', query: { after: 'bad' }, headers: { cookie: 'developerSessionToken=valid' }, app: invalid.app
    }, invalid.response);
    assert.equal(invalid.response.statusCode, 400);
});

test('Admin and Developer messaging stays within each role workspace', async () => {
    const adminPage = createHarness({ developer: null });
    await (await adminPage.handlerPromise)({
        method: 'GET', path: '/team/admin/collaboration', query: {},
        headers: { cookie: 'developerSessionToken=valid' }, app: adminPage.app
    }, adminPage.response);
    assert.equal(adminPage.response.statusCode, 302);
    assert.equal(adminPage.response.location, '/team/admin/login');

    const developerPage = createHarness({ developer: null });
    await (await developerPage.handlerPromise)({
        method: 'GET', path: '/team/develop/collaboration', query: {},
        headers: { cookie: 'adminSessionToken=admin-token' }, app: developerPage.app
    }, developerPage.response);
    assert.match(developerPage.response.location, /\/team\/develop\/login/);
    assert.doesNotMatch(developerPage.response.body || '', /Admin navigation/);
});

test('opening and polling a conversation marks received messages as read for that role', async () => {
    const currentMessages = [
        { id: 12, sender_role: 'admin', sender_name: 'Admin', body: 'Hi', created_at: new Date() }
    ];
    const h = createHarness({ messages: currentMessages });
    const handler = await h.handlerPromise;
    await handler({
        method: 'GET', path: '/team/develop/collaboration', query: {},
        headers: { cookie: 'developerSessionToken=valid' }, app: h.app
    }, h.response);
    assert.deepEqual(h.readMarks, [{ role: 'developer', throughId: 12 }]);

    h.response.body = undefined;
    await handler({
        method: 'GET', path: '/team/develop/collaboration', query: { after: '11' },
        headers: { cookie: 'developerSessionToken=valid' }, app: h.app
    }, h.response);
    assert.deepEqual(h.readMarks, [
        { role: 'developer', throughId: 12 }, { role: 'developer', throughId: 12 }
    ]);
});

test('navigation count APIs return unread messages and open support work, behind role authentication', async () => {
    const adminRoutes = new Map();
    const adminApp = {
        get(path, handler) { adminRoutes.set(path, handler); },
        locals: {
            portalStore: {
                async getSession(token, type) { return token === 'admin-token' && type === 'admin' ? 'admin-user' : null; },
                async countUnreadWorkspaceMessages(role) { assert.equal(role, 'admin'); return 3; }
            },
            supportStore: { async countOpenAdminHandoffs() { return 4; } },
            runtimeMonitor: { recordError(error) { throw error; } }
        }
    };
    registerAdminApi(adminApp);
    const response = {
        setHeader() { return this; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
    await adminRoutes.get('/team/admin/api/navigation-counts')({
        headers: { cookie: 'adminSessionToken=admin-token' }, path: '/team/admin/api/navigation-counts'
    }, response);
    assert.deepEqual(response.body, { messages: 3, support: 4 });

    const developerRoutes = new Map();
    const developerApp = {
        get(path, handler) { developerRoutes.set(path, handler); },
        post() {},
        locals: {
            developerAuth: { async require() { return 'developer-user'; } },
            portalStore: { async countUnreadWorkspaceMessages(role) { assert.equal(role, 'developer'); return 2; } },
            runtimeMonitor: { recordError(error) { throw error; } }
        }
    };
    registerDeveloperApi(developerApp);
    response.body = undefined;
    await developerRoutes.get('/team/develop/api/navigation-counts')({ path: '/team/develop/api/navigation-counts' }, response);
    assert.deepEqual(response.body, { messages: 2 });
});
