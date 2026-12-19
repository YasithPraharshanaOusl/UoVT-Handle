// Tests for: the support chat kept in the main database (SUPPORT_CHAT_DB=database), on REAL servers: MariaDB / MySQL and PostgreSQL.
// It is the same set of checks as tests/support-mongo.test.js (which runs the chat on a real MongoDB), so the two backends are held to the same answers.
// Skipped unless ULLMS_TEST_SERVERS is set (see tests/real-database.test.js and database/README.md, "Tests"). Each server gets a throwaway database.
//   ULLMS_TEST_SERVERS="mysql://ullms:pw@127.0.0.1:3306/,postgresql://postgres:pw@127.0.0.1:5432/" npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { testServers, withTemporaryDatabase } from './helpers/temporary-database.js';
import { SEED_KB } from '../lib/support-chat-seed.js';

const servers = testServers();
const skip = servers.length ? false : 'set ULLMS_TEST_SERVERS (a MySQL / MariaDB and / or PostgreSQL server URL) to run the support chat database tests';

async function withSupport(serverUrl, work) {
    return withTemporaryDatabase(serverUrl, async info => {
        const { createPortalStore } = await import('../lib/portal-store.js');
        const { createSupportStore } = await import('../lib/support-store.js');
        const store = createPortalStore();
        const support = createSupportStore(store, { env: { SUPPORT_CHAT_DB: 'database' } });
        const sql = async (text, params) => (await store.getPool().query(text, params)).rows;
        try { await work({ support, store, sql, ...info }); } finally { await store.close(); }
    });
}

for (const serverUrl of servers) {
    const label = `${/^[a-z]+/i.exec(serverUrl)[0]} ${new URL(serverUrl).host}`;

    test(`support chat in the database on ${label}`, { skip }, async t => withSupport(serverUrl, async ({ support, sql }) => {
        assert.equal(support.kind, 'database');

        await t.test('starting bot answers are put in once', async () => {
            const kb = await support.listKb();
            assert.equal(kb.length, SEED_KB.length);
            assert.deepEqual(kb.map(k => k.id).sort((a, b) => a - b), kb.map((_, i) => i + 1));
            assert.equal(typeof kb[0].id, 'number');
            assert.equal(kb[0].enabled, true);
            assert.equal((await support.listKb({ onlyEnabled: true })).length, SEED_KB.length);
        });

        let conv;
        await t.test('conversation + messages', async () => {
            conv = await support.createConversation({ studentUsername: 'kasun', category: 'account', startWithBot: true });
            assert.equal(conv.id, 1);
            assert.equal(conv.status, 'bot');
            assert.equal(conv.priority, 70);
            assert.equal(conv.guest_key, null);
            assert.ok(conv.created_at instanceof Date);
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
            assert.equal(m1.is_internal, false);
            await support.addMessage(1, { senderType: 'staff', senderName: 'admin', body: 'okay wait for that', isInternal: true });
            await support.addMessage(1, { senderType: 'staff', senderName: 'admin', body: 'we are checking' });
            assert.equal(await support.addMessage(1, { senderType: 'student', body: '   ' }), null);

            const student = await support.listMessages(1);
            assert.deepEqual(student.map(m => m.body), ['no pastpaper', 'we are checking']); // internal note hidden
            assert.equal((await support.listMessages(1, { includeInternal: true })).length, 3);
            assert.deepEqual((await support.listMessages(1, { after: 2 })).map(m => m.id), [3]);
            assert.deepEqual((await support.listMessages(1, { includeInternal: true, limit: 2, latest: true })).map(m => m.id), [2, 3]); // newest messages, oldest first
            const after = await support.getConversation(1);
            assert.equal(after.subject, 'no pastpaper'); // the first student message becomes the subject
            assert.equal(after.last_message_id, 3); // the internal note (id 2) does not count, the public reply (id 3) does
        });

        await t.test('the light poll', async () => {
            const owner = { studentUsername: 'kasun' };
            const first = await support.pollChanges(owner, {});
            assert.equal(first.unchanged, false);
            assert.equal(first.conversation.id, 1);
            assert.equal(first.messages.length, 2);
            const same = await support.pollChanges(owner, { conversationId: 1, after: 3, status: 'bot', rated: false });
            assert.deepEqual(same, { unchanged: true });
            const news = await support.pollChanges(owner, { conversationId: 1, after: 1, status: 'bot', rated: false });
            assert.equal(news.unchanged, false);
            assert.deepEqual(news.messages.map(m => m.id), [3]);
            assert.deepEqual(await support.pollChanges({}, {}), { unchanged: true });
            assert.deepEqual(await support.pollChanges({ studentUsername: 'nobody' }, { conversationId: 5 }), { unchanged: false, conversation: null, messages: [] });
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
            assert.equal(row.last_message, 'we are checking'); // an internal note is never shown as the last message
            assert.equal(all.find(c => c.id === guest.id).is_guest, true);
            assert.equal(row.is_guest, false);
            assert.deepEqual((await support.listInbox({ filter: 'mine', staffName: 'maya' })).map(c => c.id), [1]);
            assert.deepEqual(await support.listInbox({ filter: 'mine' }), []);
            assert.deepEqual((await support.listInbox({ filter: 'unassigned' })).map(c => c.id), [guest.id]);
            assert.deepEqual((await support.listInbox({ filter: 'waiting_student' })).map(c => c.id), [1]);
            assert.deepEqual(await support.listInbox({ filter: 'bot' }), []);
            assert.deepEqual(await support.listInbox({ filter: 'bogus' }), []);
            assert.deepEqual((await support.listInbox({ filter: 'all', search: 'KASUN' })).map(c => c.id), [1]);
            assert.deepEqual(await support.listInbox({ filter: 'all', search: '%' }), []); // LIKE characters are plain text
            assert.deepEqual(await support.listInbox({ filter: 'all', search: '.*' }), []);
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

            const studentTicket = await support.createStudentEscalation({ conversation: await support.getConversation(1), reason: 'The notes link still does not work.' });
            assert.equal(await support.countOpenAdminHandoffs(), 1);
            assert.equal(await support.createStudentEscalation({ conversation: await support.getConversation(1), reason: 'Duplicate click should return the existing ticket.' }), studentTicket);
            assert.equal(await support.addHandoffMessage(studentTicket, { sender: 'admin', role: 'admin', body: 'I am checking the resource link.' }), true);
            assert.equal(await support.addHandoffMessage(9999, { sender: 'admin', role: 'admin', body: 'nobody there' }), false);
            assert.equal(await support.addHandoffMessage(studentTicket, { sender: 'admin', role: 'nobody', body: 'bad role' }), false);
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
            assert.deepEqual(await support.resolveHandoff(studentTicket, 'The link has been fixed.', 'admin'), { id: studentTicket, conversation_id: 1, title: 'no pastpaper', created_by: 'kasun' });
            assert.equal(await support.addHandoffMessage(studentTicket, { sender: 'admin', role: 'admin', body: 'too late' }), false); // a finished escalation takes no more replies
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

        await t.test('only one open escalation per chat, even when two arrive together', async () => {
            const chat = await support.createConversation({ studentUsername: 'twice' });
            const [a, b] = await Promise.all([
                support.createStudentEscalation({ conversation: chat, reason: 'one' }),
                support.createStudentEscalation({ conversation: chat, reason: 'two' })
            ]);
            assert.equal(a, b);
            assert.equal((await support.listHandoffs('open')).filter(item => item.conversation_id === chat.id).length, 1);
        });

        await t.test('stats', async () => {
            const stats = await support.getStats();
            assert.equal(stats.helpful, 1);
            assert.equal(stats.unhelpful, 0);
            assert.equal(stats.openHandoffs, 1); // the escalation of the chat "twice"
            assert.deepEqual(stats.misses, [{ question: 'how do i get past papers', times: 2 }]);
            assert.equal(stats.waiting, 3); // the guest chat, "reopen-test" and "twice"
            assert.equal(stats.active, 3); // chat 1 is waiting_student, so it does not count
            assert.equal(stats.unassigned, 3);
            assert.equal(stats.open_guests, 1);
            assert.equal(stats.opened_7d, 4); // the four chats of this test
            assert.ok(stats.oldest_wait_s >= 0);
            assert.ok(stats.avg_first_response_s >= 0);
            assert.equal(stats.support_rating_average, null);
        });

        await t.test('spam guard keeps its state between messages', async () => {
            const first = await support.checkSpam('student:kasun', 'hello there', { isStudent: true });
            assert.equal(first.allowed, true);
            const quick = await support.checkSpam('student:kasun', 'hello again', { isStudent: true });
            assert.equal(quick.allowed, false); // sent too fast after the first one
            assert.equal(quick.reason, 'too_fast');
            const other = await support.checkSpam('guest:someone', 'hi', { isStudent: false });
            assert.equal(other.allowed, true);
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
            assert.deepEqual((await support.getConversation(rated.id)).support_rating.score, 5);

            const botOnly = await support.createConversation({ studentUsername: 'bot-only', startWithBot: true });
            await support.addMessage(botOnly.id, { senderType: 'bot', body: 'Try the help page.' });
            await support.setStatus(botOnly.id, 'closed');
            assert.equal(await support.rateSupportConversation(botOnly.id, { studentUsername: 'bot-only' }, 5), false);

            const stats = await support.getStats();
            assert.equal(stats.support_rating_average, 5);
            assert.equal(stats.support_rating_count, 1);
            // a rated chat is "changed" for the widget even when no message is new
            const poll = await support.pollChanges({ studentUsername: 'rated-user' }, { conversationId: rated.id, after: 99, status: 'closed', rated: false });
            assert.equal(poll.unchanged, false);
        });

        await t.test('old chats are purged with their messages, their escalations stay', async () => {
            const old = await support.createConversation({ studentUsername: 'old', startWithBot: false });
            await support.addMessage(old.id, { senderType: 'student', body: 'hello' });
            const handoff = await support.createHandoff({ conversationId: old.id, title: 't', body: 'b', createdBy: 'x' });
            await support.setStatus(old.id, 'closed');
            await sql('UPDATE portal_support_conversations SET closed_at = $2 WHERE id = $1', [old.id, new Date(Date.now() - 61 * 86400 * 1000)]);
            const removed = await support.purgeOld();
            assert.equal(removed.conversations, 1);
            assert.equal(removed.messages, 1);
            assert.equal(await support.getConversation(old.id), null);
            assert.equal(Number((await sql('SELECT COUNT(*) AS n FROM portal_support_messages WHERE conversation_id = $1', [old.id]))[0].n), 0);
            const kept = (await support.listHandoffs('all')).find(h => h.id === handoff);
            assert.equal(kept.student_username, null);
            assert.equal(kept.conversation_id, null);
            assert.ok(await support.getConversation(1)); // recent chats stay
        });

        await t.test('clear, export, rename and size', async () => {
            await support.renameStudent('kasun', 'kasun2');
            assert.equal((await support.getConversation(1)).student_username, 'kasun2');
            const everything = await support.exportAll();
            assert.ok(everything.counts.conversations >= 1);
            assert.equal(everything.bot_answers.length, SEED_KB.length);
            assert.equal(typeof everything.conversations[0].id, 'number');
            const size = await support.getStorageReport();
            assert.ok(size.usedBytes > 0);
            assert.ok(size.counts.conversations >= 1);
            await assert.rejects(() => support.clearChats('nonsense'), TypeError);
            const cleared = await support.clearChats('all');
            assert.ok(cleared.conversations >= 1);
            assert.equal((await support.listInbox({ filter: 'bot' })).length, 0);
        });
    }));

    test(`support accounts and settings on ${label}`, { skip }, async () => withSupport(serverUrl, async ({ support }) => {
        assert.equal(await support.createStaff({ username: 'Maya', displayName: 'Maya P', email: 'm@x.lk', role: 'support', password: 'correct-horse-1' }, '$admin'), true);
        assert.equal(await support.createStaff({ username: 'maya', displayName: 'Again', role: 'support', password: 'correct-horse-1' }, '$admin'), false); // the name is taken (any case)
        const maya = await support.findStaff('MAYA');
        assert.equal(maya.display_name, 'Maya P');
        assert.equal(maya.active, true);
        assert.equal(await support.createStaff({ username: 'newbie', displayName: 'Newbie', role: 'support', password: 'correct-horse-2', pending: true }, null), true);
        assert.deepEqual(await support.countStaff(), { active: 1, pending: 1 });
        const list = await support.listStaff();
        assert.equal(list[0].username, 'newbie'); // pending requests first
        assert.ok(await support.approveStaff(list[0].id));
        assert.equal((await support.countStaff()).active, 2);
        assert.equal(await support.setStaffActive(maya.id, false), true);
        assert.equal(await support.setStaffPassword(maya.id, 'another-pass-3', true), true);
        await support.touchStaffLogin(maya.id);
        assert.ok((await support.findStaff('maya')).last_login_at);

        await support.saveSettings({ chatEnabled: false, greeting: '  Hello!  ', staffLimit: 7 }, '$admin');
        const settings = await support.getSettings();
        assert.equal(settings.chatEnabled, false);
        assert.equal(settings.greeting, 'Hello!');
        assert.equal(settings.staffLimit, 7);
    }));
}

const mysqlServers = servers.filter(url => /^mysql/i.test(url));
for (const serverUrl of mysqlServers.slice(0, 1)) {
    test(`on ${new URL(serverUrl).host} a database without the chat tables says to run setup:db`, { skip }, async () => withSupport(serverUrl, async ({ support, sql }) => {
        await sql("DELETE FROM portal_migrations WHERE migration_id = 'support-chat-schema-v1'");
        await assert.rejects(() => support.listKb(), error => error.code === 'PORTAL_DATABASE_NOT_READY' && /setup:db/.test(error.message));
    }));
}

const pgServers = servers.filter(url => /^postgres/i.test(url));
for (const serverUrl of pgServers.slice(0, 1)) {
    test(`on ${new URL(serverUrl).host} an older PostgreSQL database gets the chat tables by itself`, { skip }, async () => withSupport(serverUrl, async ({ support, sql }) => {
        await sql('DROP TABLE portal_support_handoff_messages, portal_support_handoffs, portal_support_messages, portal_support_conversations, portal_support_kb, portal_support_canned, portal_support_misses, portal_support_spam');
        await sql("DELETE FROM portal_migrations WHERE migration_id IN ('support-chat-schema-v1', 'support-chat-seed-v1')");
        assert.equal((await support.listKb()).length, SEED_KB.length); // tables created, answers put in
        const chat = await support.createConversation({ studentUsername: 'late' });
        assert.equal(chat.id, 1);
    }));
}
