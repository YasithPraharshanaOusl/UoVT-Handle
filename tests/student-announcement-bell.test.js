// UX-17: the announcements bell in the student pages (no database, no browser: stand-ins; the browser look was checked by hand in Chromium).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAnnouncementStore } from '../lib/announcement-store.js';
import { registerStudentApi } from '../api/student.js';
import { API_ROUTES } from '../api/registry.js';
import { SITE_PHRASES } from '../lib/site-phrases.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function storeWith(rows = []) {
    const queries = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return { rows, rowCount: rows.length }; } };
    return { store: createAnnouncementStore({ getPool: () => pool, ensurePlatformSchema: async () => {} }), queries };
}

test('the student list is newest first by publish time and tells which ones are unread', async () => {
    const { store, queries } = storeWith([{ id: 2 }]);
    await store.getStudentAnnouncements('sam');
    const sql = queries.find(q => /FROM portal_announcements AS announcement/.test(q.sql)).sql;
    assert.match(sql, /GREATEST\(announcement\.created_at, announcement\.starts_at\) AS published_at/);
    assert.match(sql, /student\.announcements_read_at IS NULL\s+OR GREATEST\(announcement\.created_at, announcement\.starts_at\) > student\.announcements_read_at\) AS unread/);
    assert.match(sql, /ORDER BY GREATEST\(announcement\.created_at, announcement\.starts_at\) DESC, announcement\.id DESC/);
});

test('"Mark all read" writes the time on the student only, and says null for an unknown student', async () => {
    const known = storeWith([{ announcements_read_at: new Date() }]);
    assert.ok((await known.store.markAnnouncementsRead('sam')).announcements_read_at);
    assert.match(known.queries[0].sql, /UPDATE portal_users SET announcements_read_at = NOW\(\) WHERE username = \$1/);
    assert.deepEqual(known.queries[0].params, ['sam']);
    const unknown = storeWith([]);
    assert.equal(await unknown.store.markAnnouncementsRead('nobody'), null);
});

test('GET /api/student/portal gives each announcement an ISO time and an unread flag', async () => {
    const when = new Date('2026-11-20T10:00:00Z');
    const store = {
        initialize: async () => {}, getSession: async () => 'nimal', getSystemSettings: async () => ({ emailVerificationRequired: false }),
        getStudentProfile: async () => ({ username: 'nimal', display_name: 'N', university_index_no: 'E1', department: 'B', faculty: 'F', university: 'U', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01', university_email: 'n@e.com', terms_accepted_at: '2026-01-01' }),
        getResourceCategories: async () => [], getStudentPins: async () => [],
        getStudentAnnouncements: async () => [
            { id: 5, severity: 'warning', title: 'A', message: 'm', published_at: when, unread: true },
            { id: 4, severity: 'bogus', title: 'B', message: 'n', created_at: when, unread: false },
            { id: 3, severity: 'info', title: 'C', message: 'o' }]
    };
    let handler;
    registerStudentApi({ locals: { portalStore: store }, get: (p, h) => { if (p === '/api/student/portal') handler = h; } });
    const out = {};
    await handler({ headers: { cookie: 'sessionToken=good' }, query: {}, secure: true }, { setHeader() {}, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } });
    const [a, b, c] = out.body.announcements;
    assert.deepEqual([a.unread, b.unread, c.unread], [true, false, true], 'a missing flag counts as unread');
    assert.equal(a.publishedAt, '2026-11-20T10:00:00.000Z');
    assert.equal(b.publishedAt, '2026-11-20T10:00:00.000Z');
    assert.equal(b.severity, 'info');
    assert.equal(c.publishedAt, '');
});

test('POST /api/announcements/read is in the contract, for students, and the route is registered', () => {
    const entry = API_ROUTES.filter(r => r.method === 'POST' && r.path === '/api/announcements/read');
    assert.equal(entry.length, 1);
    assert.equal(entry[0].access, 'student');
    const source = read('api/public.js');
    assert.match(source, /app\.post\('\/api\/announcements\/read'/);
    assert.ok(source.indexOf("'/api/announcements/read'") < source.indexOf("'/api/announcements/:id/dismiss'"), 'the fixed address comes before the :id one');
});

test('the schema has the new column in both places and the step was raised', () => {
    assert.match(read('lib/platform-schema.js'), /ADD COLUMN IF NOT EXISTS announcements_read_at TIMESTAMPTZ/);
    assert.match(read('supabase/schema.sql'), /ADD COLUMN IF NOT EXISTS announcements_read_at TIMESTAMPTZ/);
    assert.match(read('lib/platform-schema.js'), /PLATFORM_SCHEMA_VERSION = 'platform-schema-v40'/);
    assert.match(read('supabase/schema.sql'), /VALUES \('platform-schema-v40'\)/);
});

test('all three student pages carry the bell slot, and the script writes only text and builds an accessible button', () => {
    const page = read('pages/account.jsx');
    assert.equal((page.match(/id="accountBell"/g) || []).length, 3);
    const js = read('pages/js/portal-menu.js');
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(js));
    assert.match(js, /aria-haspopup', 'dialog'/);
    assert.match(js, /aria-expanded/);
    assert.match(js, /Announcements, ' \+ unread \+ ' unread/);
    assert.match(js, /Mark all read/);
    assert.match(js, /\/api\/announcements\/read/);
    assert.match(js, /key === 'Escape'/);
    assert.match(js, /forgetFromBell\(note\.id\)/, 'a dismissed announcement leaves the bell too');
});

test('the bell styles use theme tokens only (no raw colour) and the panel fits a phone', () => {
    const block = read('pages/css/account-bell.css');
    for (const file of ['account.jsx']) assert.equal((read('pages/' + file).match(/account-bell\.css/g) || []).length, 3, 'linked from all three student pages');
    assert.ok(block.length > 500);
    const withoutFallbacks = block.replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'var(--x)');
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(withoutFallbacks), 'no raw hex colour');
    assert.match(block, /\.bell-count \{[^}]*background: var\(--t-accent[^}]*color: var\(--t-on-accent/);
    assert.match(block, /@media \(max-width: 640px\) \{[^}]*\.bell-panel \{ position: fixed; top: auto; left: 16px; right: 16px/);
    assert.match(block, /@media print \{ \.account-bell \{ display: none; \} \}/);
});

test('the texts the script adds are in the translator list', () => {
    for (const phrase of ['Mark all read', 'New', 'Update', 'Warning', 'Important', 'Announcements', 'You are all caught up. New announcements will appear here.', 'Announcements could not be marked as read.']) {
        assert.ok(SITE_PHRASES.includes(phrase), phrase);
    }
});
