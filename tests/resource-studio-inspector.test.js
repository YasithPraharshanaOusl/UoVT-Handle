import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createResourceAdminStore, buildResourceFilter } from '../lib/resource-admin-store.js';
import { renderLinksPage } from '../lib/admin-links-page.js';
import { registerAdminApi } from '../api/admin.js';
import { compileMysql } from '../database/dialect/mysql-translator.js';

test('placement page is bounded, parameterized, searched across full destination and preserves duplicate degree names', async () => {
    const calls = [];
    const pool = { query: async (sql, params = []) => {
        calls.push({ sql, params });
        if (sql.includes('information_schema.columns')) return { rows: [{ fields: 2 }] };
        if (sql.startsWith('SELECT COUNT(*)::INT AS total')) return { rows: [{ total: 11 }] };
        return { rows: [
            { id: 12, degree_course_id: 90, degree_name: 'BSc Computing', university_name: 'North University',
                faculty_name: 'Science', department_name: 'Computing', study_year: 2, semester: 1,
                subject_title: 'Networks', module_code: 'NET201', lecturer_name: 'A. Lecturer', curriculum_label: 'Core' },
            { id: 13, degree_course_id: 91, degree_name: 'BSc Computing', university_name: 'South University',
                faculty_name: 'Science', department_name: 'Computing', study_year: 2, semester: 1,
                subject_title: 'Networks', module_code: 'NET201', lecturer_name: 'B. Lecturer', curriculum_label: 'Core' }
        ] };
    } };
    const store = createResourceAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, validateVisibility: () => [] });
    const result = await store.getResourcePlacementPage(7, { query: 'North', page: 1, pageSize: 500 });
    assert.deepEqual(result, {
        items: [
            { id: 12, degree_course_id: 90, degree_name: 'BSc Computing', university_name: 'North University',
                faculty_name: 'Science', department_name: 'Computing', study_year: 2, semester: 1,
                subject_title: 'Networks', module_code: 'NET201', lecturer_name: 'A. Lecturer', curriculum_label: 'Core' },
            { id: 13, degree_course_id: 91, degree_name: 'BSc Computing', university_name: 'South University',
                faculty_name: 'Science', department_name: 'Computing', study_year: 2, semester: 1,
                subject_title: 'Networks', module_code: 'NET201', lecturer_name: 'B. Lecturer', curriculum_label: 'Core' }
        ],
        total: 11, page: 1, pageSize: 10, pageCount: 2
    });
    assert.deepEqual(calls[2].params, [7, '%North%', 10, 0]);
    assert.match(calls[2].sql, /COALESCE\(lecturer\.display_name, ''\) ILIKE \$2/);
    assert.match(calls[2].sql, /COALESCE\(placement\.curriculum_label, ''\) ILIKE \$2/);
    assert.match(calls[2].sql, /ORDER BY LOWER\(university\.name\).*placement\.id/);
    assert.doesNotMatch(calls[2].sql, /North/);
    assert.doesNotThrow(() => compileMysql(calls[0].sql));
    assert.doesNotThrow(() => compileMysql(calls[2].sql));
});

test('placements without optional teaching columns still load on the base academic schema', async () => {
    const calls = [];
    const pool = { query: async (sql, params = []) => {
        calls.push({ sql, params });
        if (sql.includes('information_schema.columns')) return { rows: [{ fields: 0 }] };
        if (sql.startsWith('SELECT COUNT(*)::INT AS total')) return { rows: [{ total: 0 }] };
        return { rows: [] };
    } };
    const store = createResourceAdminStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, validateVisibility: () => [] });
    const result = await store.getResourcePlacementPage(9, { query: 'BSc', page: 1 });
    assert.equal(result.total, 0);
    assert.doesNotMatch(calls[1].sql + calls[2].sql, /LEFT JOIN portal_lecturer|placement\.lecturer_assignment_id|placement\.curriculum_label/);
    assert.deepEqual(calls[2].params, [9, '%BSc%', 5, 0]);
});

test('Studio placement filters use server-side reported and cross-university records only', () => {
    const previous = process.env.RESOURCE_PLACEMENTS;
    process.env.RESOURCE_PLACEMENTS = 'on';
    try {
        assert.match(buildResourceFilter({ status: 'reported' }).whereSql, /report\.status IN \('open', 'reviewing'\)/);
        assert.match(buildResourceFilter({ status: 'broken-only' }).whereSql, /resource\.link_status = 'broken'/);
        assert.match(buildResourceFilter({ status: 'cross-university' }).whereSql, /COUNT\(DISTINCT placement_faculty\.university_id\) > 1/);
    } finally {
        if (previous === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = previous;
    }
});

test('Library renders real counts, removable server filters, Inspector triggers and the compact action header', () => {
    const previous = process.env.RESOURCE_PLACEMENTS;
    process.env.RESOURCE_PLACEMENTS = 'on';
    try {
        const resource = {
            id: 9, category: 'pastPaper', semester: 2, subject_title: 'Signals', description: 'A real resource description',
            link_type: 'yt', link_label: 'Module brief', link_url: 'https://example.org/course', active: true,
            visible_to_all_departments: false, admin_only: false, department_ids: [7],
            department_names: ['North University → Science → Computing'],
            scope_names: ['Degree course · North University → Science → Computing → BSc Computing'],
            degree_course_ids: [90], report_count: 1, link_status: 'ok', link_status_code: 200,
            opens: 23, up: 7, down: 2
        };
        const html = renderLinksPage({
            studio: true, resources: [resource], departments: [], pickableCourses: [],
            categories: [{ slug: 'pastPaper', label: 'Past papers' }], base: '/team/resource-studio/library',
            filters: { search: 'Signals', visibility: 'selected', status: 'reported', cover: 'all', category: 'pastPaper', batch: '', sort: 'newest',
                page: 2, pageSize: 25, total: 31, pageCount: 2, semester: '', audience: {
                    level: '', university: '', faculty: '', department: '', course: '', facultyOptions: [], departmentOptions: [], courseOptions: [], manyUniversities: false
                } }
        });
        assert.match(html, /31 resources/);
        assert.match(html, /href="\/team\/resource-studio\/import">Bulk import/);
        assert.match(html, /aria-label="Remove Search filter: Signals"/);
        assert.match(html, /Page 2 of 2/);
        assert.match(html, /resourceSearch=Signals/);
        assert.match(html, /class="am-row-title rs-inspector-open" data-drawer-open="link-drawer"/);
        assert.match(html, /aria-label="Open resource inspector for Signals"/);
        assert.doesNotMatch(html, /class="rs-access-count"/);
        assert.match(html, /class="[^"]*rs-visibility-icon/);
        assert.doesNotMatch(html, /class="rs-visibility-count"/);
        assert.match(html, /data-placement-search/);
        assert.match(html, /data-placement-retry/);
        assert.match(html, /data-fill-text="engagementText"/);
        assert.match(html, /data-column="category">Category/);
        assert.match(html, /data-column="feedback">Likes \/ dislikes/);
        assert.match(html, /class="rs-feedback-up"/);
        assert.match(html, /class="rs-feedback-down"/);
        assert.match(html, /7 likes · 2 dislikes/);
        assert.match(html, /href="\/team\/resource-studio\/access">Manage access/);
        assert.doesNotMatch(html, /Student view/);
    } finally {
        if (previous === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = previous;
    }
});

test('Inspector placement API is private, no-store, strictly validated and feature-gated', async t => {
    const previousAdmin = process.env.ADMIN_USERNAME;
    const previousPlacements = process.env.RESOURCE_PLACEMENTS;
    process.env.ADMIN_USERNAME = 'inspector-admin';
    process.env.RESOURCE_PLACEMENTS = 'on';
    t.after(() => {
        if (previousAdmin === undefined) delete process.env.ADMIN_USERNAME;
        else process.env.ADMIN_USERNAME = previousAdmin;
        if (previousPlacements === undefined) delete process.env.RESOURCE_PLACEMENTS;
        else process.env.RESOURCE_PLACEMENTS = previousPlacements;
    });
    const calls = [];
    const app = express();
    app.locals.portalStore = {
        getSession: async token => token === 'good' ? 'inspector-admin' : null,
        getResourcePlacementPage: async (resourceId, options) => {
            calls.push({ resourceId, options });
            return { items: [{ id: '4', university_name: 'North University', faculty_name: 'Science',
                department_name: 'Computing', degree_name: 'BSc Computing', degree_course_id: '90',
                study_year: 2, semester: 1, subject_title: 'Networks', module_code: 'NET201',
                lecturer_name: 'A. Lecturer', curriculum_label: 'Core' }],
            total: 21, page: options.page, pageSize: 5, pageCount: 5 };
        }
    };
    registerAdminApi(app);
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(resolve => server.once('listening', resolve));
    const endpoint = `http://127.0.0.1:${server.address().port}/team/admin/api/resource-studio/resources/7/placements`;
    const response = await fetch(`${endpoint}?q=North&page=2`, { headers: { cookie: 'adminSessionToken=good' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.equal(data.total, 21);
    assert.equal(data.items[0].degreeId, '90');
    assert.equal(data.items[0].lecturer, 'A. Lecturer');
    assert.deepEqual(calls, [{ resourceId: 7, options: { query: 'North', page: 2, pageSize: 5 } }]);
    assert.equal((await fetch(endpoint)).status, 401);
    for (const suffix of ['?page=1e2', '?page=0', `?q=${'x'.repeat(101)}`, '?q[]=North']) {
        assert.equal((await fetch(`${endpoint}${suffix}`, { headers: { cookie: 'adminSessionToken=good' } })).status, 400, suffix);
    }
    process.env.RESOURCE_PLACEMENTS = 'off';
    assert.equal((await fetch(endpoint, { headers: { cookie: 'adminSessionToken=good' } })).status, 404);
});
