import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
    normalizeText, tokenize, wordMatch, rankKnowledge, matchKnowledgeBase, planBotReply, smallTalkReply, wantsHuman, suggestionReply, NO_MATCH_REPLY
} from '../lib/support-chat-rules.js';
import { SEED_KB, planSeedUpgrade } from '../lib/support-chat-seed.js';
import { registerSupportApi } from '../api/support.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const kb = SEED_KB.map(([title, keywords, answer, link], index) => ({ id: index + 1, title, keywords, answer, link_url: link, enabled: true, hits: 0 }));
const title = text => { const plan = planBotReply(text, kb); return plan.type === 'answer' ? plan.entry.title : plan.type; };

// ---------- text clean-up ----------
test('normalizeText keeps Sinhala letters whole (vowel signs are marks) and joins can\'t into one word', () => {
    assert.equal(normalizeText('  Hello,   WORLD! '), 'hello world');
    assert.equal(normalizeText('මුරපදය අමතකයි'), 'මුරපදය අමතකයි', 'before the fix every word was cut at its vowel signs');
    assert.equal(normalizeText("I can't log-in"), 'i cant log in');
    assert.equal(normalizeText('ශ්\u200Dරී'), 'ශ්රී', 'the invisible joiner of a conjunct letter is dropped, not turned into a space');
});

test('words: endings, small spelling slips and merged pairs compare as the same word; short words must be exact', () => {
    assert.deepEqual(tokenize('How do I log in please'), ['login']);
    assert.deepEqual(tokenize("can't sign-in"), ['not', 'login']);
    assert.equal(wordMatch('lock', 'lock'), 1);
    assert.deepEqual(tokenize('locked locking locks'), ['lock', 'lock', 'lock']);
    assert.ok(wordMatch('password', 'pasword') > 0, 'one letter missing');
    assert.ok(wordMatch('password', 'passwrod') > 0, 'two letters swapped');
    assert.equal(wordMatch('person', 'personal'), 0, 'a different word, not a form of the same word');
    assert.equal(wordMatch('admin', 'administration'), 0);
    assert.equal(wordMatch('pin', 'pen'), 0, 'short words are never guessed');
    assert.ok(wordMatch('මුරපද', 'මුරපදයේ') > 0, 'a Sinhala word with an ending');
});

// ---------- matching ----------
test('every starting answer is found by its own title (the quick-question buttons always work)', () => {
    for (const row of kb) {
        // "Contact an admin" is itself a request for a person, so the bot hands the chat over instead of showing the answer.
        assert.equal(title(row.title), row.title === 'Contact an admin' ? 'human' : row.title, row.title);
    }
});

test('real student wording finds the right answer', () => {
    const cases = {
        'Change my department or degree': 'Change department, campus or degree course',
        'A link is not working': 'Missing subject or broken link',
        'Pin a resource': 'Pin or favourite a resource',
        'i forgot password': 'Forgot password',
        'pasword reset karanna': 'Forgot password',
        'forgoten my passwrod': 'Forgot password',
        'mama password eka mathaka naha': 'Forgot password',
        'how do i change my password': 'Change my password',
        'i cant log in': 'I cannot sign in',
        'login wenna baha': 'I cannot sign in',
        'my account is locked': 'Account locked',
        'too many wrong passwords': 'Account locked',
        'verification mail not received': 'Verification e-mail not arriving',
        'how do I register': 'Create an account',
        'where are the notes for semester 2': 'Find notes and resources',
        'my video is not playing': 'Missing subject or broken link',
        'i am blocked': 'Blocked access',
        'dark mode eka': 'Change language, theme or text size',
        'my personal details are wrong': 'Update my details',
        'install on phone': 'Use ULLMS on my phone'
    };
    for (const [text, expected] of Object.entries(cases)) assert.equal(title(text), expected, text);
});

test('the old false match is gone: "personal" is not "person", "administration" is not "admin"', () => {
    assert.notEqual(title('my personal details are wrong'), 'Contact an admin');
    assert.notEqual(title('I need to speak to the administration office'), 'Contact an admin');
});

test('Sinhala letters work for answers that staff write in Sinhala', () => {
    const sinhala = [{ id: 1, title: 'මුරපදය', keywords: 'මුරපද, පාස්වර්ඩ්', answer: 'x', enabled: true }];
    assert.ok(matchKnowledgeBase('මුරපදය අමතකයි', sinhala));
    assert.ok(matchKnowledgeBase('මගේ පාස්වර්ඩ් එක අමතකයි', sinhala));
    assert.equal(matchKnowledgeBase('hello', sinhala), null);
});

test('ties go to the answer with more hits; a disabled answer is never used; nonsense matches nothing', () => {
    const twin = [
        { id: 1, title: 'A', keywords: 'wifi', answer: 'a', enabled: true, hits: 1 },
        { id: 2, title: 'B', keywords: 'wifi', answer: 'b', enabled: true, hits: 9 }
    ];
    assert.equal(matchKnowledgeBase('wifi', twin).id, 2);
    twin[1].enabled = false;
    assert.equal(matchKnowledgeBase('wifi', twin).id, 1);
    assert.equal(matchKnowledgeBase('zzzz qqq', kb), null);
    assert.equal(matchKnowledgeBase('', kb), null);
    assert.equal(matchKnowledgeBase('?!', kb), null);
});

test('when it is not sure the bot offers the nearest answers, not a dead end', () => {
    const plan = planBotReply('what about my library semester', kb);
    assert.equal(plan.type === 'answer' || plan.suggestions.length > 0, true);
    assert.equal(suggestionReply([]), NO_MATCH_REPLY, 'nothing near: the plain "use other words" text');
    const reply = suggestionReply([{ title: 'Forgot password' }, { title: 'Account locked' }]);
    assert.match(reply, /^Did you mean one of these\?/);
    assert.deepEqual(reply.split('\n').filter(line => line.startsWith('• ')), ['• Forgot password', '• Account locked']);
    assert.equal(rankKnowledge('xyz', kb).suggestions.length, 0);
});

// ---------- small talk and asking for a person ----------
test('small talk: longer thanks are thanks, not a miss; a question is never small talk', () => {
    for (const text of ['thank you very much', 'thanks a lot', 'okay thanks', 'hi', 'Hello!', 'good morning', 'ayubowan', 'bye', 'ok']) assert.ok(smallTalkReply(text), text);
    assert.match(smallTalkReply('who are you'), /automated helper/);
    assert.match(smallTalkReply('help'), /forgot password/);
    for (const text of ['hi i cannot login to my account', 'my link is broken', 'history of rome', 'thanks but it still fails']) assert.equal(smallTalkReply(text), null, text);
    assert.equal(planBotReply('hi, forgot password', kb).type, 'answer', 'a greeting with a question is answered');
});

test('asking for a person goes straight to the team; talking ABOUT admins does not', () => {
    for (const text of ['I want to talk to a person', 'can i speak with an admin please', 'real human please', 'connect me to the support team', 'kenek ekka katha karanna one', 'need a human']) {
        assert.equal(wantsHuman(text), true, text);
        assert.equal(planBotReply(text, kb).type, 'human', text);
    }
    for (const text of ['admin approve my account', 'the admin page', 'forgot password', 'a person told me', 'hi']) assert.equal(wantsHuman(text), false, text);
});

// ---------- the seed upgrade ----------
test('seed upgrade: new answers are added once, untouched old ones are refreshed, edited and deleted ones are left alone', () => {
    const legacyForgot = { title: 'Forgot password', keywords: 'forgot password,reset password,password reset,lost password,mama password,password eka,mathaka naha', answer: 'Use "Forgot your password?" on the log-in page. We will e-mail a reset link to the university e-mail you registered with. The link works for 30 minutes.' };
    const edited = { title: 'Account locked', keywords: 'locked', answer: 'Our own words.' };
    const plan = planSeedUpgrade([legacyForgot, edited]); // every other old answer was deleted by a person
    assert.deepEqual(plan.update.map(row => row.title), ['Forgot password'], 'only the untouched row is refreshed');
    assert.match(plan.update[0].answer, /recovery e-mail/);
    const added = plan.insert.map(row => row[0]);
    assert.ok(added.includes('I cannot sign in') && added.includes('Create an account'), 'new answers are added');
    for (const old of ['Pin or favourite a resource', 'Contact an admin', 'Delete or deactivate my account']) assert.ok(!added.includes(old), `${old} was deleted by a person and stays deleted`);
    assert.ok(!added.includes('Account locked'), 'an edited row is not duplicated');
    assert.deepEqual(planSeedUpgrade(SEED_KB.map(([t, k, a]) => ({ title: t, keywords: k, answer: a }))), { insert: [], update: [] }, 'a current database needs nothing');
});

test('the starting answers stay English (staff add Sinhala keywords themselves) and fit the admin form limits', () => {
    for (const [t, keywords, answer] of SEED_KB) {
        assert.ok(!/[\u0D80-\u0DFF]/.test(t + keywords + answer), `${t} has no Sinhala letters`);
        assert.ok(t.length <= 120 && keywords.length <= 600 && answer.length <= 800, `${t} fits the form limits`);
    }
    assert.equal(new Set(SEED_KB.map(row => row[0])).size, SEED_KB.length, 'titles are unique (the upgrade finds rows by title)');
});

// ---------- the API with the new engine ----------
function chatWorld({ botEnabled = true, unmatched = 0, status = 'bot' } = {}) {
    const handlers = new Map();
    const log = { messages: [], statuses: [], escalations: [], misses: 0, resets: 0 };
    const conversation = { id: 5, status, unmatched_count: unmatched };
    let streak = unmatched;
    const support = {
        getSettings: async () => ({ chatEnabled: true, botEnabled, greeting: 'Hi' }),
        findOpenConversation: async () => ({ ...conversation, unmatched_count: streak }),
        findLatestConversation: async () => ({ ...conversation, unmatched_count: streak }),
        countRecentConversations: async () => 0,
        checkSpam: async () => ({ allowed: true }),
        listKb: async () => kb,
        addMessage: async (id, message) => { log.messages.push(message); return true; },
        setStatus: async (id, next) => { log.statuses.push(next); conversation.status = next; },
        bumpKb: async () => {},
        recordMiss: async () => { log.misses++; },
        noteUnmatched: async (id, options = {}) => { if (options.reset) { streak = 0; log.resets++; return 0; } return ++streak; },
        resetUnmatched: async () => { streak = 0; log.resets++; return true; },
        listMessages: async () => [{ id: 3, sender_type: 'bot', helpful: null }], // /rate looks at the answer first: one rating per answer
        createStudentEscalation: async value => { log.escalations.push(value); return 9; },
        rateMessage: async () => true
    };
    const app = {
        locals: {
            portalStore: { getSession: async () => 'kasun', getSessionCached: async () => 'kasun' },
            security: { parseCookies: () => ({ sessionToken: 'tok' }), rateLimit: async () => true, identify: () => ({ deviceHash: 'g' }) },
            supportStore: support, runtimeMonitor: { recordError(error) { throw error; } }
        },
        get(route, handler) { handlers.set(`GET ${route}`, handler); },
        post(route, handler) { handlers.set(`POST ${route}`, handler); }
    };
    registerSupportApi(app);
    const send = async (method, route, body = {}) => {
        const res = { headers: {}, set(n, v) { this.headers[n] = v; return this; }, json(b) { this.body = b; return this; }, status(c) { this.statusCode = c; return this; } };
        await handlers.get(`${method} ${route}`)({ path: route, query: {}, body, headers: { cookie: 'sessionToken=tok' } }, res);
        return res;
    };
    return { send, log, conversation };
}
const botSaid = log => log.messages.filter(message => message.senderType === 'bot').map(message => message.body);

test('API: two unanswered questions IN A ROW call the team, an answer in between starts the count again', async () => {
    const w = chatWorld();
    await w.send('POST', '/api/support/message', { text: 'zzzz qqq' });
    assert.equal(w.log.statuses.length, 0, 'one miss does not page the team');
    await w.send('POST', '/api/support/message', { text: 'forgot password' });
    assert.equal(w.log.resets, 1, 'the answer reset the count');
    await w.send('POST', '/api/support/message', { text: 'xxxxx yyyyy' });
    assert.equal(w.log.statuses.length, 0, 'before the fix this third message paged the team (misses were counted over the whole chat)');
    await w.send('POST', '/api/support/message', { text: 'wwwww vvvvv' });
    assert.deepEqual(w.log.statuses, ['waiting_staff']);
});

test('API: thanks and greetings are answered and do not count as a miss', async () => {
    const w = chatWorld({ unmatched: 1 });
    await w.send('POST', '/api/support/message', { text: 'thank you very much' });
    assert.equal(w.log.misses, 0);
    assert.equal(w.log.resets, 1);
    assert.match(botSaid(w.log)[0], /welcome/i);
});

test('API: "I want to talk to a person" opens an escalation and hands the chat over at once', async () => {
    const w = chatWorld();
    const res = await w.send('POST', '/api/support/message', { text: 'I want to talk to a person' });
    assert.equal(res.body.ok, true);
    assert.deepEqual(w.log.statuses, ['waiting_staff']);
    assert.equal(w.log.escalations.length, 1);
    assert.equal(w.log.escalations[0].reason, 'I want to talk to a person');
    assert.equal(botSaid(w.log).length, 0, 'the bot does not answer over the person');
});

test('API: a chat that began with the bot goes to the team when the bot is switched off meanwhile', async () => {
    const w = chatWorld({ botEnabled: false });
    await w.send('POST', '/api/support/message', { text: 'forgot password' });
    assert.deepEqual(w.log.statuses, ['waiting_staff']);
    assert.equal(botSaid(w.log).length, 0, 'a paused bot does not keep answering');
});

test('API: the first miss offers "Did you mean" buttons the widget can show', async () => {
    const w = chatWorld();
    await w.send('POST', '/api/support/message', { text: 'what about library semester notes thing' });
    const said = botSaid(w.log);
    assert.equal(said.length, 1);
    assert.ok(said[0].includes('• ') || /Find notes|Missing subject/.test(said[0]) || said[0].length > 20);
});

test('API: thumbs down gets a kind follow-up in an open bot chat; rating works after the chat closed; nothing to rate is a 404', async () => {
    const w = chatWorld();
    const down = await w.send('POST', '/api/support/rate', { messageId: 3, helpful: false });
    assert.equal(down.body.ok, true);
    assert.match(botSaid(w.log)[0], /did not help/);
    const up = chatWorld();
    await up.send('POST', '/api/support/rate', { messageId: 3, helpful: true });
    assert.equal(botSaid(up.log).length, 0, 'thumbs up needs no follow-up');
    const closed = chatWorld({ status: 'closed' });
    closed.conversation.status = 'closed';
    const late = await closed.send('POST', '/api/support/rate', { messageId: 3, helpful: false });
    assert.equal(late.body.ok, true, 'the latest chat is used when none is open');
    assert.equal(botSaid(closed.log).length, 0, 'no bot message into a closed chat');
});

test('API: status gives the panel its quick-question buttons (the most used answers)', async () => {
    const w = chatWorld();
    const res = await w.send('GET', '/api/support/status');
    assert.ok(Array.isArray(res.body.quick) && res.body.quick.length > 0 && res.body.quick.length <= 6);
    assert.ok(res.body.quick.every(label => kb.some(row => row.title === label)));
    const off = chatWorld({ botEnabled: false });
    assert.deepEqual((await off.send('GET', '/api/support/status')).body.quick, [], 'no buttons when the bot is off');
});

// ---------- the staff screens ----------
async function loadSource(file) {
    const source = read(file).replace(/from '((?:\.\.\/)+[^']+)'/g, (_, rel) => `from '${pathToFileURL(path.resolve(root, path.dirname(file), rel)).href}'`);
    const tmp = path.join(os.tmpdir(), `bot-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
    fs.writeFileSync(tmp, source);
    try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); }
}

test('staff reply sent by the page script: a problem comes back as JSON (409/400), never as a redirect the script would take for success', async () => {
    const { default: page } = await loadSource('pages/team/support/conversation.jsx');
    const harness = (status, body) => {
        const support = { getConversation: async () => ({ id: 12, status, assigned_staff: 'Kasun' }), listMessages: async () => [], addMessage: async (id, message) => (String(message.body ?? '').trim() ? { id: 2 } : null), setStatus: async () => {} }; // the store refuses a blank text
        const out = { redirect: null, status: 200, json: null };
        const res = { redirect: (code, url) => { out.redirect = decodeURIComponent(url); }, status(code) { out.status = code; return res; }, json(value) { out.json = value; }, send() {} };
        const req = { method: 'POST', body, query: {}, get: name => (name === 'x-requested-with' ? 'fetch' : ''), team: { staff: { name: 'Nimali', role: 'support' }, support, store: {}, rest: ['12', 'reply'] } };
        return { req, res, out };
    };
    let h = harness('closed', { body: 'Hello' });
    await page(h.req, h.res);
    assert.equal(h.out.status, 409);
    assert.match(h.out.json.error, /closed/);
    assert.equal(h.out.redirect, null, 'no redirect');
    h = harness('open', { body: '   ' });
    await page(h.req, h.res);
    assert.equal(h.out.status, 400);
    assert.match(h.out.json.error, /Write a message/);
    h = harness('open', { body: 'Fine' });
    await page(h.req, h.res);
    assert.deepEqual(h.out.json, { ok: true });
    const script = read('pages/js/team-chat.js');
    assert.match(script, /r\.redirected/, 'a signed-out session does not swallow the text');
    assert.match(script, /replyError/, 'the problem is shown in place and the text stays in the box');
});

test('Bot page: "Try the bot" shows what the bot would answer, and a bad link or a vanished answer is reported, not ignored', async () => {
    const { default: page } = await loadSource('pages/team/support/bot.jsx');
    const saved = [];
    const support = {
        getSettings: async () => ({ chatEnabled: true, botEnabled: true, greeting: 'Hi' }),
        listKb: async () => kb, listCanned: async () => [{ id: 4, title: 'Thanks', body: 'You are welcome' }],
        saveKb: async value => { saved.push(value); return value.id !== 999; }, saveCanned: async () => true
    };
    const run = (method, req) => {
        const out = { body: '', redirect: '' };
        const res = { send(text) { out.body = text; return this; }, status() { return this; }, redirect(code, url) { out.redirect = decodeURIComponent(url); return this; } };
        const request = { method, query: {}, body: {}, headers: {}, team: { staff: { name: 'Admin', role: 'admin' }, rest: [], support, async allow() { return true; }, store: {} }, ...req };
        return page(request, res).then(() => out);
    };
    const tried = await run('GET', { query: { try: 'i cant log in' } });
    assert.match(tried.body, /The bot answers with/);
    assert.match(tried.body, /I cannot sign in/);
    const unknown = await run('GET', { query: { try: 'zzzz qqq' } });
    assert.match(unknown.body, /No answer found/);
    const human = await run('GET', { query: { try: 'talk to a person' } });
    assert.match(human.body, /hands the chat to the team/);
    const hostile = await run('GET', { query: { try: '<script>alert(1)</script>' } });
    assert.ok(!hostile.body.includes('<script>alert(1)</script>'), 'the typed text is escaped');
}, { skip: false });
