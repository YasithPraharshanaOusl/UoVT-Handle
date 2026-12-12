// Tests for CTL-07: support escalations answered inside Admin panel without linking out to /team/support/*.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ADMIN_LINKS } from '../lib/admin-ui.js';
import { filterRequests, summarize } from '../lib/handoff-view.js';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('CTL-07: admin nav Support requests opens /team/admin/handoffs, never /team/support/*', () => {
    const link = ADMIN_LINKS.find(item => item.id === 'support');
    assert.ok(link);
    assert.equal(link.href, '/team/admin/handoffs');
    assert.ok(!ADMIN_LINKS.some(item => item.href.startsWith('/team/support')));
    assert.match(read('server.js'), /handoffs:\s*'team\/admin\/handoffs'/);
});

test('CTL-07: admin handoffs page guards with support.handoffs.review, answers inside admin, and has zero /team/support links', () => {
    const page = read('pages/team/admin/handoffs.jsx');
    assert.match(page, /adminMay\(req, store, 'support\.handoffs\.review'\)/);
    assert.ok(!page.includes('/team/support/'), 'admin is never sent into support UI');
    assert.match(page, /resolveHandoff/);
    assert.match(page, /addHandoffMessage/);
});

test('admin handoffs search matches request content and student identity', () => {
    const rows = [
        { title: 'Course access', body: 'Please help me log in', student_username: 'OUSL-123', status: 'open', messages: [] },
        { title: 'Password reset', body: 'Resolved already', student_username: 'alice', status: 'answered', messages: [] }
    ];
    assert.equal(filterRequests(rows, { q: 'ousl-123' }).length, 1);
    assert.equal(filterRequests(rows, { q: 'HELP ME LOG IN' }).length, 1);
    assert.equal(filterRequests(rows, { q: '' }).length, 2);
});

test('admin handoffs counts loaded request statuses and renders search-aware controls and empty states', () => {
    const counts = summarize([{ status: 'open' }, { status: 'open' }], [{ status: 'answered' }]);
    assert.deepEqual([counts.open, counts.answered, counts.all], [2, 1, 3]);
    const page = read('pages/team/admin/handoffs.jsx');
    assert.match(page, /Search support requests/);
    assert.match(page, /countLabel\(count/);
    assert.match(page, /new URLSearchParams/);
    assert.match(page, /No open support requests/);
    assert.match(page, /No support requests match/);
    assert.match(page, />Clear</);
});
