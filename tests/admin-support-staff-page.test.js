// Support team summary and export tests; the CSV uses the shared object-row contract.
import test from 'node:test';
import assert from 'node:assert/strict';

let build;
try { ({ build } = await import('esbuild')); } catch { build = null; }

async function loadPage() {
    const out = await build({
        entryPoints: [new URL('../pages/team/admin/support-staff.jsx', import.meta.url).pathname],
        bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error'
    });
    return (await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)).default;
}

const staff = (id, overrides = {}) => ({
    id, username: `agent${id}`, display_name: `Agent ${id}`, email: `agent${id}@example.com`,
    role: 'support', approval: 'approved', active: true, blocked_permanent: false, blocked_until: null, removed_at: null, state_reason: null,
    ...overrides
});

async function call(page, query, rows) {
    const support = {
        listStaff: async () => rows, getSettings: async () => ({ staffLimit: 3 }),
        countStaff: async () => ({ active: 2, pending: 1 })
    };
    const store = {
        initialize: async () => {}, recordSecurityEvent: async () => {},
        getSession: async token => token === 'good' ? 'boss' : null,
        staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false }
    };
    const req = {
        method: 'GET', body: {}, query, headers: { cookie: 'adminSessionToken=good' }, id: 'req-1',
        app: { locals: { portalStore: store, supportStore: support } }
    };
    const res = {
        out: '', headers: {}, setHeader(key, value) { this.headers[key] = value; },
        send(value) { this.out = value; return this; }, status() { return this; }, redirect() { return this; }
    };
    await page(req, res);
    return res;
}

const opts = { skip: !build && 'esbuild is not installed' };

test('support team page has consistent header, summary cards, members and removed fold', opts, async () => {
    const page = await loadPage();
    const rows = [
        staff(1),
        staff(2, { blocked_until: new Date(Date.now() + 86400000).toISOString(), active: false }),
        staff(3, { approval: 'pending', active: false }),
        staff(4, { removed_at: '2026-12-01T00:00:00Z', active: false })
    ];
    const result = await call(page, {}, rows);
    assert.match(result.out, /<h1>Support team<\/h1>/);
    assert.match(result.out, /am-eyebrow">People/);
    assert.match(result.out, /<strong>2 \/ 3<\/strong><span>Active support accounts/);
    assert.match(result.out, /1 place free/);
    assert.match(result.out, /<strong>1<\/strong><span>Waiting for approval/);
    assert.match(result.out, /<strong>1<\/strong><span>Blocked/);
    assert.match(result.out, /<strong>0<\/strong><span>Disabled/);
    assert.match(result.out, /<strong>1<\/strong><span>Removed/);
    assert.match(result.out, /class="admin-container admin-support-staff-page"/);
    assert.match(result.out, /class="am-tabs admin-support-tabs"/);
    assert.match(result.out, /data-section-nav/);
    assert.ok(result.out.includes('support-staff-section-nav.js'));
    assert.match(result.out, /href="#support-summary"/);
    assert.match(result.out, /href="#support-add-member"/);
    assert.match(result.out, /href="#support-approvals"/);
    assert.match(result.out, /href="#support-manage"/);
    assert.match(result.out, /href="#support-settings"/);
    assert.match(result.out, /id="supportStaffPageTop"/);
    assert.doesNotMatch(result.out, /admin-support-bottom-actions|Back to top/);
    assert.match(result.out, /Download CSV/);
    assert.match(result.out, /Erase all removed/);
    assert.match(result.out, /name="action" value="create"/);
    assert.match(result.out, /name="action" value="limit"/);
    assert.match(result.out, /Support accounts \(2\)/);
    assert.match(result.out, /Removed support accounts \(1\)/);
    assert.match(result.out, /Waiting for approval \(1\)/);
});

test('support team CSV writes every row field instead of empty cells', opts, async () => {
    const page = await loadPage();
    const result = await call(page, { export: 'csv' }, [
        staff(1),
        staff(2, { blocked_permanent: true, active: false })
    ]);
    assert.match(result.headers['Content-Disposition'], /support-team\.csv/);
    const lines = result.out.replace('\uFEFF', '').split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[0], '"id","username","display_name","email","role","approval","active","blocked_permanent","blocked_until","removed_at"');
    assert.equal(lines[1], '"1","agent1","Agent 1","agent1@example.com","support","approved","true","false","",""');
    assert.equal(lines[2], '"2","agent2","Agent 2","agent2@example.com","support","approved","false","true","",""');
});

test('support team page keeps all five tab sections available, including an empty approval state', opts, async () => {
    const page = await loadPage();
    const result = await call(page, {}, []);
    assert.match(result.out, /Summary/);
    assert.match(result.out, /Add member/);
    assert.match(result.out, /Approval/);
    assert.match(result.out, /Manage/);
    assert.match(result.out, /Settings/);
    assert.match(result.out, /id="support-approvals"/);
    assert.match(result.out, /No pending approval requests/);
    assert.match(result.out, /id="support-add-member"/);
    assert.match(result.out, /id="support-manage"/);
    assert.match(result.out, /id="support-settings"/);
    assert.doesNotMatch(result.out, /Back to top/);
});
