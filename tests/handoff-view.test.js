// Tests for the pure rules behind the admin Support requests list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    waiting, durationText, summarize, countLabel, filterRequests, sortRequests, defaultSort, categoryOptions,
    neighbours, csvRows, CSV_COLUMNS, describeFilters, sourceOf, CLOSE_REASONS
} from '../lib/handoff-view.js';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const hoursAgo = hours => new Date(NOW - hours * 3600000).toISOString();
const request = (id, overrides = {}) => ({
    id, kind: 'student_to_support', status: 'open', title: `Request ${id}`, body: 'Please help', created_at: hoursAgo(1),
    student_username: 'kasun', category: 'login', contact_email: null, created_by: 'kasun', messages: [], ...overrides
});

test('waiting badges split fresh, warning and overdue requests at 24 and 72 hours', () => {
    assert.equal(waiting(hoursAgo(0.2), NOW).level, 'fresh');
    assert.equal(waiting(hoursAgo(23), NOW).level, 'fresh');
    assert.equal(waiting(hoursAgo(24), NOW).level, 'warn');
    assert.equal(waiting(hoursAgo(71), NOW).level, 'warn');
    assert.equal(waiting(hoursAgo(72), NOW).level, 'bad');
    assert.equal(waiting(hoursAgo(5), NOW).label, 'Waiting 5 h');
    assert.equal(waiting(hoursAgo(100), NOW).label, 'Waiting 4 days');
    assert.equal(waiting('not a date', NOW).label, '');
    assert.equal(durationText(0.4), '< 1 h');
});

test('summary counts open sources, answered items, overdue items, and caps', () => {
    const open = [
        request(1, { created_at: hoursAgo(2) }),
        request(2, { kind: 'support_to_admin', created_at: hoursAgo(30) }),
        request(3, { created_at: hoursAgo(80) })
    ];
    const stats = summarize(open, [request(9, { status: 'answered' })], NOW);
    assert.deepEqual(
        [stats.open, stats.answered, stats.all, stats.openFromStudents, stats.openFromSupport, stats.overdue, Math.floor(stats.oldestOpenHours)],
        [3, 1, 4, 2, 1, 2, 80]
    );
    assert.equal(stats.capped, false);
    assert.equal(summarize(Array.from({ length: 100 }, (_, i) => request(i + 1)), [], NOW).capped, true);
    assert.equal(summarize([], [], NOW).oldestOpenHours, 0);
    assert.equal(countLabel(100), '100+');
    assert.equal(countLabel(7), '7');
});

test('filters source and category, and searches request/message/student fields case-insensitively', () => {
    const rows = [
        request(1, { title: 'Cannot sign in', student_username: 'nimali' }),
        request(2, { kind: 'support_to_admin', title: 'Refund policy?', created_by: 'maya', student_username: null, category: 'other' }),
        request(3, { title: 'Broken link', contact_email: 'ruwan@example.com', category: 'resources', resolution: 'Fixed the Drive link.' }),
        request(4, { messages: [{ sender: 'Support agent', body: 'Please retry the password reset.' }] })
    ];
    assert.deepEqual(filterRequests(rows, { source: 'student' }).map(row => row.id), [1, 3, 4]);
    assert.deepEqual(filterRequests(rows, { source: 'support' }).map(row => row.id), [2]);
    assert.deepEqual(filterRequests(rows, { category: 'RESOURCES' }).map(row => row.id), [3]);
    assert.deepEqual(filterRequests(rows, { q: 'NIMALI' }).map(row => row.id), [1]);
    assert.deepEqual(filterRequests(rows, { q: 'ruwan@' }).map(row => row.id), [3]);
    assert.deepEqual(filterRequests(rows, { q: 'drive link' }).map(row => row.id), [3]);
    assert.deepEqual(filterRequests(rows, { q: 'maya' }).map(row => row.id), [2]);
    assert.deepEqual(filterRequests(rows, { q: 'retry the password' }).map(row => row.id), [4]);
    assert.deepEqual(filterRequests(rows, { q: 'nothing like this' }), []);
    assert.equal(filterRequests(rows, {}).length, 4);
    assert.deepEqual(filterRequests([request(5, { category: null })], { category: 'other' }).map(row => row.id), [5]);
});

test('sort uses oldest wait by default for open requests and never mutates the source list', () => {
    const rows = [request(1, { created_at: hoursAgo(1) }), request(2, { created_at: hoursAgo(50) }), request(3, { created_at: hoursAgo(10) })];
    assert.deepEqual(sortRequests(rows, 'oldest').map(row => row.id), [2, 3, 1]);
    assert.deepEqual(sortRequests(rows, 'newest').map(row => row.id), [1, 3, 2]);
    assert.deepEqual(rows.map(row => row.id), [1, 2, 3]);
    assert.equal(defaultSort('open'), 'oldest');
    assert.equal(defaultSort('answered'), 'newest');
    assert.equal(defaultSort('all'), 'newest');
});

test('request navigation and category list are deterministic', () => {
    const rows = [request(5, { category: 'Login' }), request(6, { category: 'login' }), request(7, { category: null })];
    assert.deepEqual(neighbours(rows, 5), { prev: null, next: 6 });
    assert.deepEqual(neighbours(rows, 6), { prev: 5, next: 7 });
    assert.deepEqual(neighbours(rows, 7), { prev: 6, next: null });
    assert.deepEqual(neighbours(rows, 99), { prev: null, next: null });
    assert.deepEqual(categoryOptions(rows), ['login', 'other']);
});

test('CSV rows match export columns and describe source and resolution metadata', () => {
    const rows = csvRows([
        request(1, { messages: [{}, {}], resolved_by: 'boss', resolved_at: hoursAgo(1), resolution: 'Done', status: 'answered' }),
        request(2, { kind: 'support_to_admin', created_at: 'invalid' })
    ]);
    assert.equal(rows.length, 2);
    for (const row of rows) assert.deepEqual(Object.keys(row), [...CSV_COLUMNS]);
    assert.equal(rows[0].messages, 2);
    assert.equal(rows[0].source, 'student');
    assert.equal(rows[1].source, 'support team');
    assert.equal(rows[0].answer, 'Done');
    assert.match(rows[0].answered_at, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(rows[1].opened_at, '');
    assert.equal(rows[1].answered_by, '');
});

test('filter descriptions and close reasons are fixed, auditable values', () => {
    assert.equal(describeFilters({ status: 'open' }), 'open');
    assert.equal(describeFilters({ status: 'all', source: 'student', category: 'login', q: 'x' }), 'all, from students, category login, search "x"');
    assert.equal(sourceOf({ kind: 'student_to_support' }), 'student');
    assert.equal(sourceOf({ kind: 'support_to_admin' }), 'support');
    assert.deepEqual(Object.keys(CLOSE_REASONS), ['duplicate', 'spam', 'elsewhere', 'none']);
    for (const value of Object.values(CLOSE_REASONS)) assert.match(value, /^Closed: .+\.$/);
});
