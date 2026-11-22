import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RepresentativeScreens } from '../component/rep-ui.js';
import { buildRepresentativeUpdates, bellCountLabel, MAX_UPDATES } from '../lib/representative-updates.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const lines = file => read(file).split('\n').length;

const at = (hoursAgo) => new Date(Date.UTC(2026, 10, 22, 12) - hoursAgo * 3600e3);
const sub = (id, status, hoursAgo, extra = {}) => ({ id, title: `Link ${id}`, status, reviewed_at: at(hoursAgo), resent_at: null, ...extra });

test('R-08: the bell lists updates newest first and counts the unread ones', () => {
    const result = buildRepresentativeUpdates({
        submissions: [sub(1, 'approved', 5), sub(2, 'rejected', 2), sub(3, 'pending', 1, { reviewed_at: null })],
        messages: [{ id: 9, sender_role: 'admin', body: 'Hello there', created_at: at(3) }],
        unreadMessages: 1, readAt: null
    });
    assert.deepEqual(result.items.map(item => item.kind), ['rejected', 'message', 'approved'], 'newest first; a pending link is not an update');
    assert.equal(result.unreadCount, 3);
    assert.ok(result.items.every(item => item.unread));
    assert.equal(result.items[0].filter, 'rejected');
    assert.equal(result.items[1].view, 'chat');
});

test('R-08: "Mark all read" is a time; only newer updates are unread afterwards', () => {
    const result = buildRepresentativeUpdates({
        submissions: [sub(1, 'approved', 5), sub(2, 'rejected', 1)],
        messages: [], readAt: at(3)
    });
    assert.deepEqual(result.items.map(item => [item.kind, item.unread]), [['rejected', true], ['approved', false]]);
    assert.equal(result.unreadCount, 1);
    assert.equal(buildRepresentativeUpdates({ submissions: [sub(1, 'approved', 5)], readAt: at(0) }).unreadCount, 0);
});

test('R-08: a link that was sent again is out of the bell, and a message the chat already showed is read', () => {
    const result = buildRepresentativeUpdates({
        submissions: [sub(1, 'rejected', 2, { resent_at: at(1) })],
        messages: [{ id: 4, sender_role: 'admin', body: 'Seen', created_at: at(1) }],
        unreadMessages: 0, readAt: null
    });
    assert.deepEqual(result.items.map(item => item.kind), ['message']);
    assert.equal(result.items[0].unread, false);
    assert.equal(result.unreadCount, 0);
    const several = buildRepresentativeUpdates({ messages: [{ id: 1, sender_role: 'admin', body: 'a', created_at: at(1) }], unreadMessages: 3 });
    assert.match(several.items[0].title, /^3 new messages/);
});

test('R-08: only admin messages count, the list is capped, and the count label never overflows the bell', () => {
    const many = Array.from({ length: 14 }, (_, index) => sub(index + 1, 'approved', index + 1));
    const result = buildRepresentativeUpdates({ submissions: many, messages: [{ id: 1, sender_role: 'representative', body: 'mine', created_at: at(0) }] });
    assert.equal(result.items.length, MAX_UPDATES);
    assert.equal(result.unreadCount, 14, 'the count covers every unread update, not only the listed ones');
    assert.ok(result.items.every(item => item.kind !== 'message'));
    assert.equal(bellCountLabel(0), '0');
    assert.equal(bellCountLabel(9), '9');
    assert.equal(bellCountLabel(12), '9+');
});

test('R-08: the account keeps the read time, and the API and registry know about it', () => {
    for (const schema of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        assert.match(read(schema), /updates_read_at TIMESTAMPTZ/, `${schema} has the column`);
        assert.match(read(schema), /resent_at TIMESTAMPTZ/, `${schema} has resent_at`);
    }
    assert.match(read('api/representative.js'), /app\.post\('\/api\/representative\/updates\/read'/);
    assert.match(read('api/registry.js'), /path: '\/api\/representative\/updates\/read'/);
    assert.match(read('lib/representative-store.js'), /SET updates_read_at = NOW\(\)/);
    const layout = read('pages/team/representative/layout.jsx');
    assert.match(layout, /buildRepresentativeUpdates/);
    assert.match(layout, /data-bell-read/);
    assert.match(layout, /data-bell-count/);
    assert.doesNotMatch(layout, /<i><\/i>/, 'the unexplained dot is gone');
});

test('R-06: the third tab lists every submission and can send a rejected one again', () => {
    const html = RepresentativeScreens({
        rep: { status: 'approved', name: 'Riya', department: 'BST', degreeCourse: 'BTech' }, request: { status: 'approved' },
        categories: [{ slug: 'lectureVideo', label: 'Lecture videos' }], degreeCourses: [],
        submissions: [{ id: 1, title: 'Old link', status: 'rejected', admin_note: 'Please open it to everyone', created_at: new Date(), resent_at: null }]
    });
    assert.match(html, /data-send-mode="mine"/);
    assert.match(html, /data-mine-list/);
    assert.match(html, /data-mine-more/);
    assert.match(html, /data-resend/);
    assert.match(html, /data-mine-filter="rejected"/);
    const script = read('pages/js/representative.js');
    assert.match(script, /rep:send-again/);
    assert.match(script, /body\.resendOf = Number\(form\.dataset\.resendOf\)/);
    const list = read('pages/js/representative-submissions.js');
    assert.match(list, /\/api\/representative\/submissions\?/);
    assert.match(list, /textContent/, 'rows are built with textContent, never innerHTML');
    assert.doesNotMatch(list, /innerHTML/);
    assert.match(read('pages/team/representative/layout.jsx'), /representative-submissions\.js/);
    assert.match(read('api/registry.js'), /path: '\/api\/representative\/submissions'/);
});

test('R-07: the admin chat no longer shows controls that do nothing', () => {
    const html = RepresentativeScreens({ rep: { status: 'approved', name: 'Riya', department: 'BST' }, request: { status: 'approved' }, categories: [], degreeCourses: [], submissions: [], messages: [] });
    assert.doesNotMatch(html, /rep-reactions|rep-chat-list|rep-chat-preview/);
    assert.doesNotMatch(html, /•••/);
    assert.doesNotMatch(read('pages/js/representative.js'), /rep-reactions|reaction/i);
    assert.doesNotMatch(read('pages/css/representative.css'), /rep-reactions|rep-chat-list|rep-chat-preview/);
});

test('R-09: choosing a screen moves focus to its heading, announces it, and keeps the title in step', () => {
    const script = read('pages/js/representative.js');
    assert.match(script, /announceScreen/);
    assert.match(script, /heading\.focus\(\{ preventScroll: true \}\)/);
    assert.match(script, /document\.title = /);
    assert.match(script, /\{ scroll = true, focus = scroll \}/, 'a screen opened by a link or reload keeps focus where it is');
    assert.match(read('pages/team/representative/layout.jsx'), /data-screen-announce/);
});

test('R-10: sign-in, sign-up and request access share one token-only stylesheet and representative.css stays small', () => {
    const auth = read('pages/css/representative-auth.css');
    assert.equal((auth.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) || []).length, 0, 'no raw colour');
    assert.match(read('pages/team/representative/login.jsx'), /representative-auth\.css/);
    assert.match(read('pages/team/representative/layout.jsx'), /representative-auth\.css/);
    assert.ok(lines('pages/css/representative.css') <= 850, 'representative.css stays within its 850-line budget');
    const old = read('pages/css/representative.css');
    assert.doesNotMatch(old, /\.rep-auth-card|\.rep-access-card|\.rep-auth-story|rep-quote|rep-calendar/, 'those rules moved to representative-auth.css or were dead');
    assert.match(auth, /aside\.rep-auth-story/, 'the story is not painted like a sidebar');
    assert.match(read('pages/team/representative/login.jsx'), /class="rep-button primary"/);
});
