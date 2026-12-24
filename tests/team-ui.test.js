import test from 'node:test';
import assert from 'node:assert/strict';
import { Page, Notice, Flash, Bubble, ActionForm, parseRest, ago, duration, Time } from '../component/team-ui.js';

test('Page escapes the title and hides the menu when nobody is signed in', () => {
    const html = Page({ title: '<script>x</script>', body: '<p>hi</p>' });
    assert.ok(!html.includes('<script>x</script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('admin-topnav'));
});

test('Page shows the staff menu, and the Staff link only for admins', () => {
    const support = Page({ title: 'T', staff: { name: 'Nimal', role: 'support' }, active: 'inbox', body: '' });
    const admin = Page({ title: 'T', staff: { name: 'boss', role: 'admin' }, active: 'staff', body: '' });
    assert.ok(support.includes('Escalations') && !support.includes('/team/support/staff'));
    assert.ok(admin.includes('/team/support/staff') && admin.includes('aria-current="page"'));
});

test('Team Chat shortcut follows support permissions, approval, and credential readiness', () => {
    const page = (staff) => Page({ title: 'T', staff: { name: 'Test', ...staff }, body: '' });
    assert.match(page({ role: 'admin' }), /href="\/team\/admin\/chat"/);
    assert.match(page({ role: 'support', approval: 'approved' }), /href="\/team\/support\/chat"/);
    assert.doesNotMatch(page({ role: 'support', approval: 'pending' }), /href="\/team\/support\/chat"/);
    assert.doesNotMatch(page({ role: 'support', approval: 'approved', mustChange: true }), /href="\/team\/support\/chat"/);
    assert.doesNotMatch(page({ role: 'admin', mustChange: true }), /href="\/team\/admin\/chat"/);
    assert.doesNotMatch(page({ role: 'developer', approval: 'approved' }), /href="\/team\/(?:admin|support)\/chat"/);
});

test('Flash and Notice escape messages', () => {
    assert.equal(Notice(''), '');
    assert.ok(Flash({ query: { ok: '<b>done</b>' } }).includes('&lt;b&gt;done'));
    assert.ok(Flash({ query: { err: 'bad' } }).includes('role="alert"'));
});

test('Bubble escapes message text and marks internal notes', () => {
    const html = Bubble({ id: 5, sender_type: 'staff', sender_name: 'N', body: '<img src=x onerror=1>', is_internal: true, created_at: '2020-01-01T00:00:00Z' });
    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('internal') && html.includes('Internal note'));
});

test('ActionForm builds a POST form with an optional confirm question', () => {
    const html = ActionForm({ action: '/x/1/delete', label: 'Delete', confirm: 'Sure?' });
    assert.ok(html.includes('method="POST"') && html.includes('data-confirm="Sure?"'));
});

test('parseRest separates numbers from words', () => {
    assert.deepEqual(parseRest(['kb', '5', 'delete']), { id: 5, words: ['kb', 'delete'] });
    assert.deepEqual(parseRest([]), { id: null, words: [] });
    assert.deepEqual(parseRest(['0', 'x']).id, null);
});

test('time helpers', () => {
    assert.equal(ago(new Date()), 'just now');
    assert.equal(duration(30), '30 s');
    assert.equal(duration(7200), '2.0 h');
    assert.ok(Time('2020-01-01T00:00:00Z').includes('data-at'));
});
