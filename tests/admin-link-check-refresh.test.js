// Tests for: "Check all links" no longer refreshes in a loop (lib/admin-link-check-notice.js, the links page, the settings route).
// The old behaviour: the button's answer was the list itself, drawn as the answer to a POST. When the check finished the page called
// location.reload(), the browser sent the POST again, and that started the next check: progress, refresh, progress, refresh, for ever.
// No database or browser: fake store and job, a fake page for the script.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { renderLinksPage } from '../lib/admin-links-page.js';
import { resolveAudienceFilter } from '../lib/resource-audience-filter.js';
import { LIST_FILTER_KEYS, LINK_CHECK_NOTICES, linkCheckNoticeKey, linksAddress, readLinkCheckNotice } from '../lib/admin-link-check-notice.js';

let build;
try { ({ build } = await import('esbuild')); } catch { build = null; }
const opts = { skip: !build && 'esbuild is not installed' };

// ---------------------------------------------------------------- the small rules

test('the word for what the job said: started, already running, nothing to check, or no answer at all', () => {
    assert.equal(linkCheckNoticeKey({ started: true, total: 12 }), 'check-started');
    assert.equal(linkCheckNoticeKey({ started: true, total: 0 }), 'check-empty');
    assert.equal(linkCheckNoticeKey({ started: false }), 'check-running');
    assert.equal(linkCheckNoticeKey(undefined), 'check-unavailable');
    assert.equal(linkCheckNoticeKey(null), 'check-unavailable');
    assert.equal(linkCheckNoticeKey({ unavailable: true }), 'check-unavailable');
    for (const [word, [text, colour]] of Object.entries(LINK_CHECK_NOTICES)) {
        assert.ok(text.length > 10 && ['success', 'error'].includes(colour), word);
        assert.ok(!/version\s+\d/i.test(text), 'no version wording: ' + word);
    }
});

test('the address of the list keeps the list\'s own filters and nothing else', () => {
    const body = {
        action: 'check-links', resourceSearch: ' maths ', resourceVisibility: 'all', resourceStatus: 'broken', resourcePage: '3', resourceCategory: 'pastPaper',
        resourceDepartment: '13', resourceSemester: '2', resourceSort: 'newest', resourceBatch: '', resourceUniversity: '', evil: 'x', username: 'someone'
    };
    assert.equal(
        linksAddress('/team/admin/links', body, 'check-started'),
        '/team/admin/links?resourceSearch=maths&resourceStatus=broken&resourceCategory=pastPaper&resourceDepartment=13&resourceSemester=2&resourceSort=newest&resourcePage=3&done=check-started'
    );
    assert.equal(linksAddress('/team/admin/links', {}, ''), '/team/admin/links', 'no filters, no note: the plain list');
    assert.equal(linksAddress('/team/admin/links', { resourcePage: '1', resourceStatus: 'all' }), '/team/admin/links', 'the first page and "all" are the defaults');
    assert.equal(linksAddress('/team/admin/links', undefined), '/team/admin/links');
    assert.equal(linksAddress('/team/admin/links', { resourceSearch: 'a&b=c#d' }, ''), '/team/admin/links?resourceSearch=a%26b%3Dc%23d', 'a filter can never add another one');
    assert.equal(linksAddress('/team/admin/links', { resourceSearch: ['x', 'y'], resourceStatus: { a: 1 } }), '/team/admin/links', 'only plain text travels');
    assert.equal(linksAddress('/team/admin/links', { resourceSearch: 'x'.repeat(300) }).length, '/team/admin/links?resourceSearch='.length + 100, 'short text only');
    assert.doesNotMatch(linksAddress('/team/admin/links', {}, 'not-a-word'), /done=/, 'only the words of the table are written');
    assert.deepEqual([...LIST_FILTER_KEYS].sort(), ['resourceBatch', 'resourceCategory', 'resourceCourse', 'resourceDepartment', 'resourceFaculty', 'resourcePage', 'resourceSearch', 'resourceSemester', 'resourceSort', 'resourceStatus', 'resourceUniversity', 'resourceVisibility']);
});

test('the note an address asks for comes from the fixed table only', () => {
    assert.deepEqual(readLinkCheckNotice({ done: 'check-started' }), { message: LINK_CHECK_NOTICES['check-started'][0], messageType: 'success' });
    assert.equal(readLinkCheckNotice({ done: 'check-unavailable' }).messageType, 'error');
    for (const query of [{}, undefined, null, { done: '' }, { done: 'Hello <b>there</b>' }, { done: '__proto__' }, { done: 'constructor' }, { done: 'toString' }, { done: ['check-started'] }, { done: 7 }]) {
        assert.deepEqual(readLinkCheckNotice(query), { message: '', messageType: '' }, JSON.stringify(query));
    }
});

// ---------------------------------------------------------------- the page and its script

const link = { id: 9, category: 'pastPaper', semester: 2, subject_title: 'Maths', link_type: 'drive', link_label: 'Paper', link_url: 'https://example.com/a', active: true, visible_to_all_departments: true, department_ids: [], department_names: [], degree_course_ids: [], created_at: '2026-12-01T00:00:00Z' };
const department = { id: 3, name: 'Mathematics', active: true, faculty_id: 2, faculty: 'Technology', faculty_active: true, university_id: 1, university: 'Home University', university_active: true };
const organisation = { universities: [{ id: 1, name: 'Home University', active: true }], faculties: [{ id: 2, name: 'Technology', active: true, university_id: 1, university: 'Home University', university_active: true }], departments: [department] };
function page({ running = true, filters = {}, message = '', messageType = '' } = {}) {
    return renderLinksPage({
        categories: [], resources: [link], departments: [department], pickableCourses: [], universities: organisation.universities, faculties: organisation.faculties, degreeRows: [], base: '/team/admin/links',
        filters: {
            search: '', visibility: 'all', status: 'all', category: '', batch: '', batchChoices: { batches: [], withoutBatch: 0 }, semester: '', sort: 'category', page: 1, pageSize: 25, total: 1, pageCount: 1,
            audience: resolveAudienceFilter({ ...organisation, courses: [] }, {}), ...filters
        },
        linkHealth: { last_checked: '2026-12-10T10:00:00Z', broken: 2, unsure: 1, reported: 0 },
        linkJob: running ? { running: true, total: 60, done: 12 } : { running: false, total: 60, done: 60 },
        message, messageType, editId: null
    });
}
const checkScriptOf = html => (html.match(/<script>([\s\S]*?)<\/script>/g) || []).map(tag => tag.replace(/^<script>|<\/script>$/g, '')).find(code => code.includes('data-link-check'));

test('while a check runs the strip knows where the plain list is, and the page never reloads itself', () => {
    const html = page();
    assert.match(html, /<section class="am-health"[^>]*data-running="true"[^>]*data-done-url="\/team\/admin\/links"/);
    const script = checkScriptOf(html);
    assert.ok(script, 'the progress script is there while a check runs');
    assert.match(script, /window\.location\.replace\(box\.dataset\.doneUrl/);
    assert.doesNotMatch(script, /reload\s*\(/, 'a reload would send the check form again when this page is the answer to a form');
    assert.doesNotMatch(script, /location\.href\s*=|location\.assign/, 'only replace(): the answered form leaves the history');
    assert.equal(checkScriptOf(page({ running: false })), undefined, 'no script when nothing runs');
});

test('the plain list it goes to keeps the filters the admin had', () => {
    const html = page({ filters: { search: 'maths', status: 'broken', page: 2, category: '' } });
    assert.match(html, /data-done-url="\/team\/admin\/links\?resourceSearch=maths&amp;resourceStatus=broken&amp;resourcePage=2"/);
});

// A fake page for the script: timers are queued and run by hand, the status answers are given one by one, and reload() is a failure.
function runScript(html, answers) {
    const queue = [];
    const calls = { replace: [], reload: 0, fetch: [] };
    const text = { textContent: '' };
    const bar = { max: 1, value: 0 };
    const box = { dataset: { statusUrl: '/team/admin/link-check-status', doneUrl: html.match(/data-done-url="([^"]*)"/)[1].replace(/&amp;/g, '&') }, querySelector: selector => (selector === 'progress' ? bar : text) };
    const sandbox = {
        document: { querySelector: selector => (selector === '[data-link-check]' ? box : null) },
        window: { location: { pathname: '/team/admin/links', replace: url => calls.replace.push(url), reload: () => { calls.reload += 1; } } },
        fetch: async (url, options) => {
            calls.fetch.push([url, options.credentials]);
            const next = answers.shift();
            if (next instanceof Error) throw next;
            return { ok: next.ok !== false, json: async () => next.body };
        },
        setTimeout: (fn, ms) => { queue.push({ fn, ms }); return queue.length; },
        console
    };
    vm.createContext(sandbox);
    vm.runInContext(checkScriptOf(html), sandbox);
    const step = async () => { const next = queue.shift(); await next.fn(); await new Promise(resolve => setImmediate(resolve)); return next.ms; };
    return { calls, text, bar, queue, step };
}

test('progress is shown while the check runs, and when it is over the page goes to the plain list once', async () => {
    const run = runScript(page({ filters: { search: 'maths' } }), [
        { body: { running: true, total: 60, done: 20 } },
        { body: { running: true, total: 60, done: 45 } },
        { body: { running: false, total: 60, done: 60 } }
    ]);
    assert.deepEqual(run.queue.map(item => item.ms), [1500], 'the first look comes after a moment');
    assert.equal(await run.step(), 1500);
    assert.equal(run.text.textContent, 'Checking links… 20 of 60 done');
    assert.deepEqual([run.bar.max, run.bar.value], [60, 20]);
    assert.deepEqual(run.queue.map(item => item.ms), [2000]);
    await run.step();
    assert.equal(run.text.textContent, 'Checking links… 45 of 60 done');
    await run.step();
    assert.deepEqual(run.calls.replace, ['/team/admin/links?resourceSearch=maths'], 'it goes to the plain list, with the filters');
    assert.equal(run.calls.reload, 0, 'and never reloads');
    assert.equal(run.queue.length, 0, 'nothing is asked again after the end');
    assert.ok(run.calls.fetch.every(([url, credentials]) => url === '/team/admin/link-check-status' && credentials === 'same-origin'));
});

test('a check that is over before the first look still ends on the plain list, not in another check', async () => {
    const run = runScript(page(), [{ body: { running: false, total: 3, done: 3 } }]);
    await run.step();
    assert.deepEqual(run.calls.replace, ['/team/admin/links']);
    assert.equal(run.calls.reload, 0);
});

test('one missed answer is tried again; four in a row say so', async () => {
    const run = runScript(page(), [new Error('offline'), { body: { running: true, total: 10, done: 4 } }, new Error('a'), new Error('b'), new Error('c'), new Error('d')]);
    await run.step();
    assert.equal(run.text.textContent, '', 'no message after the first miss');
    assert.deepEqual(run.queue.map(item => item.ms), [3000]);
    await run.step();
    assert.equal(run.text.textContent, 'Checking links… 4 of 10 done', 'and it carries on once the answer is back');
    for (let miss = 0; miss < 3; miss += 1) await run.step();
    assert.equal(run.text.textContent, 'Checking links… 4 of 10 done', 'three misses in a row are still tried again');
    await run.step();
    assert.match(run.text.textContent, /could not be read/);
    assert.equal(run.queue.length, 0);
    assert.equal(run.calls.reload + run.calls.replace.length, 0, 'giving up never reloads or leaves the page');
});

test('a "not signed in" answer is a miss too, not the end of a check', async () => {
    const run = runScript(page(), [{ ok: false, body: { error: 'Sign in again.' } }]);
    await run.step();
    assert.equal(run.calls.replace.length + run.calls.reload, 0);
    assert.deepEqual(run.queue.map(item => item.ms), [3000]);
});

test('the note a redirect asked for is shown on the list', () => {
    const { message, messageType } = readLinkCheckNotice({ done: 'check-started' });
    const html = page({ message, messageType });
    assert.ok(html.includes(LINK_CHECK_NOTICES['check-started'][0]));
});

// ---------------------------------------------------------------- the route, run for real with fakes

async function loadSettings() {
    const out = await build({ entryPoints: [new URL('../pages/team/admin/settings.jsx', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error' });
    return (await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)).default;
}

function world({ job } = {}) {
    const events = [];
    const store = {
        initialize: async () => {}, recordSecurityEvent: async event => events.push(event),
        getSession: async token => (token === 'good' ? 'boss' : null),
        staffCredentials: { currentUsername: async () => 'boss', mustChange: async () => false }
    };
    const call = async (handler, { method = 'POST', body = {}, query = {}, action = 'links', cookie = 'adminSessionToken=good' } = {}) => {
        const req = { method, body, query, params: { action }, headers: { cookie }, id: 'req-1', app: { locals: { portalStore: store, linkCheckJob: job } } };
        const res = {
            code: 200, out: '', headers: {},
            redirect(code, url) { this.code = code; this.out = url; return this; },
            status(code) { this.code = code; return this; },
            set(key, value) { this.headers[key] = value; return this; },
            setHeader(key, value) { this.headers[key] = value; },
            send(value) { this.out = value; return this; }
        };
        await handler(req, res);
        return res;
    };
    return { events, call };
}
const fakeJob = answer => {
    const job = { starts: 0, start: async () => { job.starts += 1; if (answer instanceof Error) throw answer; return answer; } };
    return job;
};

test('the button is answered with a redirect to the plain list, and the check is started once', opts, async () => {
    const handler = await loadSettings();
    const job = fakeJob({ started: true, total: 12 });
    const w = world({ job });
    const res = await w.call(handler, { body: { action: 'check-links', resourceSearch: 'maths', resourceDepartment: '13', resourceVisibility: 'all', resourcePage: '1', resourceSort: 'category' } });
    assert.equal(res.code, 303, 'a redirect after a form (the browser then asks for the list with GET, and a refresh asks for the list again)');
    assert.equal(res.out, '/team/admin/links?resourceSearch=maths&resourceDepartment=13&resourceSort=category&done=check-started');
    assert.equal(job.starts, 1);
    assert.equal(w.events.length, 1, 'the start is written to the audit log once');
    assert.equal(w.events[0].eventType, 'link_check_started');
    assert.equal(w.events[0].actor, 'boss');
});

test('already running, nothing to check, a job that fails, and no job: each gets its own note, none of them draws a page', opts, async () => {
    const handler = await loadSettings();
    const cases = [
        [{ started: false }, 'check-running'],
        [{ started: true, total: 0 }, 'check-empty'],
        [new Error('database down'), 'check-unavailable'],
        [undefined, 'check-unavailable']
    ];
    const quiet = console.error; console.error = () => {};
    try {
        for (const [answer, word] of cases) {
            const w = world({ job: answer === undefined ? undefined : fakeJob(answer) });
            const res = await w.call(handler, { body: { action: 'check-links' } });
            assert.equal(res.code, 303, word);
            assert.equal(res.out, `/team/admin/links?done=${word}`, word);
            assert.equal(w.events.length, 0, 'nothing began, so nothing is written to the audit log: ' + word);
        }
    } finally { console.error = quiet; }
});

test('whatever section the form was sent to, the answer is the Resource links list', opts, async () => {
    const handler = await loadSettings();
    const w = world({ job: fakeJob({ started: true, total: 2 }) });
    const res = await w.call(handler, { action: 'categories', body: { action: 'check-links' } });
    assert.equal(res.out, '/team/admin/links?done=check-started');
});

test('someone who is not signed in as admin starts nothing', opts, async () => {
    const handler = await loadSettings();
    const job = fakeJob({ started: true, total: 2 });
    const w = world({ job });
    const res = await w.call(handler, { body: { action: 'check-links' }, cookie: '' });
    assert.equal(res.code, 302);
    assert.equal(res.out, '/team/admin/login');
    assert.equal(job.starts, 0);
});

test('the route and the page keep the rule: no reload, a redirect, and the audit entry is written before it', async () => {
    const { readFileSync } = await import('node:fs');
    const route = readFileSync(new URL('../pages/team/admin/settings.jsx', import.meta.url), 'utf8');
    const branch = route.slice(route.indexOf("action === 'check-links'"), route.indexOf("action === 'toggle-resource'"));
    assert.ok(branch.indexOf('recordAdminAudit') > 0 && branch.indexOf('recordAdminAudit') < branch.indexOf('res.redirect(303'), 'the entry is written, then the redirect');
    assert.doesNotMatch(branch, /\[message, messageType\] = result\.started/, 'the old answer (the list as the answer to the form) is gone');
    const pageSource = readFileSync(new URL('../lib/admin-links-page.js', import.meta.url), 'utf8');
    assert.doesNotMatch(pageSource.slice(pageSource.indexOf('const checkScript')), /location\.reload\(\)/);
});
