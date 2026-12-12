// Render the admin Support requests page with fake stores; no database or browser is needed.
import test from 'node:test';
import assert from 'node:assert/strict';

let build;
try { ({ build } = await import('esbuild')); } catch { build = null; }

async function loadPage() {
    const out = await build({
        entryPoints: [new URL('../pages/team/admin/handoffs.jsx', import.meta.url).pathname],
        bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error'
    });
    return (await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)).default;
}

const ago = hours => new Date(Date.now() - hours * 3600000).toISOString();
const request = (id, overrides = {}) => ({
    id, kind: 'student_to_support', status: 'open', title: `Request ${id}`, body: `Body of ${id}`, created_at: ago(2),
    conversation_id: id * 10, student_username: 'kasun', category: 'login', contact_email: null, created_by: 'kasun',
    is_guest: false, resolution: null, messages: [{ sender: 'kasun', role: 'student', body: `Body of ${id}`, created_at: ago(2) }],
    ...overrides
});

function world() {
    const rows = [
        request(1, { title: 'Cannot sign in', created_at: ago(5), student_username: 'nimali' }),
        request(2, { kind: 'support_to_admin', title: 'Refund policy?', created_by: 'maya', student_username: null, category: 'other', created_at: ago(80), conversation_id: null }),
        request(3, { title: '=HYPERLINK("http://x")', created_at: ago(30), category: 'resources', contact_email: 'ruwan@example.com' }),
        request(4, { status: 'answered', title: 'Old question', resolution: 'Fixed.', resolved_by: 'boss', resolved_at: ago(1), created_at: ago(200) })
    ];
    const calls = [], events = [];
    const support = {
        listHandoffs: async status => rows.filter(row => row.status === status),
        listMessages: async () => [{ sender_type: 'student', sender_name: 'nimali', body: 'Hello there' }],
        listCanned: async () => [{ id: 1, title: 'Thanks "quote"', body: 'Thanks <b>for</b> writing.' }],
        addHandoffMessage: async (id, message) => { calls.push(['message', id, message]); return true; },
        resolveHandoff: async (id, resolution, by) => {
            calls.push(['resolve', id, resolution, by]);
            return rows.some(row => row.id === id && row.status === 'open') ? { id, conversation_id: rows.find(row => row.id === id).conversation_id } : null;
        },
        reopenHandoff: async id => { calls.push(['reopen', id]); return rows.some(row => row.id === id && row.status === 'answered'); },
        addMessage: async (id, message) => calls.push(['chat', id, message]),
        setStatus: async (id, status) => calls.push(['status', id, status])
    };
    const store = {
        initialize: async () => {}, recordSecurityEvent: async event => events.push(event),
        getSession: async token => (token === 'good' ? 'boss' : null),
        staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false }
    };
    const call = (page, method = 'GET', body = null, query = {}, cookie = 'adminSessionToken=good') => {
        const req = { method, body, query, headers: { cookie }, id: 'req-abc123', app: { locals: { portalStore: store, supportStore: support } } };
        const res = {
            code: 200, out: '', headers: {},
            redirect(code, url) { this.code = code; this.out = url; return this; },
            status(code) { this.code = code; return this; },
            setHeader(key, value) { this.headers[key] = value; },
            send(value) { this.out = value; return this; }
        };
        return page(req, res).then(() => res);
    };
    return { rows, calls, events, call };
}

const opts = { skip: !build && 'esbuild is not installed' };

test('list: authorization, metrics, status counts, oldest-wait-first order and empty state', opts, async () => {
    const page = await loadPage();
    const w = world();
    const denied = await w.call(page, 'GET', null, {}, '');
    assert.equal(denied.code, 302);
    assert.equal(denied.out, '/team/admin/login');

    const result = await w.call(page);
    assert.match(result.out, /<h1>Support requests<\/h1>/);
    assert.match(result.out, /Open now/);
    assert.match(result.out, /Waiting over 24 hours/);
    assert.match(result.out, /Longest wait/);
    assert.match(result.out, /Open <span class="am-chip-count">3<\/span>/);
    assert.match(result.out, /Answered <span class="am-chip-count">1<\/span>/);
    assert.match(result.out, /All <span class="am-chip-count">4<\/span>/);
    const titles = [...result.out.matchAll(/class="am-row-title hnd-row-title"><a href="[^"]*">([^<]*)</g)].map(match => match[1]);
    assert.deepEqual(titles, ['Refund policy?', '=HYPERLINK(&quot;http://x&quot;)', 'Cannot sign in']);
    assert.match(result.out, /Waiting 3 days/);
    assert.match(result.out, /am-pill is-bad/);
    assert.match(result.out, /am-pill is-warn/);
    assert.match(result.out, /\/js\/admin-handoffs\.js/);

    const empty = world();
    empty.rows.length = 0;
    assert.match((await empty.call(page)).out, /No open support requests\. Nice work\./);
});

test('list search, source/category filters, sort choices, status navigation and safe query rendering', opts, async () => {
    const page = await loadPage();
    const w = world();
    const titles = html => [...html.matchAll(/class="am-row-title hnd-row-title"><a href="[^"]*">([^<]*)</g)].map(match => match[1]);
    assert.deepEqual(titles((await w.call(page, 'GET', null, { q: 'NIMALI' })).out), ['Cannot sign in']);
    assert.equal(titles((await w.call(page, 'GET', null, { q: 'ruwan@' })).out).length, 1);
    assert.deepEqual(titles((await w.call(page, 'GET', null, { source: 'support' })).out), ['Refund policy?']);
    assert.equal(titles((await w.call(page, 'GET', null, { cat: 'resources' })).out).length, 1);
    assert.equal(titles((await w.call(page, 'GET', null, { sort: 'newest' })).out)[0], 'Cannot sign in');
    assert.deepEqual(titles((await w.call(page, 'GET', null, { s: 'answered' })).out), ['Old question']);
    assert.equal(titles((await w.call(page, 'GET', null, { s: 'all' })).out).length, 4);

    const noMatches = await w.call(page, 'GET', null, { q: 'zzzz' });
    assert.match(noMatches.out, /No support requests match these filters/);
    assert.match(noMatches.out, /Clear the filters/);
    assert.match(noMatches.out, /Showing 0 of 3 open requests/);
    const hostile = await w.call(page, 'GET', null, { q: '"><script>alert(1)</script>', cat: '<b>', s: 'x', source: 'y', sort: 'z', done: '<i>', error: '<i>' });
    assert.ok(!hostile.out.includes('<script>alert(1)'));
    assert.ok(!hostile.out.includes('<i>'));
    assert.match((await w.call(page, 'GET', null, { source: 'student' })).out, /source=student&amp;export=csv/);
});

test('CSV export respects filters, neutralizes formulas, and records an audit event', opts, async () => {
    const page = await loadPage();
    const w = world();
    const result = await w.call(page, 'GET', null, { export: 'csv', s: 'all' });
    assert.match(result.headers['Content-Type'], /text\/csv/);
    assert.match(result.headers['Content-Disposition'], /support-requests\.csv/);
    assert.ok(result.out.startsWith('\uFEFF"id","status","source","title"'));
    assert.equal(result.out.split('\r\n').length, 5);
    assert.ok(result.out.includes(`"'=HYPERLINK`));
    assert.equal(w.events.at(-1).eventType, 'admin_handoffs_export');
    assert.match(w.events.at(-1).detail, /4 support request/);
    assert.equal((await w.call(page, 'GET', null, { export: 'csv', q: 'nimali' })).out.split('\r\n').length, 2);
});

test('detail view shows conversation, facts, safe saved replies, navigation and student controls', opts, async () => {
    const page = await loadPage();
    const w = world();
    let result = await w.call(page, 'GET', null, { id: '1' });
    assert.match(result.out, /Request #1/);
    assert.match(result.out, /hnd-msg is-student/);
    assert.match(result.out, /Student chat messages \(1\)/);
    assert.match(result.out, /Final answer to the student/);
    assert.match(result.out, /Internal note for the support team/);
    assert.match(result.out, /Close without replying to the student/);
    assert.match(result.out, /data-quick hidden/);
    assert.match(result.out, /Thanks &quot;quote&quot;/);
    assert.ok(!result.out.includes('Thanks <b>for</b>'));
    assert.match(result.out, /Find in Students/);
    assert.match(result.out, /name="username" value="nimali"/);
    assert.match(result.out, /rel="prev"/);
    assert.ok(!result.out.includes('rel="next"'));

    result = await w.call(page, 'GET', null, { id: '2' });
    assert.match(result.out, /nobody to send a final answer to/i);
    assert.ok(!result.out.includes('Final answer to the student'));
    assert.ok(!result.out.includes('value="block-student"'));
    assert.match(result.out, /rel="next"/);
    assert.ok(!result.out.includes('rel="prev"'));

    result = await w.call(page, 'GET', null, { id: '4', s: 'answered' });
    assert.match(result.out, /Re-open this request/);
    assert.match(result.out, /Answer sent \(boss/);
    assert.ok(!result.out.includes('Close without replying'));
    result = await w.call(page, 'GET', null, { id: '999' });
    assert.equal(result.code, 303);
    assert.equal(result.out, '/team/admin/handoffs?error=missing');
});

test('actions: reply, answer, close without chat message, reopen, and refusals', opts, async () => {
    const page = await loadPage();
    const w = world();
    let result = await w.call(page, 'POST', { action: 'reply', id: '1', body: 'Please check' });
    assert.equal(result.out, '/team/admin/handoffs?id=1&done=reply');
    assert.deepEqual(w.calls.at(-1), ['message', 1, { sender: 'boss', role: 'admin', body: 'Please check' }]);
    assert.equal((await w.call(page, 'POST', { action: 'reply', id: '1', body: '  ' })).out, '/team/admin/handoffs?id=1&error=body');

    result = await w.call(page, 'POST', { action: 'answer', id: '1', resolution: 'Try again now.' });
    assert.equal(result.out, '/team/admin/handoffs?done=answer');
    assert.ok(w.calls.some(call => call[0] === 'chat' && call[1] === 10 && call[2].body === 'Try again now.'));
    assert.equal(w.events.at(-1).eventType, 'admin_handoff_answered');

    const beforeClose = w.calls.length;
    result = await w.call(page, 'POST', { action: 'close', id: '3', reason: 'spam', note: 'Looks like a test' });
    assert.equal(result.out, '/team/admin/handoffs?done=close');
    assert.deepEqual(w.calls.slice(beforeClose), [['resolve', 3, 'Closed: not a real request (spam or test). Looks like a test', 'boss']]);
    assert.equal(w.events.at(-1).eventType, 'admin_handoff_closed');
    assert.equal((await w.call(page, 'POST', { action: 'close', id: '3', reason: 'unknown' })).out, '/team/admin/handoffs?id=3&error=reason');
    assert.equal((await w.call(page, 'POST', { action: 'close', id: '3' })).out, '/team/admin/handoffs?id=3&error=reason');

    result = await w.call(page, 'POST', { action: 'reopen', id: '4' });
    assert.equal(result.out, '/team/admin/handoffs?id=4&done=reopen');
    assert.deepEqual(w.calls.at(-1), ['reopen', 4]);
    assert.equal(w.events.at(-1).eventType, 'admin_handoff_reopened');
    assert.equal((await w.call(page, 'POST', { action: 'reopen', id: '1' })).out, '/team/admin/handoffs?error=reopen');
    assert.equal((await w.call(page, 'POST', { action: 'answer', id: '' })).out, '/team/admin/handoffs?error=missing');
    assert.equal((await w.call(page, 'POST', { action: 'drop table', id: '1' })).out, '/team/admin/handoffs?error=action');
    assert.equal((await w.call(page, 'POST', { action: 'reply', id: '1', body: 'x' }, {}, '')).out, '/team/admin/login');
});

test('page displays plain feedback and handles missing support store without crashing', opts, async () => {
    const page = await loadPage();
    const w = world();
    assert.match((await w.call(page, 'GET', null, { done: 'close' })).out, /Request closed\. Nothing was sent to the student\./);
    assert.match((await w.call(page, 'GET', null, { error: 'reopen' })).out, /could not be re-opened/);
    const req = {
        method: 'GET', body: {}, query: {}, headers: { cookie: 'adminSessionToken=good' }, id: 'req-abc123',
        app: { locals: { portalStore: { initialize: async () => {}, getSession: async () => 'boss', staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false } } } }
    };
    const res = { code: 200, status(code) { this.code = code; return this; }, send(value) { this.out = value; return this; }, redirect() { return this; } };
    await page(req, res);
    assert.equal(res.code, 503);
    assert.match(res.out, /Reference: req-abc123/);
});
