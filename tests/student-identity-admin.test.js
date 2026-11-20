// The admin corrects a student's username / university e-mail (never the password).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runIdentityAction, identityForm, IDENTITY_ACTION } from '../lib/student-identity-admin.js';

const fake = (result = { status: 'ok', username: 'new.name', nameChanged: true, emailChanged: false }) => {
    const calls = [], events = [], moved = [];
    return { calls, events, moved,
        store: { updateStudentIdentity: async (...a) => { calls.push(a); return result; }, recordSecurityEvent: async e => { events.push(e); } },
        support: { renameStudent: async (...a) => { moved.push(a); } } };
};

test('a new username is saved, the chats follow, the audit row names no password', async () => {
    const f = fake();
    const out = await runIdentityAction(f.store, f.support, { username: 'Old.Name', newUsername: ' New.Name ', newEmail: '' }, 'admin');
    assert.equal(out.messageType, 'success');
    assert.deepEqual(f.calls, [['old.name', { username: 'new.name', email: undefined }]]);
    assert.deepEqual(f.moved, [['old.name', 'new.name']]);
    assert.equal(f.events[0].eventType, 'student_identity_changed');
    assert.doesNotMatch(JSON.stringify(f.events), /password/i);
});

test('blank means keep; an e-mail is lower-cased; bad input never reaches the store', async () => {
    const f = fake({ status: 'ok', username: 'a.b', nameChanged: false, emailChanged: true });
    await runIdentityAction(f.store, null, { username: 'a.b', newUsername: '', newEmail: ' Me@Uni.LK ' }, 'admin');
    assert.deepEqual(f.calls[0], ['a.b', { username: undefined, email: 'me@uni.lk' }]);
    for (const body of [{ username: 'a b', newUsername: 'ok.name' }, { username: 'a.b', newUsername: 'x' }, { username: 'a.b', newUsername: 'has space' },
        { username: 'a.b', newEmail: 'nope' }, { username: ['a.b'], newUsername: 'okay' }, undefined]) {
        const g = fake();
        assert.equal((await runIdentityAction(g.store, g.support, body, 'admin')).messageType, 'error', JSON.stringify(body));
        assert.equal(g.calls.length, 0);
    }
});

test('taken, missing and failing saves give one plain sentence', async () => {
    for (const [status, re] of [['username_taken', /username/], ['email_taken', /e-mail/], ['missing', /not be found/]]) {
        const f = fake({ status });
        const out = await runIdentityAction(f.store, f.support, { username: 'a.b', newUsername: 'c.d' }, 'x');
        assert.equal(out.messageType, 'error'); assert.match(out.message, re); assert.equal(f.moved.length, 0);
    }
    const old = console.error; console.error = () => {};
    try {
        const out = await runIdentityAction({ updateStudentIdentity: async () => { throw new Error('secret'); } }, null, { username: 'a.b', newUsername: 'c.d' }, 'x');
        assert.doesNotMatch(out.message, /secret/);
    } finally { console.error = old; }
});

test('the row form escapes values, has no password field, and posts the action', () => {
    const html = identityForm({ username: 'a.b', university_email: 'x"@y.lk' }, '<input type="hidden" name="scope" value="all">');
    assert.ok(html.includes('value="x&quot;@y.lk"') && html.includes(`value="${IDENTITY_ACTION}"`));
    assert.doesNotMatch(html, /type="password"|name="password/);
});

test('the schema step makes every key that points at a student follow a username change, in both files', () => {
    for (const file of ['lib/platform-schema.js', 'supabase/schema.sql']) {
        const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
        assert.match(text, /ON UPDATE CASCADE/, file);
        assert.match(text, /confrelid = 'public\.portal_users'::regclass/, file);
    }
});
