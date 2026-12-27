import { servedCssGzipSize } from './helpers/served-css-budget.js';
// Tests for server-side paging for admin resources and student lists (SPD-12),
// and CSS budget measurements per space (SPD-07).
// Run with:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPortalStore } from '../lib/portal-store.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const previousAdminUsername = process.env.ADMIN_USERNAME;
process.env.ADMIN_USERNAME = 'admin-user';

test.after(() => {
    if (previousAdminUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminUsername;
});

class MockPool {
    constructor() {
        this.queries = [];
        MockPool.last = this;
    }
    async query(sql, values = []) {
        this.queries.push({ sql: sql.trim(), values });
        // Platform schema probe check
        if (sql.includes('information_schema.tables')) {
            return { rows: [{ exists: 1 }] };
        }
        // Count queries
        if (sql.includes('SELECT COUNT(DISTINCT resource.id)::INT AS total')) {
            return { rows: [{ total: 60 }] };
        }
        if (sql.includes('COUNT(*)::INT AS total')) {
            return { rows: [{ total: 80 }] };
        }
        // Resource query
        if (sql.includes('FROM portal_resources AS resource')) {
            const rows = Array.from({ length: 25 }, (_, i) => ({
                id: i + 1,
                category: 'handbook',
                semester: 1,
                subject_title: `Subject ${i + 1}`,
                link_type: 'drive',
                link_label: `Notes ${i + 1}`,
                link_url: `https://example.com/res/${i + 1}`,
                visible_to_all_departments: true,
                active: true,
                department_ids: [1],
                department_names: ['ULLMS → Engineering → Software']
            }));
            return { rows };
        }
        // Users query
        if (sql.includes('FROM portal_users AS student')) {
            const rows = Array.from({ length: 25 }, (_, i) => ({
                username: `student${i + 1}`,
                university_index_no: `ENG/${i + 1}`,
                university_email: `student${i + 1}@university.example`,
                created_at: new Date('2026-01-01'),
                current_semester: 1,
                account_active: true,
                account_approved: true,
                email_verified: true,
                account_locked: false,
                lock_reason: null,
                locked_at: null,
                failed_login_count: 0,
                locked_device_ref: null,
                locked_device_blocked: false,
                university_id: 1,
                university: 'ULLMS',
                is_home: true,
                organization_request_id: null,
                faculty: 'Faculty of Engineering',
                department_id: 1,
                department: 'Department of Software Engineering'
            }));
            return { rows };
        }
        return { rows: [] };
    }
    async connect() {
        return {
            query: (sql, values) => this.query(sql, values),
            release: () => {}
        };
    }
}

// -----------------------------------------------------------------------------
// SPD-12: getAdminResources server-side paging & filtering
// -----------------------------------------------------------------------------

test('getAdminResources: un-paged mode returns array directly for backwards compatibility', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@db.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: MockPool });
    const resources = await store.getAdminResources();
    assert.ok(Array.isArray(resources), 'expected plain array when called with no options');
    assert.equal(resources.length, 25);
    const lastQuery = MockPool.last.queries.at(-1);
    assert.doesNotMatch(lastQuery.sql, /LIMIT\s+\$\d+\s+OFFSET\s+\$\d+/);
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

test('getAdminResources: paged mode paginates on the server with 25 items per page and count', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@db.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: MockPool });
    const result = await store.getAdminResources({ page: 2, pageSize: 25, paged: true });

    assert.equal(typeof result, 'object');
    assert.equal(result.total, 60);
    assert.equal(result.page, 2);
    assert.equal(result.pageSize, 25);
    assert.equal(result.pageCount, 3); // ceil(60 / 25) = 3
    assert.equal(result.items.length, 25);

    // Verify SQL query had LIMIT and OFFSET
    const queries = MockPool.last.queries;
    const countQuery = queries.find(q => q.sql.includes('SELECT COUNT(DISTINCT resource.id)::INT AS total'));
    assert.ok(countQuery, 'expected a COUNT query');

    const selectQuery = queries.find(q => q.sql.includes('LIMIT $') && q.sql.includes('OFFSET $'));
    assert.ok(selectQuery, 'expected query with LIMIT and OFFSET');
    assert.deepEqual(selectQuery.values.slice(-2), [25, 25]); // pageSize 25, offset (2-1)*25 = 25
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

test('getAdminResources: applies search, visibility, and status filters in SQL', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@db.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: MockPool });
    await store.getAdminResources({
        query: 'algorithms',
        visibility: 'public',
        status: 'active',
        page: 1,
        pageSize: 10,
        paged: true
    });

    const selectQuery = MockPool.last.queries.find(q => q.sql.includes('FROM portal_resources AS resource') && q.sql.includes('LIMIT'));
    assert.ok(selectQuery);
    assert.match(selectQuery.sql, /resource\.subject_title ILIKE \$1/);
    assert.match(selectQuery.sql, /resource\.visible_to_all_departments = TRUE/);
    assert.match(selectQuery.sql, /resource\.active = TRUE/);
    assert.equal(selectQuery.values[0], '%algorithms%');
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

// -----------------------------------------------------------------------------
// SPD-12: getAdminUsers server-side paging & filtering
// -----------------------------------------------------------------------------

test('getAdminUsers: un-paged mode retains LIMIT 1000 and returns array directly', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@db.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: MockPool });
    const users = await store.getAdminUsers({ scope: 'locked' });
    assert.ok(Array.isArray(users), 'expected plain array without paged option');
    assert.equal(users.length, 25);
    const lastQuery = MockPool.last.queries.at(-1);
    assert.match(lastQuery.sql, /LIMIT 1000/);
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

test('getAdminUsers: paged mode paginates with 25 students per page, counts total, and returns page info', async () => {
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgresql://u:p@db.supabase.com:6543/postgres';
    const store = createPortalStore({ PoolClass: MockPool });
    const result = await store.getAdminUsers({
        query: 'kamal',
        scope: 'home',
        page: 2,
        pageSize: 25,
        paged: true
    });

    assert.equal(result.total, 80);
    assert.equal(result.page, 2);
    assert.equal(result.pageSize, 25);
    assert.equal(result.pageCount, 4); // ceil(80 / 25) = 4
    assert.equal(result.users.length, 25);

    const countQuery = MockPool.last.queries.find(q => q.sql.includes('COUNT(*)::INT AS total') && q.sql.includes('FROM portal_users AS student'));
    assert.ok(countQuery);
    const selectQuery = MockPool.last.queries.find(q => q.sql.includes('LIMIT $5 OFFSET $6'));
    assert.ok(selectQuery);
    assert.deepEqual(selectQuery.values.slice(-2), [25, 25]);
    delete process.env.SUPABASE_DB_CONNECTION_STRING;
});

// -----------------------------------------------------------------------------
// Admin pages rendering with server-side pagination links
// -----------------------------------------------------------------------------

function createFakeResponse() {
    return {
        headers: {},
        statusCode: 200,
        setHeader(name, value) { this.headers[name] = value; return this; },
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, url) { this.statusCode = code; this.redirectUrl = url; return this; }
    };
}

test('admin student list renders server-side page links with query preservation', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/users');

    const fakeStore = {
        initialize: async () => {},
        getSession: async (token, type) => (token === 'admin-token' && type === 'admin' ? 'admin-user' : null),
        getAdminUsers: async ({ query, scope, page = 1, pageSize = 25 }) => ({
            total: 55,
            page: Number(page) || 1,
            pageSize,
            pageCount: 3,
            users: [{
                username: 'sample_student',
                university_index_no: '2026/SE/001',
                university_email: 'student@university.example',
                created_at: new Date('2026-01-01'),
                current_semester: 2,
                account_active: true,
                account_approved: true,
                university: 'ULLMS',
                faculty: 'Faculty of Engineering',
                department: 'Software Engineering'
            }]
        }),
        getUniversities: async () => [{ id: 1, name: 'ULLMS', active: true }],
        getDepartments: async () => [{ id: 1, name: 'Software Engineering', active: true, faculty_active: true, university_active: true }]
    };

    const req = {
        method: 'GET',
        query: { q: 'sample', page: '2' },
        headers: { cookie: 'adminSessionToken=admin-token' },
        app: { locals: { portalStore: fakeStore } }
    };
    const res = createFakeResponse();
    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body, /Showing 26–50 of 55 students/);
    assert.match(res.body, /href="\/team\/admin\/users\?q=sample"[^>]*>Previous/, 'Previous link points to page 1 (page 1 is the default, so it has no page number)');
    assert.match(res.body, /href="\/team\/admin\/users\?q=sample&amp;page=3"/, 'Next link points to page 3');
    assert.match(res.body, /Page 2 of 3/);
    assert.match(res.body, /<input type="hidden" name="page" value="2">/, 'action forms preserve current page');
});

test('admin settings page renders server-side resource pagination and filter form', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/admin/settings');

    const fakeStore = {
        initialize: async () => {},
        getSession: async (token, type) => (token === 'admin-token' && type === 'admin' ? 'admin-user' : null),
        getUniversities: async () => [{ id: 1, name: 'ULLMS', active: true, is_home: true, faculty_count: 1, student_count: 10 }],
        getFaculties: async () => [{ id: 1, name: 'Engineering', active: true, university_active: true, university: 'ULLMS', department_count: 1 }],
        getDepartments: async () => [{ id: 1, name: 'Software', active: true, faculty_active: true, university_active: true, university: 'ULLMS', faculty: 'Engineering' }],
        getAdminResources: async ({ query, visibility, status, page = 1, pageSize = 25 }) => ({
            total: 62,
            page: Number(page) || 1,
            pageSize,
            pageCount: 3,
            items: [{
                id: 101,
                category: 'handbook',
                semester: 1,
                subject_title: 'Computer Architecture',
                link_type: 'drive',
                link_label: 'Lecture Slides',
                link_url: 'https://drive.google.com/example',
                visible_to_all_departments: true,
                active: true,
                department_ids: [],
                department_names: []
            }]
        }),
        getPendingOrganizationRequests: async () => [],
        getAllDegreeCourseRows: async () => [],
        getResourceCategories: async () => [{ slug: 'handbook', label: 'Handbooks', icon: '📖', system_category: true, active: true }]
    };

    const req = {
        method: 'GET',
        params: { action: 'links' },
        query: { resourceSearch: 'Architecture', resourcePage: '1' },
        headers: { cookie: 'adminSessionToken=admin-token' },
        app: { locals: { portalStore: fakeStore } }
    };
    const res = createFakeResponse();
    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body, /Showing 1–25 of 62 links/);
    assert.match(res.body, /href="\/team\/admin\/links\?resourceSearch=Architecture&amp;resourcePage=2"/, 'Next link points to page 2');
    assert.match(res.body, /Page 1 of 3/);
    assert.match(res.body, /<form class="am-toolbar" method="GET" action="\/team\/admin\/links"/);
    assert.match(res.body, /<input type="hidden" name="resourcePage" value="1">/, 'resource action forms carry page');
});

// -----------------------------------------------------------------------------
// SPD-07: CSS file size audit against the 40 KB gzip budget
// -----------------------------------------------------------------------------

test('CSS budget audit (SPD-07): measures loaded CSS per space against 40 KB gzip budget', () => {
    const cssDir = path.join(root, 'pages', 'css');
    const gzipSize = name => {
        const filePath = path.join(cssDir, name);
        if (!fs.existsSync(filePath)) return 0;
        return servedCssGzipSize(fs.readFileSync(filePath, 'utf8'));
    };

    // Global overhead injected by server.js on every HTML response:
    const injectedGzip = gzipSize('tokens.css') + gzipSize('theme.css') + gzipSize('styles.css') + gzipSize('loading.css');

    // 1. Public pages: server.js + global.css + content.css
    const publicGzip = injectedGzip + gzipSize('global.css') + gzipSize('content.css');
    assert.ok(publicGzip < 40 * 1024, `Public CSS exceeded 40 KB: ${(publicGzip / 1024).toFixed(1)} KB`);

    // 2. Student account: server.js + global.css + account.css
    const studentGzip = injectedGzip + gzipSize('global.css') + gzipSize('account.css');
    assert.ok(studentGzip < 40 * 1024, `Student CSS exceeded 40 KB: ${(studentGzip / 1024).toFixed(1)} KB`);

    // 3. Developer workspace: server.js + developer.css
    const developerGzip = injectedGzip + gzipSize('developer.css');
    assert.ok(developerGzip < 40 * 1024, `Developer CSS exceeded 40 KB: ${(developerGzip / 1024).toFixed(1)} KB`);

    // 4. Admin workspace: server.js + global.css + admin.css + admin-polish.css
    const adminGzip = injectedGzip + gzipSize('global.css') + gzipSize('admin.css') + gzipSize('admin-polish.css');
    assert.ok(adminGzip < 40 * 1024, `Admin CSS exceeded 40 KB: ${(adminGzip / 1024).toFixed(1)} KB`);

    // 5. Support workspace: server.js + global.css + admin.css + admin-polish.css + team.css
    const supportGzip = injectedGzip + gzipSize('global.css') + gzipSize('admin.css') + gzipSize('admin-polish.css') + gzipSize('team.css');
    assert.ok(supportGzip < 40 * 1024, `Shared support CSS exceeded 40 KB: ${(supportGzip / 1024).toFixed(1)} KB`);

    // The inbox adds its workflow-specific responsive table, pagination and alert controls only on that route.
    const supportInboxGzip = supportGzip + gzipSize('support-inbox.css');
    assert.ok(supportInboxGzip < 45 * 1024, `Support Inbox CSS exceeded 45 KB: ${(supportInboxGzip / 1024).toFixed(1)} KB`);
});
