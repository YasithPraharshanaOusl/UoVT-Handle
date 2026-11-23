// Tests for: the student learning page and the settings page are frames (no menu reads); the settings page reads only the devices.
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const DELAY = 60;

async function run(action, { method = 'GET', body = {}, query = {}, store: extra = {} } = {}) {
    const log = [];
    const slow = (name, value) => async () => { log.push(`start ${name}`); await wait(DELAY); log.push(`end ${name}`); return value; };
    const store = {
        getSession: async () => 'nimal',
        getSystemSettings: async () => ({ emailVerificationRequired: false, requireAdminApproval: false }),
        findUser: async () => ({ username: 'nimal', emailVerified: true }),
        getStudentProfile: async () => ({
            username: 'nimal', display_name: 'Nimal', university_index_no: 'ET2024001', department: 'BST', faculty: 'Engineering Technology',
            university: 'ULLMS', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01',
            university_email: 'n@example.com', terms_accepted_at: '2026-01-01', telephone: null
        }),
        getResourceCategories: slow('categories', [{ slug: 'lectureVideo', label: 'Lecture videos', icon: '▶' }]),
        getStudentPins: slow('pins', []),
        getStudentAnnouncements: slow('announcements', []),
        getStudentSessions: slow('sessions', []),
        getPortalDatabase: slow('database', { lectureVideo: {}, pastPaper: {}, lecturePresenNote: {}, shortNote: {} }),
        getSignupOrganizationOptions: async () => ({}),
        ...extra
    };
    const security = { rateLimit: async () => true, identify: () => ({ deviceHash: 'dev' }) };
    const handler = await createPageRenderer({ rootDir: root, watchFiles: false }).load('account');
    const out = { html: '', status: 200, redirect: null };
    const res = { send(b) { out.html = b; return this; }, status(c) { out.status = c; return this; }, redirect(c, l) { out.status = c; out.redirect = l; return this; }, setHeader() {} };
    const req = { method, body, query, params: { action }, headers: { cookie: 'sessionToken=abc' }, secure: true, app: { locals: { portalStore: store, security } } };
    const started = Date.now();
    await handler(req, res);
    return { ...out, log, took: Date.now() - started };
}

test('learning page: a frame only, no menu read and no library read (the menu and the library come from the API)', async () => {
    const page = await run('learn', { query: { class: 'lectureVideo', semNumber: '2' } });
    assert.equal(page.status, 200);
    assert.deepEqual(page.log, [], 'no categories, pins, announcements or library read');
    assert.ok(page.took < DELAY, `took ${page.took} ms; the page waits for nothing`);
    assert.match(page.html, /id="menuCategories"/);
    assert.match(page.html, /\/js\/portal-menu\.js/);
});

test('learning page: a profile that is not complete still redirects before any of those reads start', async () => {
    const page = await run('learn', { store: { getStudentProfile: async () => ({ username: 'nimal' }) } });
    assert.equal(page.redirect, '/account/complete-profile');
    assert.deepEqual(page.log, []);
});

test('settings page: only the signed-in devices are read (no menu read); a POST does not load the devices', async () => {
    const page = await run('settings');
    assert.equal(page.status, 200);
    assert.deepEqual(page.log, ['start sessions', 'end sessions']);
    assert.match(page.html, /id="menuCategories"/);
    const post = await run('settings', { method: 'POST', body: { section: 'nothing' } });
    assert.ok(!post.log.includes('start sessions'), 'devices are only needed to show the page');
    assert.ok(!post.log.includes('start categories') && !page.log.includes('start categories'));
});

test('settings page: signed-out visitors are still sent to sign in', async () => {
    const page = await run('settings', { store: { getSession: async () => null } });
    assert.equal(page.redirect, '/account/login');
});
