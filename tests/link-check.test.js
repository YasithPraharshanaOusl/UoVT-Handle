// Tests for: the link checker (lib/link-check.js), its background run (lib/link-check-job.js) and the reports store. No network and no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLink, isPrivateAddress, forgetOnlineCheck, MAX_REDIRECTS } from '../lib/link-check.js';
import { createLinkCheckJob } from '../lib/link-check-job.js';
import { createLinkCheckStore } from '../lib/link-check-store.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A fake https.request: `script(options)` answers { status, location } or { error }. */
function fakeNetwork(script, hosts = {}) {
    const seen = [];
    const lookup = async host => { if (hosts[host] === 'missing' || (hosts.offline && host !== 'offline')) throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' }); return [{ address: hosts[host] || '93.184.216.34', family: 4 }]; };
    const request = (options, onResponse) => {
        seen.push(options);
        const handlers = {};
        return {
            on(name, handler) { handlers[name] = handler; return this; },
            destroy() {},
            end() {
                const answer = script(options);
                setImmediate(() => {
                    if (answer.error === 'timeout') handlers.timeout?.();
                    else if (answer.error) handlers.error?.({ code: answer.error });
                    else onResponse({ statusCode: answer.status, headers: { location: answer.location }, destroy() {} });
                });
            }
        };
    };
    return { lookup, request, seen };
}

test('private, loopback, link-local, shared and unusual addresses are refused; public ones are not', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'not-an-ip']) {
        assert.equal(isPrivateAddress(address), true, address);
    }
    for (const address of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:2800:220:1::1']) assert.equal(isPrivateAddress(address), false, address);
});

test('a name that points at a private address is never contacted', async () => {
    const net = fakeNetwork(() => ({ status: 200 }), { 'sneaky.example': '10.0.0.5' });
    const result = await checkLink('https://sneaky.example/x', net);
    assert.equal(result.status, 'unsure');
    assert.equal(net.seen.length, 0, 'no request was made');
});

test('only https is checked, and a literal private address is refused', async () => {
    const net = fakeNetwork(() => ({ status: 200 }));
    assert.equal((await checkLink('http://example.com/', net)).status, 'unsure');
    assert.equal((await checkLink('https://127.0.0.1/', net)).status, 'unsure');
    assert.equal((await checkLink('https://[::1]/', net)).status, 'unsure');
    assert.equal(net.seen.length, 0);
});

test('the connection goes to the address that was checked', async () => {
    const net = fakeNetwork(() => ({ status: 200 }), { 'good.example': '93.184.216.34' });
    const result = await checkLink('https://good.example/a?b=1', net);
    assert.deepEqual(result, { status: 'ok', code: 200, note: '' });
    let pinned;
    net.seen[0].lookup('good.example', {}, (error, address, family) => { pinned = [error, address, family]; });
    assert.deepEqual(pinned, [null, '93.184.216.34', 4]);
    assert.equal(net.seen[0].path, '/a?b=1');
    assert.equal(net.seen[0].servername, 'good.example');
});

test('404 and 410 are broken; a missing website is broken; blocked, slow or odd answers are only "unsure"', async () => {
    assert.equal((await checkLink('https://a.example/', fakeNetwork(() => ({ status: 404 })))).status, 'broken');
    assert.equal((await checkLink('https://a.example/', fakeNetwork(() => ({ status: 410 })))).status, 'broken');
    assert.equal((await checkLink('https://gone.example/', fakeNetwork(() => ({ status: 200 }), { 'gone.example': 'missing' }))).status, 'broken');
    assert.equal((await checkLink('https://a.example/', fakeNetwork(() => ({ error: 'ECONNREFUSED' })))).status, 'broken');
    assert.equal((await checkLink('https://a.example/', fakeNetwork(() => ({ error: 'timeout' })))).status, 'unsure');
    const blocked = await checkLink('https://a.example/', fakeNetwork(() => ({ status: 429 })));
    assert.deepEqual([blocked.status, blocked.code], ['unsure', 429]);
});

test('when the server itself cannot look names up, a missing name is not called broken', async () => {
    forgetOnlineCheck();
    const net = fakeNetwork(() => ({ status: 200 }), { offline: true });
    const result = await checkLink('https://some-site.example/', { ...net, lookup: async () => { throw Object.assign(new Error('offline'), { code: 'ENOTFOUND' }); } });
    assert.equal(result.status, 'unsure');
});

test('a server that refuses HEAD is asked again with GET', async () => {
    const net = fakeNetwork(options => ({ status: options.method === 'HEAD' ? 405 : 200 }));
    assert.equal((await checkLink('https://a.example/', net)).status, 'ok');
    assert.deepEqual(net.seen.map(item => item.method), ['HEAD', 'GET']);
});

test('redirects are followed a few times, and each new address is checked again', async () => {
    const net = fakeNetwork(options => (options.hostname === 'a.example' ? { status: 301, location: 'https://b.example/next' } : { status: 200 }));
    assert.equal((await checkLink('https://a.example/', net)).status, 'ok');
    assert.deepEqual(net.seen.map(item => item.hostname), ['a.example', 'b.example']);
    const toPrivate = fakeNetwork(() => ({ status: 302, location: 'https://internal.example/' }), { 'internal.example': '192.168.0.9' });
    const refused = await checkLink('https://a.example/', toPrivate);
    assert.equal(refused.status, 'unsure');
    assert.equal(toPrivate.seen.length, 1, 'the private target was never contacted');
    const endless = fakeNetwork(() => ({ status: 302, location: 'https://a.example/again' }));
    assert.match((await checkLink('https://a.example/', endless)).note, /Too many redirects/);
    assert.equal(endless.seen.length, MAX_REDIRECTS + 1);
});

test('the background run checks every link with a limited number at once and keeps count', async () => {
    const saved = [];
    const store = { listLinksToCheck: async () => Array.from({ length: 12 }, (_, index) => ({ id: index + 1, link_url: `https://x.example/${index}` })), saveLinkStatus: async (id, status, code) => { saved.push([id, status, code]); return true; } };
    let active = 0; let peak = 0;
    const check = async url => { active += 1; peak = Math.max(peak, active); await new Promise(resolve => setTimeout(resolve, 5)); active -= 1; return url.endsWith('/3') ? { status: 'broken', code: 404 } : { status: 'ok', code: 200 }; };
    const job = createLinkCheckJob({ store, check, concurrency: 5 });
    assert.deepEqual(await job.start(), { started: true, total: 12 });
    assert.deepEqual(await job.start(), { started: false }, 'a second run does not start while one is going');
    assert.equal(job.status().running, true);
    while (job.status().running) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(saved.length, 12);
    assert.ok(peak <= 5, 'at most five at once, saw ' + peak);
    assert.deepEqual([job.status().done, job.status().broken, job.status().total], [12, 1, 12]);
});

test('one failing check does not stop the run', async () => {
    const store = { listLinksToCheck: async () => [{ id: 1, link_url: 'https://a.example' }, { id: 2, link_url: 'https://b.example' }], saveLinkStatus: async () => true };
    const job = createLinkCheckJob({ store, check: async url => { if (url.includes('a.')) throw new Error('boom'); return { status: 'ok', code: 200 }; }, concurrency: 1 });
    const quiet = console.error; console.error = () => {};
    try { await job.start(); while (job.status().running) await new Promise(resolve => setTimeout(resolve, 5)); } finally { console.error = quiet; }
    assert.equal(job.status().done, 2);
});

function fakeStore(...answers) {
    const queries = []; const notices = [];
    const pool = { async query(sql, params) { queries.push({ sql, params }); return answers.shift() || { rowCount: 0, rows: [] }; } };
    return { store: createLinkCheckStore({ getPool: () => pool, ensurePlatformSchema: async () => {}, createNotification: async notice => { notices.push(notice); return true; } }), queries, notices };
}

test('a report is stored once per student and link, only for a visible resource, and tells the bell', async () => {
    const made = fakeStore({ rowCount: 1, rows: [{ resource_id: 5 }] }, { rows: [{ subject_title: 'Maths', link_label: 'Notes' }] });
    assert.deepEqual(await made.store.reportBrokenLink(5, 'sam'), { ok: true });
    assert.match(made.queries[0].sql, /resource\.active = TRUE/);
    assert.match(made.queries[0].sql, /ON CONFLICT \(resource_id, username\) DO UPDATE/);
    assert.match(made.queries[0].sql, /WHERE portal_link_reports\.status IN \('fixed', 'ignored'\)/, 'only a closed report can be made again; an open one stays one');
    assert.equal(made.notices[0].dedupeKey, 'link-report:5');
    assert.deepEqual(await fakeStore({ rowCount: 0, rows: [] }, { rows: [{ done: true }] }).store.reportBrokenLink(5, 'sam'), { ok: false, reason: 'already' });
    assert.deepEqual(await fakeStore({ rowCount: 0, rows: [] }, { rows: [{ done: false }] }).store.reportBrokenLink(5, 'sam'), { ok: false, reason: 'missing' });
});

test('a link that works again closes its open reports as fixed; an unknown status is refused', async () => {
    const made = fakeStore({ rowCount: 1 }, { rowCount: 2 });
    assert.equal(await made.store.saveLinkStatus(5, 'ok', 200), true);
    assert.match(made.queries[1].sql, /UPDATE portal_link_reports SET status = 'fixed'[\s\S]*seen_at = NULL[\s\S]*status IN \('open', 'reviewing'\)/);
    assert.doesNotMatch(made.queries[1].sql, /DELETE/);
    assert.equal(await fakeStore().store.saveLinkStatus(5, 'weird', 200), false);
    const broken = fakeStore({ rowCount: 1 });
    await broken.store.saveLinkStatus(5, 'broken', 404);
    assert.equal(broken.queries.length, 1, 'reports stay while the link is broken');
});

test('the pages are wired: check button, progress route, student report route and button', () => {
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.match(server, /app\.get\('\/team\/admin\/link-check-status'/);
    const settings = fs.readFileSync(path.join(root, 'pages/team/admin/settings.jsx'), 'utf8');
    assert.match(settings, /action === 'check-links'/);
    const page = fs.readFileSync(path.join(root, 'lib/admin-links-page.js'), 'utf8');
    assert.match(page, /name="action" value="check-links"/);
    assert.match(page, /\['broken', 'Broken or reported'\]/);
    assert.match(page, /href="\/team\/admin\/link-reports"/, 'the panel points to Reports');
    const api = fs.readFileSync(path.join(root, 'api/public.js'), 'utf8');
    assert.match(api, /app\.post\('\/api\/resource-report'/);
    assert.match(fs.readFileSync(path.join(root, 'api/registry.js'), 'utf8'), /\/api\/resource-report/);
    assert.match(fs.readFileSync(path.join(root, 'pages/js/library.js'), 'utf8'), /\/api\/resource-report/);
});
