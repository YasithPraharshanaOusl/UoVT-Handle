// N-05 / N-06: a student's broken-link report is a ticket (open -> reviewing -> fixed | ignored); the admin sees where the link is set and
// decides; each decision tells the reporters once in the bell. Rules and pages are pure, the store is checked with a fake pool.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECISIONS, TICKET_TABS, isDecision, tabOf, resourceName, studentReportNotice, placementsOf, reportersText } from '../lib/link-report-rules.js';
import { createLinkReportStore } from '../lib/link-report-store.js';
import { renderLinkReportTickets } from '../lib/admin-link-reports-page.js';
import { AREAS, sectionTabs } from '../lib/admin-sections.js';
import { API_ROUTES } from '../api/registry.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function fakeStore(...answers) {
    const queries = []; const events = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return answers.shift() || { rowCount: 0, rows: [] }; } };
    const store = createLinkReportStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, recordSecurityEvent: async event => { events.push(event); } });
    return { store, queries, events };
}

test('three decisions, each with what the student reads; the wrong word is refused', () => {
    assert.deepEqual(Object.keys(DECISIONS), ['fixed', 'reviewing', 'ignored']);
    assert.deepEqual(Object.values(DECISIONS).map(rule => rule.label), ['Fixed', 'Reviewing', 'Ignore']);
    for (const word of ['fixed', 'reviewing', 'ignored']) assert.equal(isDecision(word), true);
    for (const word of ['open', 'Fixed', '', 'toString', '__proto__', null, undefined, 5]) assert.equal(isDecision(word), false, String(word));
    const resource = { subject_title: 'Database Systems', link_label: 'Week 3 slides' };
    assert.deepEqual(studentReportNotice('fixed', resource), { severity: 'success', title: 'The link you reported is fixed', message: '"Database Systems (Week 3 slides)". It works again. Thank you for telling us.' });
    assert.equal(studentReportNotice('reviewing', resource).severity, 'info');
    assert.match(studentReportNotice('ignored', resource).message, /did not find a fault/);
    assert.equal(studentReportNotice('open', resource), null);
    assert.equal(resourceName({}), 'A resource');
    assert.equal(resourceName({ subject_title: 'Maths' }), 'Maths');
});

test('tabs: New is the default, Closed holds fixed and ignored, an unknown tab falls back', () => {
    assert.deepEqual(TICKET_TABS.new.states, ['open']);
    assert.deepEqual(TICKET_TABS.reviewing.states, ['reviewing']);
    assert.deepEqual(TICKET_TABS.closed.states, ['fixed', 'ignored']);
    assert.equal(tabOf('closed'), 'closed');
    for (const value of ['', 'x', undefined, 'constructor']) assert.equal(tabOf(value), 'new');
});

test('where it is set: everyone, and the labels the store builds, read into level + name', () => {
    assert.deepEqual(placementsOf({ visible_to_all_departments: true, placements: [] }), [{ level: 'Everyone', text: 'All registered students' }]);
    assert.deepEqual(placementsOf({ placements: ['Department · UoVT → Technology → ICT', 'Degree course · ICT → BICT (Hons)', 'Faculty · Technology', 'University · UoVT'] }).map(item => item.level),
        ['Department', 'Degree course', 'Faculty', 'University']);
    assert.deepEqual(placementsOf({ placements: [] }), []);
    assert.deepEqual(placementsOf({}), []);
    assert.equal(reportersText([{ username: 'a', name: '' }, { username: 'b', name: 'Bee' }]), 'a, Bee');
    assert.equal(reportersText([1, 2, 3, 4, 5].map(n => ({ username: 'u' + n }))), 'u1, u2, u3 and 2 more');
});

test('the store lists tickets by state, newest first, with the places and the reporters', async () => {
    const made = fakeStore({ rows: [{ resource_id: 5 }] });
    assert.deepEqual(await made.store.listLinkReportTickets({ tab: 'closed' }), [{ resource_id: 5, placements: [] }]);
    assert.deepEqual(made.queries[0].params, [['fixed', 'ignored']]);
    assert.match(made.queries[0].sql, /GROUP BY report\.resource_id, report\.status/);
    assert.match(made.queries[0].sql, /LIMIT 200/);
    // the places come from a second query for the listed resources (no sub-query that refers to the outer row: MariaDB refuses that)
    assert.match(made.queries[1].sql, /portal_resource_departments/);
    assert.match(made.queries[1].sql, /portal_resource_scopes/);
    assert.deepEqual(made.queries[1].params, [[5]]);
    await made.store.listLinkReportTickets({ tab: 'nonsense' });
    assert.deepEqual(made.queries[2].params, [['open']]);
});

test('the counts are by link, and a decision updates only the right reports and writes the audit event', async () => {
    assert.deepEqual(await fakeStore({ rows: [{ new: 2, reviewing: '1', closed: null }] }).store.countLinkReportTickets(), { new: 2, reviewing: 1, closed: 0 });
    const fixed = fakeStore({ rowCount: 3, rows: [] });
    assert.deepEqual(await fixed.store.decideLinkReports(5, 'fixed', 'amal'), { ok: true, changed: 3 });
    assert.deepEqual(fixed.queries[0].params, [5, 'fixed', 'amal', ['open', 'reviewing']]);
    assert.match(fixed.queries[0].sql, /seen_at = NULL/, 'every decision is new for the student');
    assert.deepEqual(fixed.events.map(e => [e.eventType, e.actor]), [['link_report_fixed', 'amal']]);
    const reviewing = fakeStore({ rowCount: 1, rows: [] });
    await reviewing.store.decideLinkReports(5, 'reviewing', 'amal');
    assert.deepEqual(reviewing.queries[0].params[3], ['open'], 'Reviewing only moves new reports');
    const nothing = fakeStore({ rowCount: 0, rows: [] });
    assert.deepEqual(await nothing.store.decideLinkReports(5, 'ignored', 'amal'), { ok: true, changed: 0 });
    assert.deepEqual(nothing.events, [], 'nothing changed: nothing audited');
    for (const [id, word] of [[0, 'fixed'], [5, 'open'], [1.5, 'fixed'], [5, 'x']]) {
        const bad = fakeStore();
        assert.deepEqual(await bad.store.decideLinkReports(id, word, 'amal'), { ok: false, changed: 0 });
        assert.deepEqual(bad.queries, []);
    }
});

test('the student gets one bell line per decision, unread until seen, and "Mark all read" settles them', async () => {
    const made = fakeStore({ rows: [
        { resource_id: 5, status: 'fixed', decided_at: '2026-11-20T10:00:00Z', seen_at: null, subject_title: 'Maths', link_label: 'Notes' },
        { resource_id: 6, status: 'ignored', decided_at: '2026-11-19T10:00:00Z', seen_at: '2026-11-19T11:00:00Z', subject_title: 'Physics', link_label: '' }
    ] }, { rowCount: 2 });
    const notices = await made.store.getStudentLinkReportNotices('sam');
    assert.deepEqual(made.queries[0].params, ['sam']);
    assert.match(made.queries[0].sql, /status IN \('reviewing', 'fixed', 'ignored'\)/);
    assert.match(made.queries[0].sql, /INTERVAL '14 days'/);
    assert.deepEqual(notices.map(n => [n.resourceId, n.unread, n.severity]), [[5, true, 'success'], [6, false, 'warning']]);
    assert.equal(await made.store.markLinkReportNoticesRead('sam'), 2);
    assert.match(made.queries[1].sql, /seen_at IS NULL/);
    assert.match(made.queries[1].sql, /status <> 'open'/);
});

const row = patch => ({ resource_id: 5, status: 'open', report_count: 2, first_at: '2026-11-18T10:00:00Z', last_at: '2026-11-20T10:00:00Z', reporters: [{ username: 'sam', name: 'Sam' }, { username: 'kim', name: '' }],
    subject_title: 'Database <Systems>', link_label: 'Week 3 slides', link_url: 'https://example.org/x', category: 'lecturePresenNote', semester: 3, batch: '', active: true,
    link_status: 'broken', link_status_code: 404, link_checked_at: '2026-11-20T08:00:00Z', visible_to_all_departments: false, placements: ['Degree course · ICT → BICT (Hons)', 'Faculty · Technology'], ...patch });

test('a New ticket shows where it is set, the reporters, the last check and the three buttons', () => {
    const html = renderLinkReportTickets({ tab: 'new', tickets: [row()], counts: { new: 1, reviewing: 0, closed: 4 } });
    assert.match(html, /Database &lt;Systems&gt;/, 'the title is escaped');
    assert.match(html, /<b>Degree course<\/b> BICT \(Hons\)/);
    assert.match(html, /<b>Faculty<\/b> Technology/);
    assert.match(html, /2 reports/);
    assert.match(html, /Sam, kim/);
    assert.match(html, /Last check: Broken \(404\)/);
    for (const decision of ['fixed', 'reviewing', 'ignored']) assert.match(html, new RegExp(`name="decision" value="${decision}"`));
    assert.match(html, /name="action" value="decide-link-report"/);
    assert.match(html, /href="\/team\/admin\/links\?edit=5"/);
    assert.match(html, /target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /<a class="am-chip-link" href="\/team\/admin\/link-reports" aria-current="true">New <b class="am-tab-count">1<\/b>/);
    assert.match(html, /href="\/team\/admin\/link-reports\?tab=closed"[^>]*>Closed <b class="am-tab-count">4<\/b>/);
});

test('a Reviewing ticket has no Reviewing button; a closed one has none and says who decided', () => {
    const reviewing = renderLinkReportTickets({ tab: 'reviewing', tickets: [row({ status: 'reviewing' })], counts: {} });
    assert.doesNotMatch(reviewing, /name="decision" value="reviewing"/);
    assert.match(reviewing, /name="decision" value="fixed"/);
    const closed = renderLinkReportTickets({ tab: 'closed', tickets: [row({ status: 'fixed', decided_by: 'amal', decided_at: '2026-11-21T10:00:00Z' })], counts: {} });
    assert.doesNotMatch(closed, /name="decision"/);
    assert.match(closed, /Fixed by amal/);
});

test('no report: a calm line; nobody can see the link: it says so', () => {
    assert.match(renderLinkReportTickets({ tab: 'new', tickets: [], counts: {} }), /class="am-empty">No new reports/);
    assert.match(renderLinkReportTickets({ tab: 'closed', tickets: [], counts: {} }), /No closed reports yet/);
    assert.match(renderLinkReportTickets({ tab: 'new', tickets: [row({ placements: [] })], counts: {} }), /Nobody can see it yet/);
});

test('Resource links has two tabs, All links and Reports, and Reports carries the count', () => {
    assert.deepEqual(AREAS.links.tabs.map(tab => tab.id), ['links', 'link-reports']);
    const html = sectionTabs('links', 'link-reports', { reports: 3 });
    assert.match(html, /href="\/team\/admin\/link-reports" aria-current="page">Reports<b class="am-tab-count">3<\/b>/);
    assert.match(read('lib/admin-links-page.js'), /sectionTabs\('links', 'links'/);
});

test('the Reports page: its route, the permission, the POST rule and the audit labels', () => {
    assert.match(read('server.js'), /'link-reports': 'team\/admin\/link-reports'/);
    const page = read('pages/team/admin/link-reports.jsx');
    assert.match(page, /adminMay\(req, store, 'admin\.settings\.manage'\)/);
    assert.match(page, /isDecision\(decision\)/);
    assert.match(page, /store\.decideLinkReports\(resourceId, decision, actor\)/);
    assert.match(page, /res\.redirect\(303,/);
    assert.match(read('lib/admin-audit.js'), /link_report_fixed: \['Link report: fixed', 'Links'\]/);
});

test('the bell: the menu answer carries linkNotices, "Mark all read" settles them, the script merges them and never offers Dismiss', () => {
    const api = read('api/student.js');
    assert.match(api, /getStudentLinkReportNotices\(username\)\.catch\(\(\) => \[\]\)/, 'a failure here never hides the menu');
    assert.match(api, /id: 'link-' \+ Number\(item\.resourceId\)/);
    assert.match(read('api/public.js'), /markLinkReportNoticesRead\(username\)/);
    const menu = read('pages/js/portal-menu.js');
    assert.match(menu, /answer\.linkNotices/);
    assert.match(menu, /renderNotices\(announcements, answer\.chooseDegreeCourse === true\)/, 'the page cards still get only the announcements');
    assert.doesNotMatch(menu, /innerHTML/);
});

test('schema v34: the ticket columns and the status check, in the code and in supabase/schema.sql, before the migration is recorded', () => {
    const code = read('lib/platform-schema.js');
    const sql = read('supabase/schema.sql');
    assert.match(code, /PLATFORM_SCHEMA_VERSION = 'platform-schema-v40'/);
    for (const text of [code, sql]) {
        assert.match(text, /ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open'/);
        assert.match(text, /ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ/);
        assert.match(text, /ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ/);
        assert.match(text, /CHECK \(status IN \('open', 'reviewing', 'fixed', 'ignored'\)\)/);
        assert.match(text, /portal_link_reports_status ON public\.portal_link_reports \(status, created_at DESC\)/);
    }
    assert.ok(sql.indexOf('portal_link_reports_status_check') < sql.indexOf("VALUES ('platform-schema-v40')"));
});

test('the Reports page CSS uses tokens only', () => {
    const css = read('pages/css/admin-modern.css');
    const block = css.slice(css.indexOf('/* Resource links > Reports'));
    assert.ok(block.length > 200);
    assert.doesNotMatch(block.replace(/var\([^)]*\)/g, ''), /#[0-9a-fA-F]{3,8}\b/, 'no colour outside a var() fallback');
});

test('POST /api/resource-report stays in the contract for students', () => {
    assert.equal(API_ROUTES.filter(r => r.method === 'POST' && r.path === '/api/resource-report').length, 1);
});
