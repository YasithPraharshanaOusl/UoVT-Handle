// GET /api/student/dashboard and the dashboard script (no database, no browser: stand-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { registerStudentApi } from '../api/student.js';
import { clearLibraryCache } from '../lib/library-data.js';
import { API_ROUTES } from '../api/registry.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const PROFILE = {
    username: 'nimal', display_name: 'Nimal', university_index_no: 'ET2024001', department: 'BST', faculty: 'Engineering Technology',
    university: 'ULLMS', university_id: 1, department_id: 2, current_semester: 2, gender: 'male', date_of_birth: '2003-01-01',
    university_email: 'n@example.com', terms_accepted_at: '2026-01-01', telephone: null
};
const DATABASE = { lectureVideo: { 2: [{ title: 'Maths', links: [{ label: 'a' }, { label: 'b' }] }], 3: [{ title: 'X', links: [] }, { title: 'Y', links: [] }] }, notes: {} };

function build({ profile = PROFILE, fail = false } = {}) {
    clearLibraryCache();
    const calls = [];
    const store = {
        initialize: async () => {},
        getSession: async token => (token === 'good' ? 'nimal' : null),
        getSystemSettings: async () => ({ emailVerificationRequired: false }),
        getStudentProfile: async () => profile,
        getStudentActivity: async () => { calls.push('activity'); return { created_at: new Date(Date.now() - 10 * 86400000), previous_login_at: null, login_count: 3 }; },
        getPortalDatabase: async () => { calls.push('database'); if (fail) throw new Error('down'); return DATABASE; },
        getResourceCategories: async () => { calls.push('categories'); return [{ slug: 'lectureVideo', label: 'Lecture videos', icon: '▶' }, { slug: 'notes', label: 'Notes' }]; }
    };
    let handler;
    const app = { locals: { portalStore: store }, get: (p, h) => { if (p === '/api/student/dashboard') handler = h; } };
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

test('dashboard route: the numbers of this student, private, text and numbers only', async () => {
    const { ask } = build();
    const answer = await ask('sessionToken=good');
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['Cache-Control'], 'no-store');
    const data = answer.body;
    assert.equal(data.name, 'Nimal');
    assert.equal(data.semester, '2');
    assert.equal(data.department, 'BST');
    assert.equal(data.stats.memberDays, 10);
    assert.equal(data.stats.loginCount, 3);
    assert.equal(data.stats.subjectsThisSemester, 1);
    assert.equal(data.stats.linksThisSemester, 2);
    assert.equal(data.stats.lastLogin, '');
    assert.ok(data.stats.profilePercent > 0 && data.stats.profilePercent <= 100);
    assert.deepEqual(data.categories[0], { slug: 'lectureVideo', label: 'Lecture videos', icon: '▶', subjects: 1, links: 2 });
    assert.equal(data.categories[1].icon, '•', 'no icon: a dot');
    assert.deepEqual(data.bySemester[1], { semester: 2, subjects: 1 });
    assert.deepEqual(data.bySemester[2], { semester: 3, subjects: 2 });
    assert.equal(data.bySemester.length, 8);
    assert.ok(!JSON.stringify(data).includes('ET2024001') && !JSON.stringify(data).includes('n@example.com'), 'no index number or e-mail');
});

test('dashboard route: 401 reads nothing, 403 for an incomplete profile, 503 not cached; the registry lists it once', async () => {
    const none = build();
    for (const cookie of ['', 'sessionToken=wrong']) assert.equal((await none.ask(cookie)).status, 401);
    assert.deepEqual(none.calls, []);
    const incomplete = await build({ profile: { username: 'nimal' } }).ask('sessionToken=good');
    assert.equal(incomplete.status, 403);
    assert.equal(incomplete.body.redirect, '/account/complete-profile');
    const down = await build({ fail: true }).ask('sessionToken=good');
    assert.equal(down.status, 503);
    assert.equal(down.headers['Cache-Control'], 'no-store');
    assert.equal(API_ROUTES.filter(r => r.method === 'GET' && r.path === '/api/student/dashboard').length, 1);
});

// ---------- the browser script, run in a small fake page ----------
function el(tag = 'div') {
    return { tag, children: [], className: '', textContent: '', dataset: {}, attrs: {}, style: {},
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; }, setAttribute(k, v) { this.attrs[k] = v; } };
}
const texts = node => [node.textContent, ...(node.children || []).flatMap(texts)].filter(x => typeof x === 'string' && x);
const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const ANSWER = {
    name: '<b>Nimal</b>', semester: '2', department: 'BST', faculty: 'Eng', university: 'ULLMS',
    stats: { memberDays: 1, memberSince: '1 Nov 2026', loginCount: 1, lastLogin: '', subjectsThisSemester: 1, linksThisSemester: 2, profilePercent: 100 },
    categories: [{ slug: 'lecture Video', label: 'Lectures', icon: '▶', subjects: 1, links: 2 }],
    bySemester: [{ semester: 1, subjects: 0 }, { semester: 2, subjects: 4 }]
};
function runDashboard({ fetchImpl, stored = null }) {
    const ids = ['dashName', 'dashSubtitle', 'dashProfile', 'dashStats', 'dashLibraryTitle', 'dashCategories', 'dashBars'];
    const nodes = Object.fromEntries(ids.map(id => [id, el()]));
    const root = el('main'); root.dataset.cacheKey = 'ullms-dashboard-v1-x-nimal';
    const memory = new Map(stored ? [['ullms-dashboard-v1-x-nimal', stored]] : []);
    const where = { assigned: null };
    const sandbox = {
        console: { error() {} }, Object, Array, Math, JSON, String, Number, Promise, encodeURIComponent, Error, fetch: fetchImpl,
        sessionStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
        document: { getElementById: id => (id === 'dashboard' ? root : nodes[id] || null), createElement: el },
        window: { location: { assign: u => { where.assigned = u; } } }
    };
    vm.runInNewContext(read('pages/js/dashboard.js'), sandbox);
    return { nodes, memory, where };
}
const good = async () => ({ ok: true, status: 200, json: async () => ANSWER });

test('dashboard script: draws the numbers as text, keeps a copy, bars and links are made safely', async () => {
    const { nodes, memory } = runDashboard({ fetchImpl: good });
    await tick();
    assert.equal(nodes.dashName.textContent, 'Hi, <b>Nimal</b>!');
    assert.equal(nodes.dashSubtitle.textContent, 'Semester 2 · BST · ULLMS');
    assert.ok(texts(nodes.dashStats).includes('Total sign-ins') && texts(nodes.dashStats).includes('100%'));
    assert.ok(texts(nodes.dashStats).includes('1 day'));
    const link = nodes.dashCategories.children[0];
    assert.equal(link.href, '/account/learn?class=lecture%20Video&semNumber=2');
    assert.ok(texts(link).includes('1 subject · 2 links'));
    const rows = nodes.dashBars.children;
    assert.equal(rows[1].className, 'is-current');
    assert.equal(rows[1].children[1].children[0].style.width, '100%');
    assert.equal(rows[0].children[1].children[0].style.width, '0%');
    assert.equal(JSON.parse(memory.get('ullms-dashboard-v1-x-nimal')).name, '<b>Nimal</b>');
});

test('dashboard script: a kept copy at once; 401 and 403 move the student on; offline keeps the copy', async () => {
    const early = runDashboard({ stored: JSON.stringify(ANSWER), fetchImpl: async () => new Promise(() => {}) });
    assert.equal(early.nodes.dashName.textContent, 'Hi, <b>Nimal</b>!');
    const run = async status => { const r = runDashboard({ fetchImpl: async () => ({ ok: false, status }) }); await tick(); return r; };
    assert.equal((await run(401)).where.assigned, '/account/login');
    assert.equal((await run(403)).where.assigned, '/account/complete-profile');
    const offline = runDashboard({ stored: JSON.stringify(ANSWER), fetchImpl: async () => { throw new Error('offline'); } });
    await tick();
    assert.equal(offline.nodes.dashName.textContent, 'Hi, <b>Nimal</b>!');
});
