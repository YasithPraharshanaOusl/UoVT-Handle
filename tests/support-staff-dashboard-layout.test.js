import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadPage() {
    const file = 'pages/team/support/staff.jsx';
    const source = fs.readFileSync(path.join(root, file), 'utf8')
        .replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) =>
            `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `support-staff-layout-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return (await import(pathToFileURL(tmp).href)).default; }
    finally { fs.rmSync(tmp, { force: true }); }
}

function response() {
    return {
        statusCode: 200,
        body: '',
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, url) { this.statusCode = code; this.url = url; return this; }
    };
}

test('support staff dashboard renders the redesigned overview and keeps member actions available', async () => {
    const handler = await loadPage();
    const support = {
        async getSettings() { return { staffLimit: 10 }; },
        async countStaff() { return { active: 4, pending: 1 }; },
        async listStaff() {
            return [
                {
                    id: 41, username: 'nimal.perera', display_name: 'Nimal Perera',
                    email: 'nimal@example.com', role: 'support', active: true,
                    approval: 'approved', last_login_at: new Date().toISOString()
                },
                {
                    id: 42, username: 'kasun.silva', display_name: 'Kasun Silva',
                    email: 'kasun@example.com', role: 'support', active: false,
                    approval: 'pending', created_at: '2026-12-19T10:00:00.000Z'
                }
            ];
        }
    };
    const req = {
        method: 'GET',
        query: {},
        team: {
            staff: { id: 1, username: 'admin', name: 'Admin', role: 'admin' },
            support,
            store: { async recordSecurityEvent() { return true; } },
            rest: [],
            allow() { return true; }
        }
    };
    const res = response();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body, /<h1>Support Staff<\/h1>/);
    assert.match(res.body, /Manage team members, account access and capacity\./);
    assert.match(res.body, /class="team-staff-page-header"/);
    assert.match(res.body, /aria-label="Support staff page sections"/);
    assert.match(res.body, /data-section-nav/);
    assert.ok(res.body.includes('support-staff-section-nav.js'));
    const navScript = fs.readFileSync(path.join(root, 'pages/js/support-staff-section-nav.js'), 'utf8');
    assert.match(navScript, /aria-current/);
    assert.ok(navScript.includes("addEventListener('scroll'"));
    assert.ok(navScript.includes("addEventListener('hashchange'"));
    assert.ok(navScript.includes("window.history.pushState"));
    assert.ok(navScript.includes("addEventListener('popstate'"));
    assert.ok(navScript.includes("event.preventDefault()"));
    assert.ok(navScript.includes("data-staff-view"));
    assert.ok(navScript.includes("window.location.hash"));
    assert.match(res.body, /href="#staffSummary"/);
    assert.match(res.body, /href="#addStaffCard"/);
    assert.match(res.body, /href="#staffApproval"/);
    assert.match(res.body, /href="#staffManage"/);
    assert.match(res.body, /href="#staffSettings"/);
    assert.match(res.body, /class="team-staff-sidebar-capacity"/);
    assert.match(res.body, /data-section-views/);
    assert.match(res.body, /id="staffSummary" data-staff-view/);
    assert.match(res.body, /id="addStaffCard" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffApproval" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffManage" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffSettings" data-staff-view[^>]*hidden/);
    assert.doesNotMatch(res.body, /team-staff-action-sections/);
    const staffCss = fs.readFileSync(path.join(root, 'pages/css/support-staff.css'), 'utf8');
    const staffHeaderCss = fs.readFileSync(path.join(root, 'pages/css/support-staff-header.css'), 'utf8');
    const staffSecurityCss = fs.readFileSync(path.join(root, 'pages/css/support-staff-security.css'), 'utf8');
    const staffNavigationCss = fs.readFileSync(path.join(root, 'pages/css/support-staff-navigation.css'), 'utf8');
    assert.match(staffHeaderCss, /\.team-staff-page \.team-staff-page-header \{/);
    assert.match(staffHeaderCss, /grid-template-columns: 54px minmax\(0, 1fr\) auto/);
    assert.match(staffHeaderCss, /min-height: 82px/);
    assert.ok((staffHeaderCss.match(/\.team-staff-page \.team-staff-page-header \{/g) || []).length >= 2, "desktop and mobile rules must both beat the legacy header selector");
    assert.match(staffHeaderCss, /@media \(max-width: 760px\)/);
    assert.match(res.body, /\/css\/support-staff\.css/);
    assert.match(res.body, /\/css\/support-staff-security\.css/);
    assert.match(res.body, /\/css\/support-staff-header\.css/);
    assert.match(res.body, /\/css\/support-staff-navigation\.css/);
    assert.match(res.body, /Active Staff/);
    assert.match(res.body, /Pending Requests/);
    assert.match(res.body, /4 \/ 10/);
    assert.match(res.body, /Account Usage/);
    assert.match(res.body, /Available Slots/);
    assert.match(res.body, /Account health/);
    assert.match(res.body, /Disabled accounts/);
    assert.match(res.body, /Blocked accounts/);
    assert.match(res.body, /Removed accounts/);
    assert.match(res.body, /Never signed in/);
    assert.match(res.body, /Team activity/);
    assert.match(res.body, /Support performance/);
    assert.match(res.body, /Open conversations/);
    assert.match(res.body, /Staff performance · Last 30 days/);
    assert.match(res.body, /Account Limit/);
    assert.match(res.body, /Current: <strong>4 accounts\.<\/strong>/);
    assert.match(res.body, /data-section-views/);
    assert.match(res.body, /Pending Approval Requests/);
    assert.match(res.body, /Kasun Silva/);
    assert.match(res.body, /\/team\/support\/staff\/42\/approve/);
    assert.match(res.body, /\/team\/support\/staff\/42\/reject/);
    assert.match(res.body, /Add a Staff Member/);
    assert.match(res.body, /name="username"/);
    assert.match(res.body, /name="displayName"/);
    assert.match(res.body, /name="email"/);
    assert.match(res.body, /data-password-toggle="newSupportStaffPassword"/);
    assert.match(res.body, /Create Support Account/);
    assert.match(res.body, /Team Members/);
    assert.match(res.body, /Search name, username or role\.\.\./);
    assert.match(res.body, /Filter staff by account status/);
    assert.match(res.body, /Disable account/);
    assert.match(res.body, /Block account/);
    assert.match(res.body, /Remove account/);
    assert.match(res.body, /class="team-staff-security-trigger"/);
    assert.match(res.body, /SECURITY &amp; ACCESS/);
    assert.match(res.body, /Account security/);
    assert.match(res.body, /2 actions/);
    assert.match(res.body, /ACCESS RECOVERY/);
    assert.match(res.body, /Reset password/);
    assert.match(res.body, /name="password"/);
    assert.match(res.body, /data-password-toggle="staffPassword-41"/);
    assert.match(res.body, /HIGH-IMPACT ACTION/);
    assert.match(res.body, /Permanently delete/);
    assert.match(res.body, /name="confirmErase"[^>]*pattern="ERASE"/);
    assert.match(res.body, /class="admin-button danger team-staff-security-submit is-danger"/);

    assert.match(staffNavigationCss, /team-staff-workspace-layout/);
    assert.match(staffNavigationCss, /grid-template-areas: "content aside"/);
    assert.match(staffNavigationCss, /team-staff-sidebar/);
    assert.match(staffNavigationCss, /team-staff-section-nav/);
    assert.match(staffNavigationCss, /@media \(max-width: 1180px\)/);
    assert.match(staffSecurityCss, /team-staff-security-trigger/);
    assert.match(staffSecurityCss, /team-staff-security-grid/);
    assert.match(staffSecurityCss, /@media \(max-width: 720px\)/);
});

test('staff directory status links preserve the active search and sort filters', async () => {
    const handler = await loadPage();
    const support = {
        async getSettings() { return { staffLimit: 10 }; },
        async countStaff() { return { active: 1, pending: 0 }; },
        async listStaff() {
            return [{
                id: 51, username: 'saman', display_name: 'Saman Perera',
                role: 'support', active: true, approval: 'approved',
                last_login_at: new Date().toISOString()
            }];
        }
    };
    const req = {
        method: 'GET',
        query: { q: 'saman', sort: 'name' },
        team: {
            staff: { id: 1, username: 'admin', name: 'Admin', role: 'admin' },
            support,
            store: { async recordSecurityEvent() { return true; } },
            rest: [],
            allow() { return true; }
        }
    };
    const res = response();
    await handler(req, res);

    assert.match(res.body, /href="\/team\/support\/staff\?q=saman&amp;sort=name#staffManage"/);
    assert.match(res.body, /href="\/team\/support\/staff\?status=blocked&amp;q=saman&amp;sort=name#staffManage"/);
});

test('support staff navigation renders one active view and direct hashes open the requested view', async () => {
    const handler = await loadPage();
    const support = {
        async getSettings() { return { staffLimit: 10 }; },
        async countStaff() { return { active: 2, pending: 1 }; },
        async listStaff() { return []; }
    };
    const req = {
        method: 'GET',
        query: {},
        team: {
            staff: { id: 1, username: 'admin', name: 'Admin', role: 'admin' },
            support,
            store: { async recordSecurityEvent() { return true; } },
            rest: [],
            allow() { return true; }
        }
    };
    const res = response();
    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body, /id="staffSummary" data-staff-view/);
    assert.match(res.body, /id="addStaffCard" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffApproval" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffManage" data-staff-view[^>]*hidden/);
    assert.match(res.body, /id="staffSettings" data-staff-view[^>]*hidden/);
    assert.equal((res.body.match(/<section class="team-staff-view/g) || []).length, 5);
    assert.match(res.body, /href="#addStaffCard"/);
    assert.ok(res.body.includes('support-staff-section-nav.js'));

    const navigationScript = fs.readFileSync(path.join(root, 'pages/js/support-staff-section-nav.js'), 'utf8');
    assert.match(navigationScript, /history\.pushState/);
    assert.match(navigationScript, /addEventListener\('popstate'/);
    assert.match(navigationScript, /addEventListener\('hashchange'/);
    assert.match(navigationScript, /event\.preventDefault\(\)/);
    assert.match(navigationScript, /window\.location\.hash/);
});
