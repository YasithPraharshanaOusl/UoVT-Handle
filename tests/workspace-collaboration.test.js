import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const previousAdminUsername = process.env.ADMIN_USERNAME;
process.env.ADMIN_USERNAME = 'admin-user';

function response() {
    return {
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    };
}

function createHarness({ developer = 'developer-user' } = {}) {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const store = {
        async getSession(token, type) {
            return token === 'admin-token' && type === 'admin' ? 'admin-user' : null;
        }
    };
    const app = {
        locals: {
            portalStore: store,
            developerAuth: {
                async require(req, res) {
                    if (developer) return developer;
                    res.redirect(302, '/team/develop/login');
                    return null;
                }
            }
        }
    };
    return { handlerPromise: renderer.load('team/collaboration'), app };
}

test.after(() => {
    if (previousAdminUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminUsername;
});

test('Admin and Developer team-chat URLs redirect to the central chat workspace', async () => {
    const { handlerPromise, app } = createHarness();
    const handler = await handlerPromise;

    const admin = response();
    await handler({
        method: 'GET',
        path: '/team/admin/collaboration',
        headers: { cookie: 'adminSessionToken=admin-token' },
        app
    }, admin);
    assert.equal(admin.statusCode, 303);
    assert.equal(admin.location, '/team/admin/chat');

    const developer = response();
    await handler({
        method: 'GET',
        path: '/team/develop/collaboration',
        headers: { cookie: 'developerSessionToken=valid' },
        app
    }, developer);
    assert.equal(developer.statusCode, 303);
    assert.equal(developer.location, '/team/develop/chat');
});

test('old team-chat URLs keep their authentication checks', async () => {
    const { handlerPromise, app } = createHarness({ developer: null });
    const handler = await handlerPromise;

    const deniedAdmin = response();
    await handler({
        method: 'GET',
        path: '/team/admin/collaboration',
        headers: { cookie: '' },
        app
    }, deniedAdmin);
    assert.equal(deniedAdmin.statusCode, 302);
    assert.equal(deniedAdmin.location, '/team/admin/login');

    const deniedDeveloper = response();
    await handler({
        method: 'GET',
        path: '/team/develop/collaboration',
        headers: { cookie: '' },
        app
    }, deniedDeveloper);
    assert.equal(deniedDeveloper.statusCode, 302);
    assert.equal(deniedDeveloper.location, '/team/develop/login');
});
