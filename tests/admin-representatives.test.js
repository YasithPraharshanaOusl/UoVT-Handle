import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import { registerAdminApi } from '../api/admin.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const previousAdminUsername = process.env.ADMIN_USERNAME;
process.env.ADMIN_USERNAME = 'admin-user';

test.after(() => {
    if (previousAdminUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminUsername;
});

function createResponse() {
    return {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; return this; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    };
}

test('admin dashboard stats API includes representative workflow totals', async () => {
    const handlers = new Map();
    const representatives = {
        pending_requests: 2,
        approved_representatives: 4,
        pending_submissions: 3,
        unread_messages: 5
    };
    const app = {
        locals: {
            portalStore: {
                async getSession(token, type) {
                    return token === 'admin-token' && type === 'admin' ? 'admin-user' : null;
                },
                async initialize() {},
                async getAdminDashboardStats() { return { totals: {}, representatives }; },
                async getUserCapacity() { return {}; },
                async countUnreadNotifications() { return 0; }
            }
        },
        get(route, handler) { handlers.set(route, handler); }
    };
    registerAdminApi(app);
    const response = createResponse();

    await handlers.get('/team/admin/api/stats')({
        headers: { cookie: 'adminSessionToken=admin-token' },
        path: '/team/admin/api/stats'
    }, response);

    assert.deepEqual(response.body.representatives, representatives);
    assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('admin dashboard links representative totals to the consolidated workflow', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/dashboard');
    const store = {
        async getSession(token, type) {
            return token === 'admin-token' && type === 'admin' ? 'admin-user' : null;
        },
        async initialize() {},
        async getUserCapacity() {
            return {
                total: 0, effectiveLimit: 0, remaining: 0, adminLimit: 0,
                developerLimit: 0, lockedByDeveloper: false
            };
        },
        async getNotifications() { return []; },
        async countUnreadNotifications() { return 0; },
        async getAdminUsers() { return []; },
        async getAdminAnnouncements() { return []; }
    };
    const response = createResponse();

    await handler({
        method: 'GET',
        query: {},
        headers: { cookie: 'adminSessionToken=admin-token' },
        app: { locals: { portalStore: store } }
    }, response);

    assert.equal(response.statusCode, undefined);
    assert.match(response.body, /id="pendingRepresentativeRequests"/);
    assert.match(response.body, /id="approvedRepresentatives"/);
    assert.match(response.body, /id="pendingRepresentativeVideos"/);
    assert.match(response.body, /id="unreadRepresentativeMessages"/);
    assert.match(response.body, /href="\/team\/admin\/representatives#representative-requests"/);
    assert.match(response.body, /href="\/team\/admin\/representatives#representative-submissions"/);
    assert.match(response.body, /href="\/team\/admin\/representatives#representative-conversations"/);
});

test('representative management keeps its workflows addressable from dashboard links', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/representatives');
    const store = {
        async getSession(token, type) {
            return token === 'admin-token' && type === 'admin' ? 'admin-user' : null;
        },
        async initialize() {},
        async getAdminRepresentativeRequests() {
            return [{
                display_name: 'Nila Student', username: 'nila', university_email: 'nila@example.edu',
                assigned_department: 'Information Technology', assigned_faculty: 'Technology',
                assigned_university: 'University of Vocational Technology', student_count: 24, status: 'pending'
            }];
        },
        async listAdminRepresentativeSubmissions() {
            return [{
                id: 8, title: 'Network lecture 1', course: 'Networking', semester: 2,
                representative_name: 'Nila Student', department: 'Information Technology',
                link_url: 'https://youtu.be/example', note: 'Updated version', status: 'pending'
            }];
        },
        async listAdminRepresentativeMessages() {
            return [{ username: 'nila', display_name: 'Nila Student', department: 'Information Technology', unread_count: 2 }];
        }
    };
    const response = createResponse();

    await handler({
        headers: { cookie: 'adminSessionToken=admin-token' },
        app: { locals: { portalStore: store } }
    }, response);

    assert.match(response.body, /id="representative-requests"/);
    assert.match(response.body, /id="representative-submissions"/);
    assert.match(response.body, /id="representative-conversations"/);
    assert.match(response.body, /role="tablist" aria-label="Representative management sections"/);
    assert.match(response.body, /id="rep-tab-requests" role="tab" aria-controls="representative-requests" aria-selected="true"/);
    assert.match(response.body, /id="rep-tab-submissions" role="tab" aria-controls="representative-submissions" aria-selected="false"/);
    assert.match(response.body, /id="rep-tab-conversations" role="tab" aria-controls="representative-conversations" aria-selected="false"/);
    assert.match(response.body, /role="tabpanel" aria-labelledby="rep-tab-requests"/);
    assert.match(response.body, /role="tabpanel" aria-labelledby="rep-tab-submissions" tabindex="0" hidden/);
    assert.match(response.body, /role="tabpanel" aria-labelledby="rep-tab-conversations" tabindex="0" hidden/);
    assert.match(response.body, /Grant representative access/);
    assert.match(response.body, /Decline request/);
    assert.match(response.body, /Nila Student/);
    assert.match(response.body, /Network lecture 1/);
    assert.match(response.body, /Unread messages/);
    assert.match(response.body, /data-admin-chat-form/);
    assert.match(response.body, /data-admin-thread/);
    assert.match(response.body, /data-thread-avatar/);
    assert.match(response.body, /data-message-length/);
    assert.match(response.body, /Your conversations, all in one place/);
});
