// GET /api/student/portal: the student menu data (no database, no express: stand-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerStudentApi } from '../api/student.js';
import { API_ROUTES } from '../api/registry.js';

const PROFILE = {
    username: 'nimal', display_name: 'Nimal', university_index_no: 'ET2024001', department: 'BST', faculty: 'Engineering Technology',
    university: 'ULLMS', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01',
    university_email: 'n@example.com', terms_accepted_at: '2026-01-01', telephone: null
};
function build({ profile = PROFILE, fail = false, verified = true, mail = false } = {}) {
    const calls = [];
    const store = {
        initialize: async () => {},
        getSession: async token => (token === 'good' ? 'nimal' : null),
        getSystemSettings: async () => ({ emailVerificationRequired: true }),
        findUser: async () => ({ username: 'nimal', emailVerified: verified }),
        getStudentProfile: async () => profile,
        getResourceCategories: async () => { calls.push('categories'); if (fail) throw new Error('down'); return [{ slug: 'lectureVideo', label: 'Lecture videos', icon: '▶', extra: 'x' }, { slug: 'notes' }]; },
        getStudentPins: async (username, department) => { calls.push(['pins', username, department]); return Array.from({ length: 7 }, (_, i) => ({ resource_id: String(i + 1), link_label: i ? null : '<b>Slides</b>', subject_title: 'Maths', link_url: 'https://x.lk', category_label: 'Notes', category_icon: null })); },
        getStudentAnnouncements: async username => { calls.push(['announcements', username]); return [{ id: '4', severity: 'weird', title: 'Hi', message: null, secret: 'no' }]; }
    };
    let handler;
    const app = { locals: { portalStore: store, mailService: mail ? { isConfigured: () => true } : undefined }, get: (p, h) => { if (p === '/api/student/portal') handler = h; } };
    registerStudentApi(app);
    return {
        calls,
        ask: async cookie => {
            const out = { headers: {}, status: 200, body: undefined };
            const res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
            await handler({ headers: { cookie: cookie || '' }, query: {}, secure: true, app }, res);
            return out;
        }
    };
}

test('signed in: categories, at most 5 clean pins and clean announcements, private', async () => {
    const { ask, calls } = build();
    const answer = await ask('sessionToken=good');
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['Cache-Control'], 'no-store');
    assert.deepEqual(Object.keys(answer.body), ['chooseDegreeCourse', 'categories', 'pins', 'announcements', 'linkNotices']);
    assert.deepEqual(answer.body.categories, [{ slug: 'lectureVideo', label: 'Lecture videos', icon: '▶' }, { slug: 'notes', label: 'notes', icon: '•' }]);
    assert.equal(answer.body.pins.length, 5);
    assert.deepEqual(answer.body.pins[0], { resourceId: 1, label: '<b>Slides</b>', subject: 'Maths', url: 'https://x.lk', category: 'Notes', icon: '★' });
    assert.equal(answer.body.pins[1].label, 'Maths', 'no link label: the subject title');
    assert.deepEqual(answer.body.announcements, [{ id: 4, severity: 'info', title: 'Hi', message: '', publishedAt: '', unread: true }]);
    assert.deepEqual(answer.body.linkNotices, [], 'a store without report notices adds none');
    assert.ok(!JSON.stringify(answer.body).includes('secret'));
    assert.deepEqual(calls.find(c => c[0] === 'pins'), ['pins', 'nimal', 2]);
    assert.deepEqual(calls.find(c => c[0] === 'announcements'), ['announcements', 'nimal']);
});

test('no cookie, wrong token or an unverified e-mail: 401 and nothing is read; incomplete profile: 403; database down: 503 not cached', async () => {
    const none = build();
    for (const cookie of ['', 'sessionToken=wrong']) assert.equal((await none.ask(cookie)).status, 401);
    const unverified = build({ verified: false, mail: true });
    assert.equal((await unverified.ask('sessionToken=good')).status, 401);
    assert.deepEqual([...none.calls, ...unverified.calls], []);
    const incomplete = await build({ profile: { username: 'nimal' } }).ask('sessionToken=good');
    assert.equal(incomplete.status, 403);
    assert.equal(incomplete.body.redirect, '/account/complete-profile');
    const down = await build({ fail: true }).ask('sessionToken=good');
    assert.equal(down.status, 503);
    assert.equal(down.headers['Cache-Control'], 'no-store');
});

test('the registry lists the route once', () => {
    assert.equal(API_ROUTES.filter(r => r.method === 'GET' && r.path === '/api/student/portal').length, 1);
});
