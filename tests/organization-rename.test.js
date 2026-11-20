// Renaming a university, faculty or department (admin pages): strict input, plain sentences, the audit row, the form in each row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runRenameAction, renameForm, RENAME_ACTION } from '../lib/organization-rename.js';

const fakeStore = (outcome = 'ok') => {
    const calls = [], events = [];
    return { calls, events, renameOrganization: async (...args) => { calls.push(args); return outcome; }, recordSecurityEvent: async event => { events.push(event); } };
};

test('a good name is saved, trimmed, and written to the audit trail', async () => {
    const store = fakeStore();
    const result = await runRenameAction(store, { kind: 'department', id: '7', name: '  Computer Science  ' }, 'admin');
    assert.equal(result.messageType, 'success');
    assert.deepEqual(store.calls, [['department', 7, 'Computer Science']]);
    assert.equal(store.events[0].eventType, 'organization_renamed');
});

test('bad input never reaches the store', async () => {
    for (const body of [{ kind: 'planet', id: '1', name: 'Mars' }, { kind: 'faculty', id: '0', name: 'Arts' }, { kind: 'faculty', id: '1e1', name: 'Arts' },
        { kind: 'faculty', id: '1', name: 'A' }, { kind: 'faculty', id: '1', name: '   ' }, { kind: '__proto__', id: '1', name: 'Arts' }, { kind: 'faculty', id: '1', name: ['Arts'] }, undefined]) {
        const store = fakeStore();
        const result = await runRenameAction(store, body, 'admin');
        assert.equal(result.messageType, 'error', JSON.stringify(body));
        assert.equal(store.calls.length, 0);
    }
});

test('duplicate, missing and failing saves give one plain sentence and no error text', async () => {
    assert.match((await runRenameAction(fakeStore('duplicate'), { kind: 'university', id: '2', name: 'Other' }, 'a')).message, /already uses this name/);
    assert.match((await runRenameAction(fakeStore('missing'), { kind: 'university', id: '2', name: 'Other' }, 'a')).message, /not found/);
    const broken = { renameOrganization: async () => { throw new Error('secret db detail'); } };
    const originalError = console.error; console.error = () => {};
    try {
        const result = await runRenameAction(broken, { kind: 'university', id: '2', name: 'Other' }, 'a');
        assert.equal(result.messageType, 'error');
        assert.doesNotMatch(result.message, /secret/);
    } finally { console.error = originalError; }
});

test('the row form escapes the name and posts to the page it is on', () => {
    const html = renameForm('faculty', { id: 5, name: 'Arts "&" <b>' }, '/team/admin/organization');
    assert.ok(html.includes('value="Arts &quot;&amp;&quot; &lt;b&gt;"'));
    assert.ok(html.includes(`value="${RENAME_ACTION}"`) && html.includes('action="/team/admin/organization"'));
});
