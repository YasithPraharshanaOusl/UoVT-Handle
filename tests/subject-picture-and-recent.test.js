// S-08 (a picture on every subject card) and S-10 ("continue where you left off"), and the schema step (v35) they share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { readSubjectImage, SAMPLE_PICTURES, DEFAULT_PICTURE, MAX_IMAGE_LENGTH } from '../lib/subject-image.js';
import { createSubjectImageStore } from '../lib/subject-image-store.js';
import { createStudentRecentStore } from '../lib/student-recent-store.js';
import { createResourceStore } from '../lib/resource-store.js';
import { buildDashboard } from '../lib/dashboard-stats.js';
import { registerStudentApi } from '../api/student.js';
import { clearLibraryCache } from '../lib/library-data.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

// ---------- S-08
test('S-08: a picture is nothing, a sample picture, or a secure https address; anything else is refused with a message', () => {
    assert.deepEqual(readSubjectImage(''), { ok: true, value: null });
    assert.deepEqual(readSubjectImage('   '), { ok: true, value: null });
    assert.deepEqual(readSubjectImage(undefined), { ok: true, value: null });
    assert.deepEqual(readSubjectImage('/subject-images/book.svg'), { ok: true, value: '/subject-images/book.svg' });
    assert.deepEqual(readSubjectImage(' https://images.example.lk/maths.png '), { ok: true, value: 'https://images.example.lk/maths.png' });
    for (const bad of ['http://x.lk/a.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', '//x.lk/a.png', '/subject-images/../secret.svg', '/subject-images/other.svg',
        'https://x.lk/a b.png', 'https://user:pw@x.lk/a.png', 'https://x.lk/a".png', "https://x.lk/a'.png", 'https://x.lk/<a>.png', 'https:///a.png', 'not a url',
        'https://x.lk/' + 'a'.repeat(MAX_IMAGE_LENGTH)]) {
        const read = readSubjectImage(bad);
        assert.equal(read.ok, false, bad);
        assert.match(read.error, /sample pictures or a secure https/);
    }
});

test('S-08: every sample picture and the default picture exist as small, script-free SVG files', () => {
    for (const path of [...SAMPLE_PICTURES.map(item => item.value), DEFAULT_PICTURE]) {
        const file = new URL('../public' + path, import.meta.url);
        assert.ok(existsSync(file), path);
        const svg = readFileSync(file, 'utf8');
        assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 320 180"/);
        assert.doesNotMatch(svg, /<script|onload|href=|<image|foreignObject/i, path);
        assert.ok(svg.length < 2000, path + ' stays small');
    }
});

test('S-08: saving a picture sets it on every link of the subject (any letter case) and clears the cached library', async () => {
    const queries = []; let cleared = 0;
    const store = createSubjectImageStore({ getPool: () => ({ query: async (sql, params) => { queries.push({ sql, params }); return { rowCount: 3 }; } }), clearMemo: () => { cleared++; } });
    assert.equal(await store.setSubjectImage('notes', '3', 'Maths', '/subject-images/math.svg'), 3);
    assert.match(queries[0].sql, /UPDATE portal_resources\s+SET subject_image_url = \$4/);
    assert.match(queries[0].sql, /category = \$1 AND semester = \$2::INT AND LOWER\(subject_title\) = LOWER\(\$3\)/);
    assert.deepEqual(queries[0].params, ['notes', '3', 'Maths', '/subject-images/math.svg']);
    assert.equal(cleared, 1);
    await store.setSubjectImage('notes', '3', 'Maths', null);
    assert.equal(queries[1].params[3], null, 'null clears it');
});

test('S-08: the library data gives a subject its picture from the first link that has one, and none when no link has', async () => {
    const rows = [
        { id: 1, category: 'notes', semester: 3, subject_title: 'Maths', link_type: 'drive', link_label: 'A', link_url: 'https://a.lk', subject_image_url: null },
        { id: 2, category: 'notes', semester: 3, subject_title: 'maths', link_type: 'drive', link_label: 'B', link_url: 'https://b.lk', subject_image_url: '/subject-images/math.svg' },
        { id: 3, category: 'notes', semester: 3, subject_title: 'Physics', link_type: 'drive', link_label: 'C', link_url: 'https://c.lk', subject_image_url: null }
    ];
    const store = createResourceStore({
        getPool: () => ({ query: async () => ({ rows, rowCount: rows.length }) }), memo: async (key, seconds, load) => load(), memoSeconds: 30,
        ensureLegacyImport: async () => {}, getResourceCategories: async () => [{ slug: 'notes' }], validateVisibility: v => v
    });
    const subjects = (await store.getPortalDatabase(1)).notes['3'];
    assert.equal(subjects[0].title, 'Maths');
    assert.equal(subjects[0].image, '/subject-images/math.svg');
    assert.ok(!('image' in subjects[1]), 'no picture: the key is absent and the card shows the default');
});

test('S-08: the admin drawer has the sample picker and the address box, and the save checks the picture before it changes anything', () => {
    const drawer = read('lib/admin-links-page.js');
    assert.match(drawer, /name="subjectImageSample"/);
    assert.match(drawer, /name="subjectImageUrl" type="url" maxlength="2048"/);
    assert.match(drawer, /name="subjectImageWas"/);
    assert.match(drawer, /subjectImageWas: resource\.subject_image_url \|\| ''/);
    const settings = read('pages/team/admin/settings.jsx');
    assert.match(settings, /readSubjectImage\(String\(req\.body\?\.subjectImageUrl/);
    assert.match(settings, /else if \(!imageRead\.ok\) \{\s*\[message, messageType\] = \[imageRead\.error, 'error'\];/);
    assert.match(settings, /if \(imageChanged\) await store\.setSubjectImage\?\.\(category, semester, subjectTitle, imageRead\.value\)/);
    const rows = read('lib/resource-admin-store.js');
    assert.equal((rows.match(/resource\.batch, resource\.subject_image_url, resource\.created_at/g) || []).length, 2, 'both admin lists carry the picture');
});

test('S-08: the card builds a lazy, referrer-free, decorative picture and falls back to the default one', () => {
    const script = read('pages/js/library-card.js');
    assert.match(script, /card\.append\(buildSubjectPicture\(subject\)\);/);
    assert.match(script, /\/\^https:\\\/\\\/\[\^\\s"'<>\]\+\$\/\.test\(given\)/);
    assert.match(script, /image\.alt = ''/);
    assert.match(script, /image\.loading = 'lazy'/);
    assert.match(script, /image\.referrerPolicy = 'no-referrer'/);
    assert.match(script, /image\.addEventListener\('error'/);
    assert.match(read('pages/css/library-cards.css'), /\.subject-card-picture \{[^}]*aspect-ratio: 16 \/ 9/);
});

// ---------- S-10
const ROWS = [
    { resource_id: 7, clicked_at: '2026-12-10T10:00:00Z', category: 'notes', subject_title: 'Maths', link_label: 'Slides', link_url: 'https://a.lk', category_label: 'Notes', category_icon: 'N' },
    { resource_id: 7, clicked_at: '2026-12-10T09:00:00Z', category: 'notes', subject_title: 'Maths', link_label: 'Slides', link_url: 'https://a.lk', category_label: 'Notes', category_icon: 'N' },
    { resource_id: 5, clicked_at: '2026-12-09T09:00:00Z', category: 'papers', subject_title: 'Physics', link_label: 'Paper', link_url: 'https://b.lk', category_label: 'Papers', category_icon: 'P' },
    { resource_id: 7, clicked_at: '2026-12-08T09:00:00Z', category: 'notes', subject_title: 'Maths', link_label: 'Slides', link_url: 'https://a.lk', category_label: 'Notes', category_icon: 'N' },
    { resource_id: 3, clicked_at: '2026-12-07T09:00:00Z', category: 'notes', subject_title: 'Chem', link_label: 'Notes', link_url: 'https://c.lk', category_label: 'Notes', category_icon: 'N' },
    { resource_id: 2, clicked_at: '2026-12-06T09:00:00Z', category: 'notes', subject_title: 'Bio', link_label: 'Notes', link_url: 'https://d.lk', category_label: 'Notes', category_icon: 'N' }
];

test('S-10: the last three different resources, newest first, from the clicks that already hold the username', async () => {
    const queries = [];
    const store = createStudentRecentStore({ getPool: () => ({ query: async (sql, params) => { queries.push({ sql, params }); return { rows: ROWS }; } }) });
    const recent = await store.getStudentRecentResources('nimal', 2, 9);
    assert.deepEqual(recent.map(row => row.resource_id), [7, 5, 3], 'a resource opened many times is listed once, at its newest open');
    assert.deepEqual(queries[0].params, ['nimal', 2, 9]);
    assert.match(queries[0].sql, /FROM portal_resource_clicks AS click/);
    assert.match(queries[0].sql, /click\.username = \$1/);
    assert.match(queries[0].sql, /resource\.active = TRUE/);
    assert.match(queries[0].sql, /category\.active = TRUE/);
    assert.match(queries[0].sql, /portal_resource_departments/, 'only what this student may see today');
    assert.match(queries[0].sql, /ORDER BY click\.clicked_at DESC/);
    assert.doesNotMatch(queries[0].sql, /GROUP BY|DISTINCT ON/, 'plain SQL, the same on PostgreSQL and MySQL');
    assert.equal((await store.getStudentRecentResources('nimal', 2, null, 1)).length, 1);
});

test('S-10: the dashboard answer carries at most three clean items; a bad date becomes empty', () => {
    const profile = { current_semester: 2, department: 'BST' };
    const answer = buildDashboard(profile, { created_at: new Date(), login_count: 1 }, {}, [], [...ROWS.slice(0, 3), ...ROWS.slice(4), { resource_id: 9, clicked_at: 'garbage', link_url: 'https://z.lk' }]);
    assert.equal(answer.recent.length, 3);
    assert.deepEqual(answer.recent[0], { resourceId: 7, label: 'Slides', subject: 'Maths', url: 'https://a.lk', category: 'Notes', icon: 'N', openedAt: '2026-12-10T10:00:00.000Z' });
    const bad = buildDashboard(profile, { created_at: new Date(), login_count: 1 }, {}, [], [{ resource_id: 9, clicked_at: 'garbage', link_url: 'https://z.lk' }]);
    assert.equal(bad.recent[0].openedAt, '');
    assert.equal(bad.recent[0].label, 'Resource');
    assert.deepEqual(buildDashboard(profile, { created_at: new Date(), login_count: 1 }, {}, []).recent, [], 'no recent list given: an empty one');
});

function dashboardApi(extra) {
    clearLibraryCache();
    const store = {
        initialize: async () => {}, getSession: async token => (token === 'good' ? 'nimal' : null), getSystemSettings: async () => ({ emailVerificationRequired: false }),
        getStudentProfile: async () => ({ username: 'nimal', display_name: 'Nimal', university_index_no: 'ET1', department: 'BST', faculty: 'F', university: 'U', university_id: 1, department_id: 2, degree_course_id: 9, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01', university_email: 'n@example.com', terms_accepted_at: '2026-01-01' }),
        getStudentActivity: async () => ({ created_at: new Date(), previous_login_at: null, login_count: 1 }), getPortalDatabase: async () => ({}), getResourceCategories: async () => [], ...extra
    };
    let handler;
    registerStudentApi({ locals: { portalStore: store }, get: (p, h) => { if (p === '/api/student/dashboard') handler = h; } });
    return async () => {
        const out = { status: 200, body: undefined };
        const res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
        await handler({ headers: { cookie: 'sessionToken=good' }, query: {}, secure: true, app: { locals: { portalStore: store } } }, res);
        return out;
    };
}

test('S-10: the dashboard route reads the recent list for this student and course; if that fails the rest still shows', async () => {
    const calls = [];
    const ok = await dashboardApi({ getStudentRecentResources: async (...args) => { calls.push(args); return ROWS.slice(0, 1); } })();
    assert.deepEqual(calls[0], ['nimal', 2, 9]);
    assert.equal(ok.body.recent.length, 1);
    const failing = await dashboardApi({ getStudentRecentResources: async () => { throw new Error('down'); } })();
    assert.equal(failing.status, 200);
    assert.deepEqual(failing.body.recent, []);
    assert.deepEqual((await dashboardApi({})()).body.recent, [], 'a store without the function adds none');
});

test('S-10: the dashboard panel stays hidden until there is something, shows https links only, and counts a new open', () => {
    assert.match(read('pages/account.jsx'), /<section class="dash-panel dash-recent-panel" id="dashRecentPanel" hidden>/);
    const script = read('pages/js/dashboard.js');
    assert.match(script, /recentPanel\.hidden = rows\.length === 0/);
    assert.match(script, /\/\^https:\\\/\\\//);
    assert.match(script, /rel = 'noopener noreferrer'/);
    assert.match(script, /fetch\('\/api\/resource-click'/);
});

// ---------- schema step v35 (both features)
test('schema v35: the picture column and the per-student click index are in the migration and in all three install files', () => {
    assert.match(read('lib/platform-schema.js'), /const PLATFORM_SCHEMA_VERSION = 'platform-schema-v37';/);
    assert.match(read('lib/platform-schema.js'), /ADD COLUMN IF NOT EXISTS subject_image_url TEXT/);
    assert.match(read('lib/platform-schema.js'), /portal_resource_clicks_user_date ON public\.portal_resource_clicks \(username, clicked_at DESC\)/);
    for (const file of ['database/install/postgres/002-schema.sql', 'supabase/schema.sql']) {
        const sql = read(file);
        assert.match(sql, /ALTER TABLE public\.portal_resources ADD COLUMN IF NOT EXISTS subject_image_url TEXT;/, file);
        assert.match(sql, /CREATE INDEX IF NOT EXISTS portal_resource_clicks_user_date ON public\.portal_resource_clicks \(username, clicked_at DESC\);/, file);
        assert.ok(sql.indexOf('subject_image_url') < sql.indexOf("VALUES ('platform-schema-v37')"), 'before the migration is recorded');
    }
    const mysql = read('database/install/mysql/002-schema.sql');
    assert.match(mysql, /`subject_image_url` TEXT NULL,/);
    assert.match(mysql, /KEY `portal_resource_clicks_user_date` \(`username`, `clicked_at`\),/);
    assert.match(read('database/install/mysql/003-seed-data.sql'), /'platform-schema-v37'/);
    assert.equal(read('supabase/schema.sql'), read('database/install/postgres/002-schema.sql'), 'the two PostgreSQL files stay identical');
});

// ---------- S-08 in the add-link form
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.ADMIN_USERNAME = 'admin';

async function submit(body) {
    const calls = { saved: [], images: [] };
    const store = {
        initialize: async () => {}, getSession: async () => 'admin', getSystemSettings: async () => ({}),
        getActiveDepartments: async () => [{ id: 1, name: 'BST', faculty: 'F', university: 'U' }], getResourceCategories: async () => [{ slug: 'notes', label: 'Notes' }],
        getDegreeCourses: async () => [], listDegreeCourses: async () => [],
        saveResource: async (...args) => { calls.saved.push(args); return true; },
        setSubjectImage: async (...args) => { calls.images.push(args); return 1; },
        recordSecurityEvent: async () => {}
    };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/admin/submit');
    const out = { html: '', status: 200 };
    const res = { send(b) { out.html = b; return this; }, status(c) { out.status = c; return this; }, redirect(c) { out.status = c; return this; }, setHeader() {}, json(b) { out.html = JSON.stringify(b); return this; } };
    const req = { method: 'POST', body: { pageClass: 'notes', semNumber: '3', title: ' Maths ', linkType: 'drive', label: 'Slides', url: 'https://x.lk/a', visibilityMode: 'public', ...body }, query: {}, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store } } };
    await handler(req, res);
    return { ...out, ...calls };
}

test('S-08: the add-link form saves the link and then sets the picture of its subject (an address wins over the sample)', async () => {
    const sample = await submit({ subjectImageSample: '/subject-images/code.svg' });
    assert.equal(sample.saved.length, 1);
    assert.deepEqual(sample.images, [['notes', '3', 'Maths', '/subject-images/code.svg']]);
    const both = await submit({ subjectImageSample: '/subject-images/code.svg', subjectImageUrl: 'https://img.example.lk/m.png' });
    assert.deepEqual(both.images, [['notes', '3', 'Maths', 'https://img.example.lk/m.png']]);
});

test('S-08: with no picture chosen the subject keeps the one it has; a bad picture saves nothing and keeps what was typed', async () => {
    const none = await submit({});
    assert.equal(none.saved.length, 1);
    assert.deepEqual(none.images, [], 'an empty field never clears the subject picture');
    const bad = await submit({ subjectImageUrl: 'http://img.example.lk/m.png', title: 'Keep me' });
    assert.equal(bad.saved.length, 0);
    assert.deepEqual(bad.images, []);
    assert.match(bad.html, /sample pictures or a secure https/);
    assert.match(bad.html, /value="http:\/\/img\.example\.lk\/m\.png"/, 'the typed address stays in the box');
    assert.match(bad.html, /value="Keep me"/);
});

test('S-08: the add-link page lists the sample pictures', async () => {
    const page = await submit({ subjectImageSample: '/subject-images/math.svg', subjectImageUrl: 'nonsense' });
    for (const sample of SAMPLE_PICTURES) assert.match(page.html, new RegExp('<option value="' + sample.value.replace(/[/.]/g, '\\$&') + '"'));
    assert.match(page.html, /<option value="\/subject-images\/math\.svg" selected>Maths<\/option>/, 'the chosen sample stays chosen after an error');
});

test('S-08: bulk CSV/Excel import reads optional picture column, validates it, and sets subject picture', async () => {
    const calls = { bulk: [], images: [] };
    const store = {
        initialize: async () => {},
        getSession: async () => 'admin',
        getSystemSettings: async () => ({}),
        getActiveDepartments: async () => [{ id: 1, name: 'BST', faculty: 'F', university: 'U' }],
        getResourceCategories: async () => [{ slug: 'notes', label: 'Notes' }],
        getAllDepartments: async () => [],
        getDegreeCourses: async () => [], listDegreeCourses: async () => [],
        bulkSaveResources: async (entries) => { calls.bulk.push(...entries); return { imported: entries.length, failed: 0, errors: [] }; },
        setSubjectImage: async (...args) => { calls.images.push(args); return 1; },
        recordSecurityEvent: async () => {}
    };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('team/admin/submit');
    const out = { html: '', status: 200 };
    const res = { send(b) { out.html = b; return this; }, status(c) { out.status = c; return this; }, redirect(c) { out.status = c; return this; }, setHeader() {}, json(b) { out.html = JSON.stringify(b); return this; } };
    const req = {
        method: 'POST', resourceTab: 'import',
        body: { action: 'bulk-import', visibilityMode: 'public' },
        bulkRows: [
            { category: 'notes', semester: '2', title: 'Physics', linkType: 'drive', label: 'Pack', url: 'https://x.lk/p', picture: '/subject-images/science.svg' },
            { category: 'notes', semester: '2', title: 'BadPic', linkType: 'drive', label: 'Pack', url: 'https://x.lk/b', picture: 'http://insecure.lk/a.png' }
        ],
        query: {}, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store } }
    };
    await handler(req, res);
    assert.equal(calls.bulk.length, 1);
    assert.deepEqual(calls.images, [['notes', '2', 'Physics', '/subject-images/science.svg']]);
    assert.match(out.html, /1 imported, 1 failed/);
});
