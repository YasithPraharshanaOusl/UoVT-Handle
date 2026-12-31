import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import { registerResourceStudio } from '../lib/resource-studio.js';

const rootDir = fileURLToPath(new URL('../', import.meta.url));

test('Studio popup and standalone page share the authenticated resource form and validation', async t => {
    const app = express();
    const renderer = createPageRenderer({ rootDir, watchFiles: false });
    const previous = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'studio-tester';
    t.after(() => {
        if (previous === undefined) delete process.env.ADMIN_USERNAME;
        else process.env.ADMIN_USERNAME = previous;
    });
    const writes = [];
    let enabled = true;
    let libraryFilters;
    app.locals.portalStore = {
        initialize: async () => {},
        getSession: async key => key === 'valid' ? 'studio-tester' : null,
        getSystemSettings: async () => ({ featureSubmissions: enabled }),
        getActiveDepartments: async () => [],
        getDepartments: async () => [],
        getPendingOrganizationRequests: async () => [],
        getAdminResources: async filters => { libraryFilters = filters; return []; },
        getLinkHealth: async () => ({ broken: 0, reported: 0, unsure: 0 }),
        getUniversities: async () => [{ id: 7, name: 'Campus & Centre', active: true }],
        getFaculties: async () => [],
        getAllDegreeCourseRows: async () => [],
        getResourceCategories: async () => [{ slug: 'pastPaper', label: 'Papers' }],
        saveResource: async (...args) => { writes.push(args); return true; }
    };
    app.use(express.urlencoded({ extended: false }));
    registerResourceStudio(app, async (page, req, res) => (await renderer.load(page))(req, res));
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/team/resource-studio';
    const endpoint = base + '/create?panel=1';
    const headers = { cookie: 'adminSessionToken=valid' };
    const resource = { pageClass: 'pastPaper', semNumber: '2', title: 'Example paper',
        label: 'Open', url: 'https://example.com/content', linkType: 'default',
        visibilityMode: 'university', universityIds: '7' };
    for (const method of ['GET', 'POST']) {
        const blocked = await fetch(endpoint, { method, redirect: 'manual' });
        assert.equal(blocked.status, 302);
        assert.equal(blocked.headers.get('location'), '/team/admin/login');
    }
    const { form, termMap } = await (await fetch(endpoint, { headers })).json();
    assert.match(form, /id="resourceForm"/);
    assert.equal(form.match(/data-wizard-step=/g).length, 4);
    assert.match(form, /Campus &amp; Centre/);
    assert.doesNotMatch(form, /<script|<body/);
    assert.deepEqual(termMap, []);
    for (const page of ['create', 'import']) {
        const html = await (await fetch(base + '/' + page, { headers })).text();
        assert.match(html, /js\/admin-resource-entry.js/);
        assert.match(html, /Resource Studio sections/);
        if (page === 'create') {
            assert.match(html, /action="\/team\/resource-studio\/create" id="resourceForm"/);
            assert.doesNotMatch(html, /id="rs-create"/);
        } else {
            assert.match(html, /data-bulk-import-form/);
            assert.match(html, /<dialog id="rs-create"/);
        }
    }
    const response = await fetch(base + '/library?resourceVisibility=admin&resourceSearch=notes', { headers });
    assert.equal(response.status, 200);
    const library = await response.text();
    assert.equal(libraryFilters.visibility, 'admin');
    assert.equal(libraryFilters.query, 'notes');
    assert.equal(library.match(/type="search" name="resourceSearch"/g).length, 1);
    assert.match(library, /class="rs-library-head"/);
    assert.match(library, /id="cover-open"/);
    assert.match(library, /<dialog id="rs-create"/);
    assert.match(library, /data-link-check[\s\S]+action="\/team\/resource-studio\/library"/);
    const submit = (changes = {}) => fetch(endpoint, {
        method: 'POST', headers, body: new URLSearchParams({ ...resource, ...changes })
    });
    enabled = false;
    assert.equal((await submit()).status, 503);
    enabled = true;
    assert.equal((await (await submit({ universityIds: '8' })).json()).saved, false);
    assert.equal(writes.length, 0);
    assert.equal((await (await submit()).json()).saved, true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][1], '2');
    assert.deepEqual(writes[0][3].universityIds, [7]);
    assert.equal(writes[0][3].all, false);
});
