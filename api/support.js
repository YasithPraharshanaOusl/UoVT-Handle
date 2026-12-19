// Student / guest support chat JSON API (/api/support/*). Returns JSON only; the staff workspace pages are in lib/team.js.
// registerSupportApi(app) creates the support store once and shares it as app.locals.supportStore.
import { createSupportStore, CATEGORIES } from '../lib/support-store.js';
import { EMAIL_PATTERN, STATUS_LABEL, toInt } from '../lib/support-constants.js';
import { cleanString, parseFlag } from '../lib/api-validate.js';
import { planBotReply, suggestionReply, HUMAN_REPLY } from '../lib/support-chat-rules.js';
export { EMAIL_PATTERN, STATUS_LABEL, toInt };

export const MAX_GUEST_CONVERSATIONS_PER_DAY = 3;
export const MAX_STUDENT_CONVERSATIONS_PER_DAY = 10;
const TEAM_HANDOFF_LIMIT = 2; // unanswered bot questions IN A ROW before a person is called automatically
const NOT_HELPFUL_REPLY = 'Sorry that did not help. Try describing it in other words, or press "Talk to the support team" and a person will help you.';


export function registerSupportApi(app) {
    const store = app.locals.portalStore;
    const security = app.locals.security;
    const support = app.locals.supportStore || createSupportStore(store);
    app.locals.supportStore = support;

    // ---------- who is asking? ----------
    // `cached` is only for the read-only poll: the answer may be up to ~45 s old (lib/session-cache.js), so every write still asks fresh.
    async function getStudent(req, { cached = false } = {}) {
        const token = security.parseCookies(req).sessionToken;
        if (!token) return null;
        const lookup = cached && typeof store.getSessionCached === 'function' ? store.getSessionCached : store.getSession;
        try { return await lookup(token, 'student'); } catch { return null; }
    }

    // ---------- student / guest chat API ----------
    const api = (path, method, handler) => app[method](`/api/support${path}`, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            await handler(req, res);
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'support-api' });
            if (!res.headersSent) res.status(503).json({ error: 'Support chat is temporarily unavailable.' });
        }
    });

    async function whoAmI(req, res, options) {
        const studentUsername = await getStudent(req, options);
        const guestKey = studentUsername ? null : security.identify(req, res).deviceHash;
        return { studentUsername, guestKey };
    }
    function publicMessage(message) {
        return { id: Number(message.id), from: message.sender_type, name: message.sender_name, text: message.body,
            at: message.created_at, rated: message.helpful ?? null, canRate: message.sender_type === 'bot' && message.kb_id != null && message.helpful == null };
    }

    async function notifyTeam(title, message, dedupeKey) {
        const safeTitle = String(title || 'New support request').slice(0, 160);
        const safeMessage = String(message || '').slice(0, 500);
        if (typeof store.createNotification === 'function') {
            await store.createNotification({
                audience: 'admin', kind: 'support_message', severity: 'info',
                title: safeTitle, message: safeMessage, dedupeKey
            }).catch(() => {});
        }
        const recipient = process.env.SUPPORT_NOTIFICATION_EMAIL || process.env.CONTACT_EMAIL;
        const mail = app.locals.mailService;
        if (recipient && mail?.sendSecurityAlert) {
            await mail.sendSecurityAlert(recipient, safeTitle, safeMessage).catch(error => {
                app.locals.runtimeMonitor?.recordError(error, { path: '/api/support', kind: 'support-notification-email' });
            });
        }
    }

    // The quick-question buttons of the panel are the most used staff answers (remembered for 30 s). Tapping one sends its title, which always finds itself.
    let quickMemo = { at: 0, titles: [] };
    async function quickTitles() {
        if (Date.now() - quickMemo.at < 30000) return quickMemo.titles;
        let titles = quickMemo.titles;
        try {
            if (typeof support.listKb === 'function') {
                const rows = await support.listKb({ onlyEnabled: true });
                titles = rows.slice().sort((a, b) => (Number(b.hits) || 0) - (Number(a.hits) || 0) || a.id - b.id).map(row => String(row.title ?? '').trim()).filter(Boolean).slice(0, 6);
            }
        } catch { /* keep the last list: the buttons are a convenience */ }
        quickMemo = { at: Date.now(), titles };
        return titles;
    }

    api('/status', 'get', async (req, res) => {
        const settings = await support.getSettings();
        const studentUsername = await getStudent(req);
        const chatBlock = studentUsername && store.getStudentChatBlock ? await store.getStudentChatBlock(studentUsername) : null;
        const bot = settings.botEnabled && Boolean(studentUsername) && !chatBlock;
        res.json({
            enabled: settings.chatEnabled && !chatBlock,
            pausedUntil: settings.chatPausedUntil || null,
            bot,
            signedIn: Boolean(studentUsername),
            chatBlocked: Boolean(chatBlock),
            chatBlockedUntil: chatBlock?.blocked_until || null,
            greeting: settings.greeting,
            supportOpen: settings.supportOpen !== false,
            offlineMessage: settings.supportOfflineMessage || 'Our support team is currently offline. Leave your message and we will respond during support hours.',
            supportHours: { enabled: Boolean(settings.supportHoursEnabled), start: settings.supportHoursStart, end: settings.supportHoursEnd, timezone: settings.supportHoursTimezone, days: settings.supportHoursDays },
            quick: bot && settings.chatEnabled ? await quickTitles() : []
        });
    });

    api('/thread', 'get', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who) || await support.findLatestConversation(who);
        if (!conversation) return res.json({ conversation: null, messages: [] });
        const after = toInt(req.query.after) || 0;
        const messages = await support.listMessages(conversation.id, { after });
        const canRateSupport = conversation.status === 'closed' && !conversation.support_rating &&
            await support.hasPublicStaffReply(Number(conversation.id));
        res.json({
            conversation: {
                id: Number(conversation.id), status: conversation.status, label: STATUS_LABEL[conversation.status],
                supportRating: conversation.support_rating?.score ?? null, canRateSupport
            },
            messages: messages.map(publicMessage)
        });
    });

    // Light poll (SUP-30, first part): the widget says what it already has (conversation id, status, newest message id, rated);
    // the server answers { unchanged: true } with one database query when nothing is new. /thread stays for older cached widgets.
    api('/poll', 'get', async (req, res) => {
        const who = await whoAmI(req, res, { cached: true });
        const result = await support.pollChanges(who, {
            conversationId: toInt(req.query.cid) || 0, after: toInt(req.query.after) || 0,
            status: cleanString(req.query.st, 20), rated: req.query.rated === '1'
        });
        if (result.unchanged) return res.json({ unchanged: true });
        const { conversation, messages } = result;
        if (!conversation) return res.json({ conversation: null, messages: [] });
        const canRateSupport = conversation.status === 'closed' && !conversation.support_rating &&
            await support.hasPublicStaffReply(Number(conversation.id));
        res.json({
            conversation: {
                id: Number(conversation.id), status: conversation.status, label: STATUS_LABEL[conversation.status],
                supportRating: conversation.support_rating?.score ?? null, canRateSupport
            },
            messages: messages.map(publicMessage)
        });
    });

    api('/message', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-message', 20, 60)) return;
        const settings = await support.getSettings();
        if (!settings.chatEnabled) {
            return res.status(503).json(settings.chatPausedUntil
                ? { error: 'Support chat is paused for a while. Please come back soon.', pausedUntil: settings.chatPausedUntil }
                : { error: 'Support chat is switched off right now.' });
        }
        const who = await whoAmI(req, res);
        const chatBlock = who.studentUsername && store.getStudentChatBlock ? await store.getStudentChatBlock(who.studentUsername) : null;
        if (chatBlock) {
            return res.status(403).json({
                error: chatBlock.blocked_permanent || !chatBlock.blocked_until
                    ? 'Your support chat access has been blocked by an administrator.'
                    : `Your support chat access has been paused until ${new Date(chatBlock.blocked_until).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })}.`,
                chatBlocked: true
            });
        }
        // Only a real string is a message: an object or a list would otherwise become the text "[object Object]".
        const text = cleanString(req.body?.text, 1000);
        if (!text) return res.status(400).json({ error: 'Write a message first.' });

        // Spam guard (lib/spam-guard.js): too fast, repeated text, link floods, spam phrases, hourly caps, temporary mute.
        const verdict = await support.checkSpam(
            who.studentUsername ? `s:${who.studentUsername}` : `g:${who.guestKey}`, text, { isStudent: Boolean(who.studentUsername) }
        );
        if (!verdict.allowed) {
            res.set('Retry-After', String(verdict.retryAfter));
            return res.status(429).json({ error: verdict.message, retryAfter: verdict.retryAfter, reason: verdict.reason });
        }

        let conversation = await support.findOpenConversation(who);
        let createdConversation = false;
        let returnedToStaffQueue = false;
        if (!conversation) {
            const limit = who.studentUsername ? MAX_STUDENT_CONVERSATIONS_PER_DAY : MAX_GUEST_CONVERSATIONS_PER_DAY;
            if (await support.countRecentConversations(who) >= limit) {
                return res.status(429).json({ error: 'You have reached today\'s chat limit. Please try again tomorrow.' });
            }
            // Guests have no account to hold responsible, so new chats are also capped per network address.
            if (!who.studentUsername && !await security.rateLimit(req, res, 'support-guest-chat', 15, 86400)) return;
            let contactEmail = null;
            if (!who.studentUsername) {
                contactEmail = cleanString(req.body?.email, 254);
                if (!EMAIL_PATTERN.test(contactEmail)) return res.status(400).json({ error: 'Add a valid contact e-mail so the team can reach you.', needEmail: true });
            }
            const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'other';
            conversation = await support.createConversation({
                ...who, contactEmail, category, startWithBot: Boolean(who.studentUsername) && settings.botEnabled
            });
            createdConversation = true;
        }
        const stored = await support.addMessage(conversation.id, { senderType: who.studentUsername ? 'student' : 'guest', senderName: who.studentUsername, body: text });
        if (!stored) return res.status(429).json({ error: 'This chat is full. Please close it and start a new one.' });

        if (conversation.status === 'bot' && !settings.botEnabled) {
            // The bot was switched off after this chat began ("students go straight to the team"): a person takes it from here.
            await support.setStatus(conversation.id, 'waiting_staff');
            returnedToStaffQueue = true;
            await support.addMessage(conversation.id, { senderType: 'system', body: 'The assistant is not available right now, so your message went to the support team. A person will reply here.' });
        } else if (conversation.status === 'bot') {
            const kb = await support.listKb({ onlyEnabled: true });
            const plan = planBotReply(text, kb);
            const say = (body, kbId = null) => support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body, kbId });
            const unanswered = Number(conversation.unmatched_count) > 0;
            if (plan.type === 'human') {
                // The person asked for a human: no extra button press. The chat and an escalation reach the team at once.
                await support.createStudentEscalation({ conversation, reason: text });
                await support.setStatus(conversation.id, 'waiting_staff');
                returnedToStaffQueue = true;
                await support.addMessage(conversation.id, { senderType: 'system', body: HUMAN_REPLY });
            } else if (plan.type === 'answer') {
                const hit = plan.entry;
                await say(hit.link_url ? `${hit.answer}\n${hit.link_url}` : hit.answer, Number(hit.id));
                await support.bumpKb(Number(hit.id), 'hits');
                if (unanswered) await support.resetUnmatched(conversation.id);
            } else if (plan.type === 'small') {
                await say(plan.reply);
                if (unanswered) await support.resetUnmatched(conversation.id);
            } else {
                await support.recordMiss(text);
                const misses = await support.noteUnmatched(conversation.id);
                if (misses >= TEAM_HANDOFF_LIMIT) {
                    await support.setStatus(conversation.id, 'waiting_staff');
                    returnedToStaffQueue = true;
                    await support.addMessage(conversation.id, { senderType: 'system', body: 'I could not answer this, so I passed it to the support team. A person will reply here.' });
                } else {
                    await say(suggestionReply(plan.suggestions));
                }
            }
        } else if (conversation.status === 'waiting_student'
            || (conversation.status === 'open' && conversation.first_response_at)) {
            // A student has replied to the team's last public message. Put the chat back in the staff queue;
            // keeping it as "open" hides it from the waiting-for-staff counters and urgency indicators.
            await support.setStatus(conversation.id, 'waiting_staff');
            returnedToStaffQueue = true;
        }
        if (createdConversation || returnedToStaffQueue) {
            const latest = typeof support.getConversation === 'function' ? await support.getConversation(conversation.id) : conversation;
            if (latest?.status !== 'bot' && latest?.status !== 'closed') {
                await notifyTeam('A support conversation needs attention', `${who.studentUsername || conversation.contact_email || 'Guest'} · ${latest?.subject || conversation.subject || text.slice(0, 100)}`, `support-conversation-${conversation.id}`);
            }
        }
        res.json({ ok: true, conversationId: Number(conversation.id) });
    });

    api('/handoff', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-handoff', 10, 60)) return;
        const who = await whoAmI(req, res);
        const chatBlock = who.studentUsername && store.getStudentChatBlock ? await store.getStudentChatBlock(who.studentUsername) : null;
        if (chatBlock) {
            return res.status(403).json({ error: 'Your support chat access has been blocked by an administrator.', chatBlocked: true });
        }
        const conversation = await support.findOpenConversation(who);
        if (!conversation) return res.status(404).json({ error: 'Send a message first.' });
        const messages = await support.listMessages(Number(conversation.id), { limit: 200, latest: true }); // the newest messages: in a long chat the first 200 are old news
        const latestStudentMessage = [...messages].reverse().find(message =>
            message.sender_type === 'student' || message.sender_type === 'guest');
        const ticketId = await support.createStudentEscalation({
            conversation,
            reason: latestStudentMessage?.body || conversation.subject
        });
        if (!ticketId) return res.status(503).json({ error: 'The support request could not be saved. Please try again.' });
        if (conversation.status === 'bot') {
            await support.setStatus(conversation.id, 'waiting_staff');
            await support.addMessage(conversation.id, { senderType: 'system', body: 'You asked for a person. The support team has been told and will reply here.' });
        }
        await notifyTeam('A student asked to talk to the support team',
            `${who.studentUsername || conversation.contact_email || 'Guest'} · ${conversation.subject || 'Support request'}`,
            `support-ticket-${ticketId}`);
        res.json({ ok: true, ticketId, message: 'Your request has been sent to the support team.' });
    });

    api('/rate', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-rating', 10, 60)) return;
        const who = await whoAmI(req, res);
        // A bot answer can be rated after the chat ended too, so the newest chat counts, not only an open one.
        const conversation = await support.findOpenConversation(who) || await support.findLatestConversation(who);
        const messageId = toInt(req.body?.messageId);
        const helpful = parseFlag(req.body?.helpful);
        if (!conversation || !messageId || helpful === null) return res.status(400).json({ error: 'Nothing to rate.' });
        // One rating per answer: look at the newest messages (a rated answer must not count twice in the knowledge base).
        const messages = await support.listMessages(Number(conversation.id), { limit: 200, latest: true });
        const target = messages.find(message => Number(message.id) === messageId && message.sender_type === 'bot');
        if (!target) return res.status(404).json({ error: 'Nothing to rate.' });
        if (target.helpful != null) return res.status(409).json({ error: 'This answer was already rated.' });
        const saved = await support.rateMessage(Number(conversation.id), messageId, helpful ? 1 : -1);
        if (saved === false) return res.status(409).json({ error: 'This answer cannot be rated.' });
        if (!helpful && conversation.status === 'bot') {
            await support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body: NOT_HELPFUL_REPLY });
        }
        res.json({ ok: true });
    });

    api('/rate-support', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-team-rating', 10, 60)) return;
        const who = await whoAmI(req, res);
        const conversationId = toInt(req.body?.conversationId);
        const score = toInt(req.body?.score);
        if (!conversationId || !score || score > 5) { // toInt already refuses 0, negatives, fractions, booleans and lists
            return res.status(400).json({ error: 'Choose a rating from 1 to 5.' });
        }
        const saved = await support.rateSupportConversation(conversationId, who, score);
        if (!saved) return res.status(409).json({ error: 'This chat cannot accept a rating. It may already be rated or may not have had a team reply.' });
        res.json({ ok: true });
    });

    api('/close', 'post', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who) || await support.findLatestConversation(who);
        if (conversation) {
            if (conversation.status !== 'closed') await support.setStatus(conversation.id, 'closed');
            if (typeof support.closeStudentHandoffForConversation === 'function') {
                await support.closeStudentHandoffForConversation(Number(conversation.id), 'Closed by the student.', who.studentUsername || 'Guest');
            }
        }
        res.json({ ok: true, conversationId: conversation ? Number(conversation.id) : null });
    });

    // The old endpoint is kept so cached copies of the site script keep working.
    app.get('/api/support-status', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const settings = await support.getSettings();
            return res.json({ enabled: settings.chatEnabled || settings.botEnabled });
        } catch { return res.status(503).json({ enabled: false }); }
    });
}
