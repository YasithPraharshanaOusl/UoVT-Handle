// Rules of the support chat that do not touch a database: text clean-up, the bot's keyword matching, priority, and the
// "did anything change" decision of the light poll. Used by both chat backends (lib/support-chat-mongo.js, lib/support-chat-database.js),
// and re-exported by lib/support-store.js so the older import paths keep working.

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_MESSAGES_PER_CONVERSATION = 500;

export const STATUSES = ['bot', 'waiting_staff', 'open', 'waiting_student', 'escalated', 'closed'];
export const CATEGORIES = ['account', 'problem', 'resources', 'other'];


export function normalizeText(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Keyword matching with no paid AI service. A keyword counts when the whole phrase appears in the message
// (longer phrases score higher). Returns the best entry or null.
export function matchKnowledgeBase(text, entries) {
    const haystack = ' ' + normalizeText(text) + ' ';
    if (haystack.trim().length < 2) return null;
    let best = null;
    for (const entry of entries) {
        if (entry.enabled === false) continue;
        let score = 0;
        for (const keyword of String(entry.keywords).split(',')) {
            const phrase = normalizeText(keyword);
            if (phrase.length < 2) continue;
            if (haystack.includes(' ' + phrase + ' ') || (phrase.length >= 4 && haystack.includes(phrase))) {
                score += 1 + phrase.split(' ').length;
            }
        }
        if (score > 0 && (!best || score > best.score)) best = { entry, score };
    }
    return best ? best.entry : null;
}

// Greetings, thanks and goodbyes are not questions: the bot answers them kindly instead of counting a "no answer" miss
// (two misses in a row call the support team, so a simple "hi" followed by "thanks" used to page a person for nothing).
// Only a short message that IS the phrase (or starts with it, up to 3 words) counts; the knowledge base is always tried first.
const SMALL_TALK = [
    { words: ['hi', 'hii', 'hello', 'helo', 'hey', 'ayubowan', 'good morning', 'good afternoon', 'good evening'], reply: 'Hi! Tell me what you need help with, for example "forgot password" or "link not working". If you would rather talk to a person, press "Talk to the support team".' },
    { words: ['thanks', 'thank you', 'thankyou', 'thx', 'ty', 'istuti', 'sthuthi', 'stuti'], reply: 'You are welcome! If anything else comes up, write it here.' },
    { words: ['bye', 'goodbye', 'see you', 'ok bye'], reply: 'Goodbye! Write here any time you need help.' }
];
export function smallTalkReply(text) {
    const clean = normalizeText(text);
    const count = clean ? clean.split(' ').length : 0;
    if (!count || count > 3) return null;
    const hit = SMALL_TALK.find(item => item.words.some(word => clean === word || clean.startsWith(word + ' ')));
    return hit ? hit.reply : null;
}

// Higher number = answered sooner. Students come first; a locked-out person writing as a guest still ranks well.
export function computePriority({ isStudent, category, repeatContact = false }) {
    let priority = isStudent ? 50 : 10;
    if (category === 'account') priority += isStudent ? 20 : 20;
    if (repeatContact) priority += 10;
    return priority;
}

export function cleanMessage(value) {
    const text = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    return text.slice(0, MAX_MESSAGE_LENGTH);
}

// The light poll (SUP-30): the widget says what it already has (conversation id, status, newest message id, rated).
// `docs` = the owner's newest conversations (up to 5, newest first) read by ONE query; messages are read only when the conversation,
// its status, its rating or its newest message changed. Returns { unchanged: true } or { unchanged: false, conversation, messages }.
// `conversations` rows must already have the shape { id, ...fields } and `support_rating` set only when rated.
export async function pollFromRows(docs, { conversationId = 0, after = 0, status = '', rated = false } = {}, listMessages) {
    const gone = conversationId ? { unchanged: false, conversation: null, messages: [] } : { unchanged: true };
    // Same choice as the open-chat lookup followed by the latest-chat lookup, made from the one query.
    const conversation = docs.find(item => item.status !== 'closed') || docs[0] || null;
    if (!conversation) return gone;
    const same = conversation.id === conversationId && conversation.status === status && Boolean(conversation.support_rating) === Boolean(rated);
    // Rows written before last_message_id existed have no number: they take the (second) message query once.
    if (same && Number.isSafeInteger(conversation.last_message_id) && conversation.last_message_id <= after) return { unchanged: true };
    const messages = await listMessages(conversation.id, { after });
    if (same && messages.length === 0) return { unchanged: true };
    return { unchanged: false, conversation, messages };
}
