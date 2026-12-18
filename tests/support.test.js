import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import { matchKnowledgeBase, computePriority, cleanMessage, normalizeText, hashPassword, verifyPassword, SEED_KB } from '../lib/support-store.js';
import { registerSupportApi } from '../api/support.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const kb = SEED_KB.map(([title, keywords, answer], id) => ({ id, title, keywords, answer, enabled: true }));

test('support inbox shows a helpful unavailable state when MongoDB cannot be reached', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/support/index');
    let loggedError;
    const response = {
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; }
    };
    await handler({
        query: {},
        path: '/team/support',
        team: {
            staff: { name: 'Support admin', role: 'admin' },
            support: {
                async listInbox() { throw new Error('querySrv ECONNREFUSED _mongodb._tcp.private-cluster.example'); }
            }
        },
        app: { locals: { runtimeMonitor: { recordError(error, context) { loggedError = { error, context }; } } } }
    }, response);

    assert.equal(response.statusCode, 503);
    assert.match(response.body, /Inbox temporarily unavailable/);
    assert.match(response.body, /MongoDB connection and network access/);
    assert.match(response.body, /Retry inbox/);
    assert.doesNotMatch(response.body, /querySrv|private-cluster/);
    assert.equal(loggedError.error.message.includes('querySrv'), true);
    assert.deepEqual(loggedError.context, { path: '/team/support', kind: 'support-inbox' });
});

test('support and admin can exchange messages in an escalation conversation', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/support/handoffs');
    let posted;
    const request = {
        method: 'GET',
        query: {},
        team: {
            staff: { name: 'Admin user', role: 'admin' },
            rest: ['12'],
            async allow() { return true; },
            support: {
                async listHandoffs(status) {
                    assert.equal(status, 'all');
                    return [{
                        id: 12, title: 'Broken resource', status: 'open', created_by: 'Support user',
                        body: 'Please check this link.', created_at: new Date().toISOString(),
                        messages: [
                            { sender: 'Support user', role: 'support', body: 'Please check this link.', created_at: new Date().toISOString() },
                            { sender: 'Admin user', role: 'admin', body: 'I am checking it.', created_at: new Date().toISOString() }
                        ],
                        conversation_id: 7
                    }];
                },
                async addHandoffMessage(id, message) {
                    posted = { id, message };
                    return true;
                }
            }
        }
    };
    const response = {
        send(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; },
        redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    };

    await handler(request, response);
    assert.match(response.body, /Support and admin conversation/);
    assert.match(response.body, /Please check this link\./);
    assert.match(response.body, /I am checking it\./);
    assert.match(response.body, /Send message/);
    assert.match(response.body, /Send final answer and close request/);

    request.method = 'POST';
    request.team.rest = ['12', 'reply'];
    request.body = { body: 'The link has been fixed.' };
    await handler(request, response);
    assert.deepEqual(posted, {
        id: 12,
        message: { sender: 'Admin user', role: 'admin', body: 'The link has been fixed.' }
    });
    assert.match(response.location, /\/team\/support\/handoffs\/12\?ok=Message%20sent\./);
});

test('student chat handoff creates a pending escalation ticket with chat and student details', async () => {
    const handlers = new Map();
    const conversation = {
        id: 23, status: 'bot', subject: 'Missing lecture notes', student_username: 'kasun',
        contact_email: 'kasun@example.test', category: 'resources'
    };
    let ticket;
    let statusChange;
    const support = {
        async findOpenConversation(owner) {
            assert.deepEqual(owner, { studentUsername: 'kasun', guestKey: null });
            return conversation;
        },
        async listMessages(id, options) {
            assert.equal(id, 23);
            assert.equal(options.limit, 200);
            return [
                { sender_type: 'student', body: 'The notes link is broken.' },
                { sender_type: 'bot', body: 'Try the learning library.' },
                { sender_type: 'student', body: 'I still cannot open it.' }
            ];
        },
        async createStudentEscalation(input) {
            ticket = input;
            return 91;
        },
        async setStatus(id, status) { statusChange = { id, status }; },
        async addMessage() {}
    };
    const app = {
        locals: {
            portalStore: { async getSession(token, type) {
                assert.equal(type, 'student');
                return token === 'student-token' ? 'kasun' : null;
            } },
            security: {
                parseCookies() { return { sessionToken: 'student-token' }; },
                async rateLimit() { return true; },
                identify() { return { deviceHash: 'guest-hash' }; }
            },
            supportStore: support,
            runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(path, handler) { handlers.set(`GET ${path}`, handler); },
        post(path, handler) { handlers.set(`POST ${path}`, handler); }
    };
    registerSupportApi(app);
    const response = {
        headers: {},
        set(name, value) { this.headers[name] = value; return this; },
        json(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; }
    };
    await handlers.get('POST /api/support/handoff')({
        path: '/api/support/handoff',
        headers: { cookie: 'sessionToken=student-token' }
    }, response);

    assert.deepEqual(ticket, {
        conversation,
        reason: 'I still cannot open it.'
    });
    assert.deepEqual(statusChange, { id: 23, status: 'waiting_staff' });
    assert.deepEqual(response.body, {
        ok: true, ticketId: 91, message: 'Your request has been sent to the support team.'
    });
});

test('student escalation ticket shows student details and an answer-to-resolve action', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const handler = await renderer.load('team/support/handoffs');
    let resolved;
    let studentReply;
    let chatStatus;
    const ticket = {
        id: 91,
        kind: 'student_to_support',
        title: 'Missing lecture notes',
        status: 'open',
        created_by: 'kasun',
        student_username: 'kasun',
        contact_email: 'kasun@example.test',
        category: 'resources',
        escalation_reason: 'I still cannot open it.',
        body: 'I still cannot open it.',
        created_at: new Date().toISOString(),
        conversation_id: 23,
        messages: [{ sender: 'kasun', role: 'student', body: 'I still cannot open it.', created_at: new Date().toISOString() }]
    };
    const request = {
        method: 'GET',
        query: {},
        team: {
            staff: { name: 'Admin user', role: 'admin' },
            rest: [],
            async allow() { return true; },
            support: {
                async listHandoffs(status) {
                    assert.equal(status, 'open');
                    return [ticket];
                },
                async resolveHandoff(id, answer, by) {
                    resolved = { id, answer, by };
                    return { id, conversation_id: 23 };
                },
                async addMessage(id, message) { studentReply = { id, message }; },
                async setStatus(id, status) { chatStatus = { id, status }; }
            }
        }
    };
    const response = {
        send(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; },
        redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    };

    await handler(request, response);
    assert.match(response.body, /Student request/);
    assert.match(response.body, /kasun/);
    assert.match(response.body, /kasun@example\.test/);
    assert.match(response.body, /I still cannot open it\./);
    assert.match(response.body, /Send answer and mark answered/);

    request.method = 'POST';
    request.team.rest = ['91', 'answer'];
    request.body = { resolution: 'The link is fixed.' };
    await handler(request, response);
    assert.deepEqual(resolved, { id: 91, answer: 'The link is fixed.', by: 'Admin user' });
    assert.deepEqual(studentReply, {
        id: 23,
        message: { senderType: 'staff', senderName: 'Admin user', body: 'The link is fixed.' }
    });
    assert.deepEqual(chatStatus, { id: 23, status: 'waiting_student' });
    assert.match(response.location, /Answer%20sent\./);
});

test('closed chats expose human-support rating only after a staff reply', async () => {
    const handlers = new Map();
    const closedConversation = {
        id: 45, status: 'closed', support_rating: null
    };
    let savedRating = false;
    let receivedRating;
    const app = {
        locals: {
            portalStore: { async getSession(token, type) {
                assert.equal(type, 'student');
                return token === 'student-token' ? 'kasun' : null;
            } },
            security: {
                parseCookies() { return { sessionToken: 'student-token' }; },
                async rateLimit() { return true; },
                identify() { return { deviceHash: 'guest-hash' }; }
            },
            supportStore: {
                async findOpenConversation() { return null; },
                async findLatestConversation(owner) {
                    assert.deepEqual(owner, { studentUsername: 'kasun', guestKey: null });
                    return closedConversation;
                },
                async listMessages() { return []; },
                async hasPublicStaffReply() { return true; },
                async rateSupportConversation(id, owner, score) {
                    receivedRating = { id, owner, score };
                    if (savedRating) return false;
                    savedRating = true;
                    return true;
                }
            },
            runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(path, handler) { handlers.set(`GET ${path}`, handler); },
        post(path, handler) { handlers.set(`POST ${path}`, handler); }
    };
    registerSupportApi(app);
    const response = {
        set() { return this; },
        json(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; }
    };
    const request = { path: '/api/support/thread', query: { after: '0' }, headers: { cookie: 'sessionToken=student-token' } };
    await handlers.get('GET /api/support/thread')(request, response);
    assert.deepEqual(response.body.conversation, {
        id: 45, status: 'closed', label: 'Closed', supportRating: null, canRateSupport: true
    });

    request.body = { conversationId: 45, score: 6 };
    await handlers.get('POST /api/support/rate-support')(request, response);
    assert.equal(response.statusCode, 400);
    assert.equal(savedRating, false);

    request.body = { conversationId: 45, score: 5 };
    await handlers.get('POST /api/support/rate-support')(request, response);
    assert.deepEqual(response.body, { ok: true });
    assert.deepEqual(receivedRating, {
        id: 45, owner: { studentUsername: 'kasun', guestKey: null }, score: 5
    });

    await handlers.get('POST /api/support/rate-support')(request, response);
    assert.equal(response.statusCode, 409);
});

test('bot finds answers in English and Singlish', () => {
    assert.equal(matchKnowledgeBase('I forgot password', kb).title, 'Forgot password');
    assert.equal(matchKnowledgeBase('mama password eka mathaka naha', kb).title, 'Forgot password');
    assert.equal(matchKnowledgeBase('my account is locked', kb).title, 'Account locked');
});

test('site and support seed phrases use English text', () => {
    const sinhalaScript = /[\u0D80-\u0DFF]/u;
    for (const [, keywords, answer] of SEED_KB) {
        assert.equal(sinhalaScript.test(keywords), false);
        assert.equal(sinhalaScript.test(answer), false);
    }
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
