// Student / guest support chat JSON API (/api/support/*). Returns JSON only; the staff workspace pages are in lib/team.js.
// registerSupportApi(app) creates the support store once and shares it as app.locals.supportStore.
import { createSupportStore, matchKnowledgeBase, CATEGORIES } from '../lib/support-store.js';
import { EMAIL_PATTERN, STATUS_LABEL, toInt } from '../lib/support-constants.js';
export { EMAIL_PATTERN, STATUS_LABEL, toInt };

export const MAX_GUEST_CONVERSATIONS_PER_DAY = 3;
export const MAX_STUDENT_CONVERSATIONS_PER_DAY = 10;
const NO_MATCH_REPLY = 'I could not find an answer for that. Press "Talk to the support team" and a person will help you.';
const TEAM_HANDOFF_LIMIT = 2; // unanswered bot questions before a person is called automatically


export function registerSupportApi(app) {
    const store = app.locals.portalStore;
    const security = app.locals.security;
    const support = app.locals.supportStore || createSupportStore(store);
    app.locals.supportStore = support;

    // ---------- who is asking? ----------
    async function getStudent(req) {
        const token = security.parseCookies(req).sessionToken;
        if (!token) return null;
        try { return await store.getSession(token, 'student'); } catch { return null; }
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

    async function whoAmI(req, res) {
        const studentUsername = await getStudent(req);
        const guestKey = studentUsername ? null : security.identify(req, res).deviceHash;
        return { studentUsername, guestKey };
    }
    function publicMessage(message) {
        return { id: Number(message.id), from: message.sender_type, name: message.sender_name, text: message.body,
            at: message.created_at, rated: message.helpful ?? null, canRate: message.sender_type === 'bot' && message.kb_id != null && message.helpful == null };
    }

    api('/status', 'get', async (req, res) => {
        const settings = await support.getSettings();
        const studentUsername = await getStudent(req);
        res.json({ enabled: settings.chatEnabled, bot: settings.botEnabled && Boolean(studentUsername), signedIn: Boolean(studentUsername), greeting: settings.greeting });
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

    api('/message', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-message', 20, 60)) return;
        const settings = await support.getSettings();
        if (!settings.chatEnabled) return res.status(503).json({ error: 'Support chat is switched off right now.' });
        const who = await whoAmI(req, res);
        const text = String(req.body?.text ?? '').trim();
        if (!text) return res.status(400).json({ error: 'Write a message first.' });

        let conversation = await support.findOpenConversation(who);
        if (!conversation) {
            const limit = who.studentUsername ? MAX_STUDENT_CONVERSATIONS_PER_DAY : MAX_GUEST_CONVERSATIONS_PER_DAY;
            if (await support.countRecentConversations(who) >= limit) {
                return res.status(429).json({ error: 'You have reached today\'s chat limit. Please try again tomorrow.' });
            }
            let contactEmail = null;
            if (!who.studentUsername) {
                contactEmail = String(req.body?.email ?? '').trim().slice(0, 254);
                if (!EMAIL_PATTERN.test(contactEmail)) return res.status(400).json({ error: 'Add a valid contact e-mail so the team can reach you.', needEmail: true });
            }
            const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'other';
            conversation = await support.createConversation({
                ...who, contactEmail, category, startWithBot: Boolean(who.studentUsername) && settings.botEnabled
            });
        }
        const stored = await support.addMessage(conversation.id, { senderType: who.studentUsername ? 'student' : 'guest', senderName: who.studentUsername, body: text });
        if (!stored) return res.status(429).json({ error: 'This chat is full. Please close it and start a new one.' });

        if (conversation.status === 'bot') {
            const kb = await support.listKb({ onlyEnabled: true });
            const hit = matchKnowledgeBase(text, kb);
            if (hit) {
                const answer = hit.link_url ? `${hit.answer}\n${hit.link_url}` : hit.answer;
                await support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body: answer, kbId: Number(hit.id) });
                await support.bumpKb(Number(hit.id), 'hits');
            } else {
                await support.recordMiss(text);
                const misses = await support.noteUnmatched(conversation.id);
                if (misses >= TEAM_HANDOFF_LIMIT) {
                    await support.setStatus(conversation.id, 'waiting_staff');
                    await support.addMessage(conversation.id, { senderType: 'system', body: 'I could not answer this, so I passed it to the support team. A person will reply here.' });
                } else {
                    await support.addMessage(conversation.id, { senderType: 'bot', senderName: 'Assistant', body: NO_MATCH_REPLY });
                }
            }
        } else if (conversation.status === 'waiting_student') {
            await support.setStatus(conversation.id, 'open', { assignTo: null });
        }
        res.json({ ok: true, conversationId: Number(conversation.id) });
    });

    api('/handoff', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-handoff', 10, 60)) return;
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        if (!conversation) return res.status(404).json({ error: 'Send a message first.' });
        const messages = await support.listMessages(Number(conversation.id), { limit: 200 });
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
        res.json({ ok: true, ticketId, message: 'Your request has been sent to the support team.' });
    });

    api('/rate', 'post', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        const messageId = toInt(req.body?.messageId);
        if (!conversation || !messageId) return res.status(400).json({ error: 'Nothing to rate.' });
        await support.rateMessage(Number(conversation.id), messageId, req.body?.helpful === true || req.body?.helpful === 'true' ? 1 : -1);
        res.json({ ok: true });
    });

    api('/rate-support', 'post', async (req, res) => {
        if (!await security.rateLimit(req, res, 'support-rating', 10, 60)) return;
        const who = await whoAmI(req, res);
        const conversationId = toInt(req.body?.conversationId);
        const score = toInt(req.body?.score);
        if (!conversationId || !score || score > 5) {
            return res.status(400).json({ error: 'Choose a rating from 1 to 5.' });
        }
        const saved = await support.rateSupportConversation(conversationId, who, score);
        if (!saved) return res.status(409).json({ error: 'This chat cannot accept a rating. It may already be rated or may not have had a team reply.' });
        res.json({ ok: true });
    });

    api('/close', 'post', async (req, res) => {
        const who = await whoAmI(req, res);
        const conversation = await support.findOpenConversation(who);
        if (conversation) await support.setStatus(conversation.id, 'closed');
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
