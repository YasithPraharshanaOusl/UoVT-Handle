// Runs the support chat against a REAL MongoDB. Skipped unless MONGODB_TEST_URI is set, e.g.
//   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test
// It uses a throw-away database (ullms_test_<time>) and deletes it at the end.
import test from 'node:test';
import assert from 'node:assert/strict';

const uri = process.env.MONGODB_TEST_URI;
const skip = uri ? false : 'set MONGODB_TEST_URI to run the MongoDB support chat tests';

test('support chat on MongoDB', { skip }, async t => {
    process.env.MONGODB_CONNECTION_STRING = uri;
    process.env.MONGODB_DB_NAME = `ullms_test_${Date.now()}`;
    const { getMongoDb, closeMongo } = await import('../lib/mongo.js');
    const { createSupportStore, SEED_KB } = await import('../lib/support-store.js');
    const support = createSupportStore({}); // the chat never touches the Supabase store
    const db = await getMongoDb();
    t.after(async () => { await db.dropDatabase(); await closeMongo(); });

    await t.test('starting bot answers and indexes are created', async () => {
        const kb = await support.listKb();
        assert.equal(kb.length, SEED_KB.length);
        assert.deepEqual(kb.map(k => k.id).sort((a, b) => a - b), kb.map((_, i) => i + 1));
        assert.equal((await support.listKb({ onlyEnabled: true })).length, SEED_KB.length);
        const names = (await db.collection('support_messages').indexes()).map(i => i.name);
        assert.ok(names.includes('thread'));
    });

    let conv;
    await t.test('conversation + messages', async () => {
        conv = await support.createConversation({ studentUsername: 'kasun', category: 'account', startWithBot: true });
        assert.equal(conv.id, 1);
        assert.equal(conv.status, 'bot');
        assert.equal(conv.priority, 70);
        assert.equal(conv.guest_key, null);
        assert.equal((await support.getConversation(1)).student_username, 'kasun');
        assert.equal(await support.getConversation('x'), null);
        assert.equal((await support.findOpenConversation({ studentUsername: 'kasun' })).id, 1);
        assert.equal(await support.findOpenConversation({ studentUsername: 'nobody' }), null);
        assert.equal(await support.findOpenConversation({}), null);
        assert.equal(await support.countRecentConversations({ studentUsername: 'kasun' }), 1);

        const m1 = await support.addMessage(1, { senderType: 'student', senderName: 'kasun', body: '  no pastpaper  ' });
        assert.equal(m1.id, 1);
        assert.equal(m1.body, 'no pastpaper');
        assert.equal(m1.helpful, null);
        await support.addMessage(1, { senderType: 'staff', senderName: 'admin', body: 'okay wait for that', isInternal: true });
        await support.addMessage(1, { senderType: 'staff', senderName: 'admin', body: 'we are checking' });
        assert.equal(await support.addMessage(1, { senderType: 'student', body: '   ' }), null);

        const student = await support.listMessages(1);
        assert.deepEqual(student.map(m => m.body), ['no pastpaper', 'we are checking']); // internal note hidden
        const staff = await support.listMessages(1, { includeInternal: true });
        assert.equal(staff.length, 3);
        assert.deepEqual((await support.listMessages(1, { after: 2 })).map(m => m.id), [3]);
        assert.deepEqual((await support.listMessages(1, { includeInternal: true, limit: 2, latest: true })).map(m => m.id), [2, 3]); // newest messages, oldest first
        assert.equal((await support.getConversation(1)).subject, 'no pastpaper'); // first student message becomes the subject
    });

    await t.test('status, assignment and counters', async () => {
        const open = await support.setStatus(1, 'open', { assignTo: '$admin', firstResponse: true });
        assert.equal(open.status, 'open');
        assert.equal(open.assigned_staff, '$admin'); // stored literally, never evaluated
        assert.ok(open.first_response_at instanceof Date);
        assert.equal(open.closed_at, null);
        const firstResponse = open.first_response_at.getTime();
        const again = await support.setStatus(1, 'waiting_student', { firstResponse: true, priority: 99 });
        assert.equal(again.assigned_staff, '$admin'); // unchanged when assignTo is not given
        assert.equal(again.first_response_at.getTime(), firstResponse); // set only once
        assert.equal(again.priority, 99);
        await assert.rejects(() => support.setStatus(1, 'nonsense'), TypeError);
        assert.equal(await support.setStatus(999, 'open'), null);
        assert.equal(await support.assign(1, 'maya'), true);
        assert.equal(await support.assign(999, 'maya'), false);
        assert.equal((await support.setStatus(1, 'waiting_student', { assignTo: null })).assigned_staff, null); // a handoff to staff clears the owner
        assert.equal(await support.assign(1, 'maya'), true);
        assert.equal(await support.noteUnmatched(1), 1);
        assert.equal(await support.noteUnmatched(1), 2);
        assert.equal(await support.resetUnmatched(1), true);
        assert.equal(await support.resetUnmatched(999), false);
        assert.equal(await support.noteUnmatched(1), 1);
    });

    await t.test('guest chats, ownership and inbox filters', async () => {
        const guest = await support.createConversation({ guestKey: 'g-123', contactEmail: 'a@b.lk', subject: 'locked out' });
        assert.equal(guest.status, 'waiting_staff');
        assert.equal(guest.student_username, null);
        assert.equal((await support.findOpenConversation({ guestKey: 'g-123' })).id, guest.id);
        assert.equal(support.ownsConversation(guest, { guestKey: 'g-123' }), true);
        assert.equal(support.ownsConversation(guest, { guestKey: 'other' }), false);
        assert.equal(support.ownsConversation(await support.getConversation(1), { studentUsername: 'kasun' }), true);
        await support.addMessage(guest.id, { senderType: 'guest', body: 'please help' });

        const all = await support.listInbox({ filter: 'all' });
        assert.deepEqual(all.map(c => c.id).sort(), [1, guest.id].sort());
        const row = all.find(c => c.id === 1);
        assert.equal(row.last_message, 'we are checking'); // internal note never shown as last message
        assert.equal(all.find(c => c.id === guest.id).is_guest, true);
        assert.equal(row.is_guest, false);
        assert.deepEqual((await support.listInbox({ filter: 'mine', staffName: 'maya' })).map(c => c.id), [1]);
        assert.deepEqual(await support.listInbox({ filter: 'mine' }), []);
        assert.deepEqual((await support.listInbox({ filter: 'unassigned' })).map(c => c.id), [guest.id]);
        assert.deepEqual((await support.listInbox({ filter: 'waiting_student' })).map(c => c.id), [1]);
        assert.deepEqual(await support.listInbox({ filter: 'bot' }), []);
        assert.deepEqual(await support.listInbox({ filter: 'bogus' }), []);
        assert.deepEqual((await support.listInbox({ filter: 'all', search: 'KASUN' })).map(c => c.id), [1]);
        assert.deepEqual(await support.listInbox({ filter: 'all', search: '.*' }), []); // regex characters are escaped
    });

    await t.test('bot misses, knowledge base and rating', async () => {
        await support.recordMiss('How do I get Past Papers?!');
        await support.recordMiss('how do i get past papers');
        await support.recordMiss('x');
        const bot = await support.addMessage(1, { senderType: 'bot', body: 'Use the pin button', kbId: 6 });
        assert.equal(await support.rateMessage(1, bot.id, 1), true);
        assert.equal(await support.rateMessage(1, 1, 1), false); // only bot messages can be rated
        assert.equal(await support.rateMessage(2, bot.id, 1), false); // wrong conversation
        assert.equal(await support.rateMessage(1, bot.id, 1), false); // an answer is rated once: the same vote again is not counted twice
        assert.equal(await support.rateMessage(1, bot.id, -1), false); // and a second tap with another vote does not count either
        const kb = (await support.listKb()).find(k => k.id === 6);
        assert.equal(kb.helpful, 1);
        assert.equal(kb.unhelpful, 0);
        await support.bumpKb(6, 'hits');
        await support.bumpKb(6, 'not_a_field');
        assert.equal((await support.listKb()).find(k => k.id === 6).hits, 1);

        assert.equal(await support.saveKb({ title: 'New', keywords: 'a,b', answer: 'A', linkUrl: 'javascript:alert(1)' }), true);
        const added = (await support.listKb()).find(k => k.title === 'New');
        assert.equal(added.id, SEED_KB.length + 1);
        assert.equal(added.link_url, null); // unsafe links are dropped
        assert.equal(await support.saveKb({ id: added.id, title: 'New 2', keywords: 'a', answer: 'B', linkUrl: '/account/settings', enabled: false }), true);
        assert.equal((await support.listKb({ onlyEnabled: true })).some(k => k.id === added.id), false);
        assert.equal((await support.listKb()).find(k => k.id === added.id).link_url, '/account/settings');
        assert.equal(await support.saveKb({ id: 9999, title: 't', keywords: 'k', answer: 'a' }), false);
        assert.equal(await support.deleteKb(added.id), true);
        assert.equal(await support.deleteKb(added.id), false);
    });

    await t.test('canned replies', async () => {
        await support.saveCanned({ title: 'beta', body: 'B' });
        await support.saveCanned({ title: 'Alpha', body: 'A' });
        assert.deepEqual((await support.listCanned()).map(c => c.title), ['Alpha', 'beta']);
        const [first] = await support.listCanned();
        assert.equal(await support.saveCanned({ id: first.id, title: 'Alpha 2', body: 'A2' }), true);
        assert.equal(await support.deleteCanned(first.id), true);
        assert.equal(await support.deleteCanned(first.id), false);
    });

    await t.test('handoffs to admin', async () => {
        const id = await support.createHandoff({ conversationId: 1, title: 'Needs admin', body: 'details', createdBy: 'maya' });
        const open = await support.listHandoffs('open');
        assert.equal(open.length, 1);
        assert.equal(open[0].student_username, 'kasun');
        assert.equal(open[0].is_guest, false);
        const resolved = await support.resolveHandoff(id, 'done', 'admin');
        assert.deepEqual(resolved, { id, conversation_id: 1, title: 'Needs admin', created_by: 'maya' });
        assert.equal(await support.resolveHandoff(id, 'again', 'admin'), null);
        assert.equal((await support.listHandoffs('open')).length, 0);
        assert.equal((await support.listHandoffs('all'))[0].status, 'answered');

        const studentTicket = await support.createStudentEscalation({
            conversation: await support.getConversation(1),
            reason: 'The notes link still does not work.'
        });
        assert.equal(await support.countOpenAdminHandoffs(), 1);
        assert.equal(await support.createStudentEscalation({
            conversation: await support.getConversation(1),
            reason: 'Duplicate click should return the existing ticket.'
        }), studentTicket);
        assert.equal(await support.addHandoffMessage(studentTicket, {
            sender: 'admin', role: 'admin', body: 'I am checking the resource link.'
        }), true);
        const studentRequest = (await support.listHandoffs('open')).find(item => item.id === studentTicket);
        assert.equal(studentRequest.kind, 'student_to_support');
        assert.equal(studentRequest.student_username, 'kasun');
        assert.equal(studentRequest.escalation_reason, 'The notes link still does not work.');
        assert.equal(studentRequest.messages.at(-1).body, 'I am checking the resource link.');
        const detail = await support.getHandoff(studentTicket);
        assert.equal(detail.id, studentTicket);
        assert.equal(detail.student_username, 'kasun');
        assert.equal(detail.messages.at(-1).body, 'I am checking the resource link.');
        assert.equal(await support.getHandoff(9999), null);
        assert.deepEqual(await support.resolveHandoff(studentTicket, 'The link has been fixed.', 'admin'), {
            id: studentTicket,
            conversation_id: 1,
            title: 'no pastpaper',
            created_by: 'kasun'
        });
        const answeredDetail = await support.getHandoff(studentTicket);
        assert.equal(answeredDetail.status, 'answered');
        assert.ok(answeredDetail.messages.some(message => message.body === 'The link has been fixed.'));
    });

    await t.test('answered student escalations can reopen without violating the one-open rule', async () => {
        const chat = await support.createConversation({ studentUsername: 'reopen-test' });
        const first = await support.createStudentEscalation({ conversation: chat, reason: 'First request.' });
        assert.ok(await support.resolveHandoff(first, 'Handled.', 'admin'));
        assert.equal(await support.reopenHandoff(first), true);
        assert.equal((await support.listHandoffs('open')).some(item => item.id === first), true);
        assert.equal(await support.reopenHandoff(first), false, 'an already-open request cannot be reopened again');
        assert.ok(await support.resolveHandoff(first, 'Handled again.', 'admin'));

        const second = await support.createStudentEscalation({ conversation: chat, reason: 'Follow-up request.' });
        assert.notEqual(second, first);
        assert.equal(await support.reopenHandoff(first), false, 'an older answer cannot displace the newer open escalation');
        assert.equal((await support.listHandoffs('open')).filter(item => item.conversation_id === chat.id).length, 1);
        assert.ok(await support.resolveHandoff(second, 'Handled.', 'admin'));
    });

    await t.test('stats', async () => {
        const stats = await support.getStats();
        assert.equal(stats.waiting, 1); // the guest chat
        assert.equal(stats.active, 1); // conversation 1 is waiting_student, so only the guest chat counts
        assert.equal(stats.unassigned, 1);
        assert.equal(stats.open_guests, 1);
        assert.equal(stats.opened_7d, 2);
        assert.equal(stats.helpful, 1);
        assert.equal(stats.unhelpful, 0);
        assert.equal(stats.openHandoffs, 0);
        assert.deepEqual(stats.misses, [{ question: 'how do i get past papers', times: 2 }]);
        assert.ok(stats.oldest_wait_s >= 0);
        assert.ok(stats.avg_first_response_s >= 0);
    });

    await t.test('human support ratings require a closed, owned chat with a staff reply', async () => {
        const rated = await support.createConversation({ studentUsername: 'rated-user' });
        await support.addMessage(rated.id, { senderType: 'staff', senderName: 'maya', body: 'Here is the answer.' });
        await support.setStatus(rated.id, 'closed');
        assert.equal((await support.findLatestConversation({ studentUsername: 'rated-user' })).id, rated.id);
        assert.equal(await support.rateSupportConversation(rated.id, { studentUsername: 'someone-else' }, 5), false);
        assert.equal(await support.rateSupportConversation(rated.id, { studentUsername: 'rated-user' }, 0), false);
        assert.equal(await support.rateSupportConversation(rated.id, { studentUsername: 'rated-user' }, 5), true);
        assert.equal(await support.rateSupportConversation(rated.id, { studentUsername: 'rated-user' }, 4), false);

        const botOnly = await support.createConversation({ studentUsername: 'bot-only', startWithBot: true });
        await support.addMessage(botOnly.id, { senderType: 'bot', body: 'Try the help page.' });
        await support.setStatus(botOnly.id, 'closed');
        assert.equal(await support.rateSupportConversation(botOnly.id, { studentUsername: 'bot-only' }, 5), false);

        const stats = await support.getStats();
        assert.equal(stats.support_rating_average, 5);
        assert.equal(stats.support_rating_count, 1);
    });

    await t.test('old chats are purged with their messages', async () => {
        const old = await support.createConversation({ studentUsername: 'old', startWithBot: false });
        await support.addMessage(old.id, { senderType: 'student', body: 'hello' });
        const handoff = await support.createHandoff({ conversationId: old.id, title: 't', body: 'b', createdBy: 'x' });
        await support.setStatus(old.id, 'closed');
        await db.collection('support_conversations').updateOne({ _id: old.id }, { $set: { closed_at: new Date(Date.now() - 61 * 86400 * 1000) } });
        await support.purgeOld();
        assert.equal(await support.getConversation(old.id), null);
        assert.equal(await db.collection('support_messages').countDocuments({ conversation_id: old.id }), 0);
        assert.equal((await support.listHandoffs('all')).find(h => h.id === handoff).student_username, null);
        assert.ok(await support.getConversation(1)); // recent chats stay
    });
});
