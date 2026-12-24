import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { registerTeamChat } from '../lib/team-chat.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Team Chat verifies membership, hierarchy access and message actions', async () => {
    const routes = new Map(), queries = [];
    const token = 's'.repeat(43);
    const adminToken = 'a'.repeat(43);
    let active = true;
    const store = {
        initialize: async () => {},
        getSession: async (value, type) => value === token && type === 'staff'
            ? 'staff-user'
            : value === adminToken && type === 'admin' ? 'admin-user' : null,
        getPool: () => ({
            query: async (sql, params) => {
                queries.push({ sql, params });
                if (sql.includes('portal_migrations')) {
                    return { rows: sql.includes('team-chat-actions-v1') ? [] : [{ migration_id: 'team-chat-v1' }] };
                }
                if (sql.includes('SELECT id, sender_key') && sql.includes('FROM portal_team_chat')) {
                    return { rows: [{
                        id: 1, sender_key: 'team-chat:support:staff-user', sender_name: 'Support member',
                        sender_role: 'support', conversation_key: 'general', body: 'hello',
                        created_at: '2026-12-22T10:00:00Z', updated_at: null
                    }] };
                }
                if (sql.includes('SET body = $1')) {
                    return { rows: [{ id: 1, updated_at: '2026-12-22T10:10:00Z' }] };
                }
                if (sql.includes('SET deleted_at = NOW()') && sql.includes('RETURNING id')) {
                    return { rows: [{ id: 1 }] };
                }
                if (sql.includes('SET deleted_at = NOW()') && sql.includes('WHERE deleted_at IS NULL')) {
                    return { rowCount: 2, rows: [] };
                }
                return { rows: [] };
            },
            connect: async () => ({
                query: async (sql, params) => {
                    queries.push({ sql, params });
                    if (sql.includes('portal_migrations')) {
                        return { rows: sql.includes('team-chat-actions-v1') ? [] : [{ migration_id: 'team-chat-v1' }] };
                    }
                    return { rows: [] };
                },
                release() {}
            })
        }),
        staffCredentials: {
            async currentUsername(role) { return role === 'admin' ? 'admin-user' : null; },
            async mustChange(role) { return role === 'admin' ? false : true; }
        }
    };
    const security = {
        parseCookies: req => req.headers.cookies || {},
        appendCookie: (res, cookie) => { res.cookie = cookie; }, isSecureRequest: () => true,
        createCsrfToken: scope => scope, verifyCsrfToken: (value, scope) => value === scope,
        rateLimit: async () => true
    };
    const app = {
        locals: {
            portalStore: store,
            security,
            supportStore: {
                findStaff: async () => ({
                    active, role: 'support', approval: 'approved', display_name: 'Support member'
                })
            }
        },
        get: (path, handler) => routes.set(path, handler),
        all: (path, handler) => routes.set(path, handler)
    };
    registerTeamChat(app, {
        renderPage: (page, req, res) => {
            res.rendered = req.teamChat;
            assert.equal(page, 'team/chat/index');
        }
    });

    async function visit(path, cookies = {}, method = 'GET', body = {}, query = {}) {
        const res = {
            set() {},
            status(code) { this.code = code; return this; },
            send() {},
            json(value) { if (!this.code) this.code = 200; this.body = value; return this; },
            redirect(code, location) { this.code = code; this.location = location; }
        };
        await routes.get(path)({ headers: { cookies }, method, body, query }, res, error => { throw error; });
        return res;
    }

    assert.equal((await visit('/team/chat')).rendered.user, undefined);
    assert.equal(queries.length, 0);
    const entry = await visit('/team/support/chat-entry', { staffSessionToken: token });
    assert.equal(entry.location, '/team/chat');
    assert.match(entry.cookie, /HttpOnly; SameSite=Strict; Path=\/team\/chat/);

    const cookies = { teamChatSession: 'support.' + token };
    const page = await visit('/team/chat', cookies);
    assert.equal(page.rendered.chosen[0], 'support');
    assert.equal(page.rendered.activeConversation, 'general');
    assert.ok(page.rendered.visibleConversationKeys.has('support'));
    assert.ok(!page.rendered.visibleConversationKeys.has('manager'));

    const feed = await visit('/team/chat', cookies, 'GET', {}, { view: 'messages' });
    assert.equal(feed.body.messages[0].sender_role, 'Support');
    assert.equal(feed.body.messages[0].sender_role_key, 'support');
    assert.equal(feed.body.messages[0].mine, true);
    assert.ok(feed.body.conversations.general);
    const denied = await visit('/team/chat', cookies, 'GET', {}, { view: 'messages', conversation: 'manager' });
    assert.equal(denied.code, 403);

    assert.equal((await visit('/team/chat', cookies, 'POST', { body: 'hello' })).code, 403);
    assert.equal((await visit('/team/chat', cookies, 'POST', { body: 'hello', _csrf: page.rendered.csrf })).code, 303);
    assert.deepEqual(queries.at(-1).params, ['Support member', 'support', 'team-chat:support:staff-user', 'general', 'hello']);
    assert.match(queries.at(-1).sql, /INSERT INTO portal_team_chat/);

    const edit = await visit('/team/chat', cookies, 'POST', {
        action: 'edit', id: '1', body: 'edited', conversation: 'general', _csrf: page.rendered.csrf
    });
    assert.equal(edit.code, 200);
    assert.equal(edit.body.body, 'edited');
    assert.match(queries.at(-1).sql, /created_at >= NOW\(\) - INTERVAL '1 hour'/);

    const remove = await visit('/team/chat', cookies, 'POST', {
        action: 'delete', id: '1', conversation: 'general', _csrf: page.rendered.csrf
    });
    assert.equal(remove.code, 200);
    assert.match(queries.at(-1).sql, /sender_key = \$3/);

    const clearDenied = await visit('/team/chat', cookies, 'POST', {
        action: 'clear', _csrf: page.rendered.csrf
    });
    assert.equal(clearDenied.code, 403);

    const adminCookies = { teamChatSession: 'admin.' + adminToken, adminSessionToken: adminToken };
    const adminPage = await visit('/team/chat', adminCookies);
    assert.equal(adminPage.rendered.canClear, true);
    const clear = await visit('/team/chat', adminCookies, 'POST', {
        action: 'clear', _csrf: adminPage.rendered.csrf
    });
    assert.equal(clear.code, 200);
    assert.equal(clear.body.removed, 2);
    const adminDelete = await visit('/team/chat', adminCookies, 'POST', {
        action: 'delete', id: '1', conversation: 'general', _csrf: adminPage.rendered.csrf
    });
    assert.equal(adminDelete.code, 200);
    assert.doesNotMatch(queries.at(-1).sql, /sender_key = \$3/);

    active = false;
    assert.equal((await visit('/team/chat', cookies, 'POST', { body: 'hello', _csrf: page.rendered.csrf })).code, 403);
});

test('Team Chat renders hierarchy, message actions and admin clear', async () => {
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/chat/index');
    let html = '';
    await handler({
        teamChat: {
            user: { username: 'admin-user', name: 'Admin User' },
            chosen: ['admin', 'Admin'],
            roles: [['admin', 'Admin', '/team/admin'], ['representative', 'Representative', '/team/representative']],
            messages: [{
                id: 1, sender_name: 'Admin User', sender_role: 'admin', sender_role_key: 'admin',
                conversation_key: 'admin', body: 'Hello team', created_at: '2026-12-22T10:00:00Z',
                updated_at: '2026-12-22T10:05:00Z', mine: true, can_edit: true, can_delete: true
            }],
            csrf: 'csrf-token',
            scope: 'team-chat:admin:admin-user',
            activeConversation: 'admin',
            conversationTitle: 'Admin',
            conversationDescription: 'Private conversation for Admin',
            conversationHierarchy: [
                { key: 'general', label: 'General conversation', children: [] },
                { key: 'admin', label: 'Admin', children: [
                    { key: 'developer', label: 'Developer', children: [] },
                    { key: 'manager', label: 'Manager', children: [
                        { key: 'moderator', label: 'Moderator', children: [
                            { key: 'support', label: 'Support', children: [] }
                        ] }
                    ] }
                ] }
            ],
            visibleConversationKeys: new Set(['general', 'admin', 'developer', 'manager', 'moderator', 'support']),
            conversationSummaries: {
                admin: { count: 1, latest: { body: 'Hello team', created_at: '2026-12-22T10:00:00Z' } }
            },
            canClear: true
        }
    }, {
        send(body) { html = body; return this; }
    });

    assert.match(html, /team-chat-sidebar/);
    assert.match(html, /team-chat-pane/);
    assert.match(html, /team-chat-conversation is-active/);
    assert.match(html, /team-chat-message is-mine is-admin/);
    assert.match(html, /data-team-chat-current-role="admin"/);
    assert.match(html, /data-team-chat-conversation="admin"/);
    assert.match(html, /team-chat-account-menu/);
    assert.match(html, /team-chat-hierarchy/);
    assert.match(html, /team-chat-hierarchy-children/);
    assert.match(html, /href="\/team\/chat\?conversation=manager"/);
    assert.match(html, /team-chat-clear-all/);
    assert.match(html, /data-team-chat-edit/);
    assert.match(html, /data-team-chat-delete/);
    assert.match(html, /team-chat-message-edited/);
    assert.doesNotMatch(html, /workspace-chat-panel/);
});

test('Team Chat migration adds hierarchy, ownership and message action columns', () => {
    const sql = readFileSync(path.join(root, 'database/install/postgres/007-team-chat-actions.sql'), 'utf8');
    assert.match(sql, /ADD COLUMN IF NOT EXISTS sender_key/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS conversation_key/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS updated_at/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS deleted_at/);
    assert.match(sql, /team-chat-actions-v1/);
});
