import test from 'node:test';
import assert from 'node:assert/strict';
import { matchKnowledgeBase, computePriority, cleanMessage, normalizeText, hashPassword, verifyPassword, SEED_KB } from '../lib/support-store.js';

const kb = SEED_KB.map(([title, keywords, answer], id) => ({ id, title, keywords, answer, enabled: true }));

test('bot finds answers in English, Singlish and Sinhala', () => {
    assert.equal(matchKnowledgeBase('I forgot password', kb).title, 'Forgot password');
    assert.equal(matchKnowledgeBase('mama password eka mathaka naha', kb).title, 'Forgot password');
    assert.equal(matchKnowledgeBase('මුරපදය අමතක වුණා', kb).title, 'Forgot password');
    assert.equal(matchKnowledgeBase('my account is locked', kb).title, 'Account locked');
});

test('bot returns nothing for unrelated or empty text and skips disabled answers', () => {
    assert.equal(matchKnowledgeBase('zzzz qqq', kb), null);
    assert.equal(matchKnowledgeBase('', kb), null);
    assert.equal(matchKnowledgeBase('forgot password', kb.map(e => ({ ...e, enabled: false }))), null);
});

test('students are ranked above guests, account problems and repeat contacts rise', () => {
    assert.ok(computePriority({ isStudent: true, category: 'other' }) > computePriority({ isStudent: false, category: 'other' }));
    assert.ok(computePriority({ isStudent: false, category: 'account' }) > computePriority({ isStudent: false, category: 'other' }));
    assert.ok(computePriority({ isStudent: true, category: 'other', repeatContact: true }) > computePriority({ isStudent: true, category: 'other' }));
});

test('messages are trimmed, stripped of control characters and capped', () => {
    assert.equal(cleanMessage('  hi\u0000 there  '), 'hi there');
    assert.equal(cleanMessage('x'.repeat(5000)).length, 1000);
    assert.equal(normalizeText('  Hello,   WORLD! '), 'hello world');
});

test('staff passwords are salted and verified in constant time', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    assert.notEqual(a.hash, b.hash);
    assert.equal(await verifyPassword('correct horse battery', a.salt, a.hash), true);
    assert.equal(await verifyPassword('wrong', a.salt, a.hash), false);
    assert.equal(await verifyPassword('x', a.salt, 'not-hex'), false);
});

test('support account limit defaults to 5 and stays between 1 and 50', async () => {
    const { normalizeStaffLimit, DEFAULT_STAFF_LIMIT } = await import('../lib/support-store.js');
    assert.equal(DEFAULT_STAFF_LIMIT, 5);
    assert.equal(normalizeStaffLimit(undefined), 5);
    assert.equal(normalizeStaffLimit('abc'), 5);
    assert.equal(normalizeStaffLimit('7'), 7);
    assert.equal(normalizeStaffLimit(0), 1);
    assert.equal(normalizeStaffLimit(999), 50);
    assert.equal(normalizeStaffLimit(2.5), 5);
});
