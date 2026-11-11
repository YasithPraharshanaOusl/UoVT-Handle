// The public /status page: plain states, no service details, one shared check, open even in maintenance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeStatus, renderStatusBody, createStatusChecker, STATUS_CACHE_MS } from '../lib/status-page.js';
import { isMaintenanceExempt } from '../lib/maintenance-gate.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const report = (postgres, mongo = 'ok', redis = 'ok') => ({ report: { checkedAt: '2026-11-10T08:05:30.000Z', services: { postgres: { status: postgres, ms: 12, code: 'SECRET_CODE' }, mongo: { status: mongo, ms: 9 }, redis: { status: redis, ms: 5 } } }, maintenance: false });

test('everything ok gives one calm sentence and three working rows', () => {
    const summary = summarizeStatus(report('ok'));
    assert.equal(summary.overall, 'ok');
    assert.equal(summary.message, 'Everything is working.');
    assert.deepEqual(summary.rows.map((r) => [r.label, r.word]), [['Website', 'Working'], ['Accounts and learning resources', 'Working'], ['Support chat', 'Working']]);
    assert.equal(summary.checkedAt, '2026-11-10T08:05:30.000Z');
});

test('account data down is the serious state; chat down or slow is only "degraded"; redis never changes the answer', () => {
    assert.equal(summarizeStatus(report('down')).overall, 'down');
    assert.equal(summarizeStatus(report('ok', 'down')).overall, 'degraded');
    assert.equal(summarizeStatus(report('slow')).overall, 'degraded');
    assert.equal(summarizeStatus(report('ok', 'ok', 'down')).overall, 'ok');
    // chat not set up is "not available" and not a problem; account data not set up counts as not working
    const noChat = summarizeStatus(report('ok', 'off'));
    assert.equal(noChat.rows[2].word, 'Not available');
    assert.equal(noChat.overall, 'ok');
    assert.equal(summarizeStatus(report('off')).rows[1].word, 'Not working');
});

test('maintenance wins, and a missing or broken report counts as not working (never as working)', () => {
    assert.equal(summarizeStatus({ ...report('ok'), maintenance: true }).overall, 'maintenance');
    for (const broken of [null, undefined, {}, { report: null }, { report: { services: {} } }, { report: { services: { postgres: 'ok' } } }]) {
        const summary = summarizeStatus(broken);
        assert.equal(summary.rows[1].state, 'down');
        assert.equal(summary.overall, 'down');
        assert.equal(summary.checkedAt, '');
    }
});

test('the page text holds only state words: no service names, times, codes or settings', () => {
    const html = renderStatusBody(summarizeStatus(report('slow', 'down')));
    assert.ok(!/postgres|mongo|redis|supabase|atlas|upstash|SECRET_CODE|\b12\b|\bms\b/i.test(html), html);
    assert.ok(html.includes('Checked at 08:05 UTC'));
    assert.ok(html.includes('role="status"'));
    assert.ok(html.includes('aria-hidden="true"'), 'the mark is decoration; the word carries the meaning');
    for (const word of ['Slow', 'Not working']) assert.ok(html.includes(word));
});

test('text is escaped', () => {
    const html = renderStatusBody({ overall: 'ok"><script>', message: '<img src=x onerror=1>', checkedAt: '', rows: [{ state: 'ok', mark: '', label: '<b>', detail: '"&', word: "'" }] });
    assert.ok(!/<script>|<img|<b>/.test(html));
});

test('one check is shared for 30 s and a running check is joined, not repeated', async () => {
    let calls = 0; let clock = 1000; let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const check = createStatusChecker({ run: async () => { calls += 1; await gate; return report('ok'); }, now: () => clock });
    const first = check(); const second = check(); const third = check();
    release();
    const results = await Promise.all([first, second, third]);
    assert.equal(calls, 1, 'three visitors at once, one check');
    assert.equal(results[0], results[1]);
    clock += STATUS_CACHE_MS - 1;
    await check();
    assert.equal(calls, 1, 'still fresh');
    clock += 2;
    await check();
    assert.equal(calls, 2, 'a new check after 30 s');
});

test('a check that throws is shown as not working and does not break the page or the next check', async () => {
    let attempt = 0; let clock = 0;
    const check = createStatusChecker({ run: async () => { attempt += 1; if (attempt === 1) throw new Error('boom'); return report('ok'); }, now: () => clock });
    const first = await check();
    assert.equal(first.overall, 'down');
    clock += STATUS_CACHE_MS + 1;
    assert.equal((await check()).overall, 'ok');
});

test('the page reads the shared check built in server.js (a page is bundled without npm packages, so it must not import the health code)', () => {
    const page = read('pages/status.jsx');
    assert.ok(page.includes("from '../lib/status-page.js'") && page.includes('req.app.locals.statusChecker()'));
    assert.ok(!page.includes('health.js') && !page.includes('mongo'), 'no package-importing library inside a page');
    assert.ok(page.includes("res.setHeader('Cache-Control', 'no-cache')"));
    assert.ok(page.includes("pageTitle('Status')"));
    assert.ok(page.includes('<nav.comp>') && page.includes('<footer.comp>'));
    const server = read('server.js');
    assert.ok(server.includes('app.locals.statusChecker = createStatusChecker') && server.includes('deepHealth({ pingPostgres'));
});

test('/status stays open in maintenance and is noindex; look-alike paths are not exempt; the footer links to it', () => {
    assert.equal(isMaintenanceExempt('/status'), true);
    assert.equal(isMaintenanceExempt('/statuses'), false);
    assert.match(read('server.js'), /\(team\|account\|api\|status\)/);
    assert.ok(read('component/footer.comp.jsx').includes('<a href="/status">Status</a>'));
    const css = read('pages/css/content.css');
    assert.ok(css.includes('.status-row') && css.includes('.status-banner.is-down'));
});
