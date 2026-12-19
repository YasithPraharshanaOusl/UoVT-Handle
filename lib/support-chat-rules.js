// Rules of the support chat that do not touch a database: text clean-up, the bot's matching, priority, and the
// "did anything change" decision of the light poll. Used by both chat backends (lib/support-chat-mongo.js, lib/support-chat-database.js),
// and re-exported by lib/support-store.js so the older import paths keep working.
//
// The bot is NOT an AI service: it costs nothing and never invents an answer. It reads the staff-written answers (the knowledge base) with
// forgiving rules: spelling slips ("pasword"), word forms ("locked / locking"), English + Singlish + Sinhala letters, filler words ("please",
// "how do I ...") and words in any order. When it is not sure it offers the nearest answers instead of a dead end.

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_MESSAGES_PER_CONVERSATION = 500;

export const STATUSES = ['bot', 'waiting_staff', 'open', 'waiting_student', 'escalated', 'closed'];
export const CATEGORIES = ['account', 'problem', 'resources', 'other'];

// ---------- text clean-up ----------
// Letters AND their combining marks are kept (\p{M}): Sinhala, Tamil and Hindi vowel signs are marks, so without them every word was cut into pieces.
// The invisible joiner (U+200D) that Sinhala conjunct letters use is dropped, and apostrophes are removed (can't -> cant) instead of splitting the word.
export function normalizeText(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
        .replace(/['’`´]/g, '')
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// ---------- words ----------
// Filler words carry no topic. English and the most common Singlish "glue" words (eka, mama, wenna ...).
const STOP_WORDS = new Set((
    'a an the is are am was were be been being i im ive my me mine we our you your to of in on at for from by with and or so it its this that these those ' +
    'there here do does did have has had can could would should will may might please pls plz kindly hi hello hey how what why when where which who about any some ' +
    'just also get got need want tell help know like again ' +
    'eka ekak ekata ekaka eke ekath meka mekata oka mama mata mage oya oyage api ape apita ko ne neda da nam kiyala one ona puluwan ' +
    'karanna kranna karanne karala wenna wenne wenawa wela una unu thiyenne thiyanawa denna denawa balanna'
).split(' '));

const ALIASES = new Map();
const alias = (canonical, ...variants) => variants.forEach(variant => ALIASES.set(variant, canonical));
alias('not', 'cant', 'cannot', 'cannott', 'unable', 'wont', 'dont', 'doesnt', 'didnt', 'isnt', 'arent', 'wasnt', 'couldnt', 'no', 'never',
    'naha', 'na', 'nehe', 'neha', 'nae', 'ba', 'baha', 'baa', 'nathi', 'nethi', 'නැහැ', 'නෑ', 'බැහැ', 'බෑ');
alias('forgot', 'forgotten', 'forgoten', 'forget', 'forgetten', 'forgat', 'forgit', 'forgeted', 'forgetting', 'amathaka', 'amathakai');
alias('login', 'logon', 'signin', 'signon');
alias('logout', 'signout', 'signoff');
alias('signup', 'register', 'registration', 'registering', 'registered', 'enroll', 'enrol');
alias('verify', 'verification', 'verified', 'verifying', 'verfy', 'verifiy', 'verifcation', 'vrify');
alias('email', 'emails', 'mail', 'mails', 'gmail', 'emial', 'emal');
alias('password', 'passwords', 'pasword', 'passwrd', 'passsword', 'paswrd', 'passwod', 'passward', 'pasward', 'pw', 'pwd', 'passcode');
alias('broken', 'broke', 'dead', 'invalid', 'corrupt', 'corrupted');
alias('admin', 'admins', 'administrator');
alias('department', 'dept', 'depts', 'deparment', 'depatment');
alias('semester', 'sem', 'sems');
alias('link', 'links', 'url', 'urls', 'hyperlink');
alias('work', 'wada', 'wadak', 'works', 'worked', 'working');
alias('block', 'blocked', 'blocking');

// Two words that mean one thing: "log in", "sign in", "e mail", "sign up".
const PAIRS = new Map([
    ['log in', 'login'], ['sign in', 'login'], ['log on', 'login'], ['sign on', 'login'], ['log out', 'logout'], ['sign out', 'logout'],
    ['sign up', 'signup'], ['e mail', 'email'], ['pass word', 'password'], ['can not', 'not'], ['dark mode', 'darkmode']
]);

const LATIN = /^[a-z0-9]+$/;

// A very small English stemmer: locked/locking/locks -> lock, changes/changing -> chang, faculties -> faculti. Only used to COMPARE words.
function stem(word) {
    if (word.length < 5 || !LATIN.test(word)) return word;
    let out = word;
    if (/ing$/.test(out) && out.length - 3 >= 3) out = out.slice(0, -3);
    else if (/ed$/.test(out) && out.length - 2 >= 3) out = out.slice(0, -2);
    else if (/es$/.test(out) && out.length - 2 >= 3) out = out.slice(0, -2);
    else if (/s$/.test(out) && !/ss$/.test(out)) out = out.slice(0, -1);
    return out.replace(/e$/, '').replace(/y$/, 'i');
}

/** Message or keyword -> list of comparable words. `keepStops` keeps the filler words (used for small talk). */
export function tokenize(text, { keepStops = false } = {}) {
    const raw = normalizeText(text).split(' ').filter(Boolean);
    const merged = [];
    for (let i = 0; i < raw.length; i++) {
        const pair = PAIRS.get(raw[i] + ' ' + (raw[i + 1] || ''));
        if (pair) { merged.push(pair); i++; } else merged.push(raw[i]);
    }
    const mapped = merged.map(word => ALIASES.get(word) || word);
    const kept = keepStops ? mapped : mapped.filter(word => !STOP_WORDS.has(word));
    // A message made only of filler ("please help") keeps its words, so a keyword like "help" still has something to match.
    return (kept.length ? kept : mapped).map(stem);
}

// Damerau-Levenshtein distance (a swapped pair of letters counts as one slip), stopping early once it is above `limit`.
function editDistance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    const rows = Array.from({ length: a.length + 1 }, (_, i) => { const row = new Array(b.length + 1).fill(0); row[0] = i; return row; });
    for (let j = 0; j <= b.length; j++) rows[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
        }
    }
    return rows[a.length][b.length];
}

/** How well one keyword word matches one message word: 1 = same, 0.8-0.9 = a slip or an ending, 0 = different. */
export function wordMatch(keyword, word) {
    if (keyword === word) return 1;
    if (LATIN.test(keyword) && LATIN.test(word)) {
        if (keyword.length < 5 || word.length < 5) return 0; // short words must be exact: "pin" is not "pen"
        const limit = Math.max(keyword.length, word.length) >= 9 ? 2 : 1;
        return editDistance(keyword, word, limit) <= limit ? 0.8 : 0;
    }
    // Sinhala and other scripts add endings to words (මුරපදය / මුරපදයේ): the staff word is a beginning of the person's word.
    if (!LATIN.test(keyword) && keyword.length >= 3 && word.startsWith(keyword) && word.length - keyword.length <= 3) return 0.9;
    return 0;
}

const MATCH_THRESHOLD = 1.6;
const GENERIC = new Set(['not', 'work', 'login', 'link']); // too common to suggest an answer on their own

// One staff answer, prepared once per call: its keyword phrases as word lists.
function compile(entry) {
    const phrases = String(entry.keywords ?? '').split(',').map(part => tokenize(part)).filter(words => words.length && words.join('').length >= 2);
    return { entry, phrases, title: tokenize(entry.title ?? '').join(' ') };
}

/** Score of one phrase against the message words (0 when a word of the phrase is missing). Order and neighbours earn a little more. */
function phraseScore(phrase, words) {
    let total = 0;
    const at = [];
    for (const keyword of phrase) {
        let best = 0, position = -1;
        words.forEach((word, index) => { const score = wordMatch(keyword, word); if (score > best) { best = score; position = index; } });
        if (!best) return 0;
        total += best;
        at.push(position);
    }
    const together = at.every((position, i) => i === 0 || position === at[i - 1] + 1);
    return 1 + total + (phrase.length > 1 && together ? 0.5 : 0);
}

/**
 * Looks for the best staff answer. Returns { best, score, suggestions }:
 *   best         the answer to give, or null when the bot is not sure
 *   suggestions  up to 3 other answers that share an important word with the message (for "Did you mean ...?")
 * Ties go to the answer people found most helpful (more hits), then to the older one.
 */
export function rankKnowledge(text, entries) {
    const words = tokenize(text);
    const empty = { best: null, score: 0, suggestions: [] };
    if (!words.length || words.join('').length < 2) return empty;
    const usable = (entries || []).filter(entry => entry && entry.enabled !== false).map(compile);
    const sentence = words.join(' ');
    // How rare each keyword word is across all answers: a word found in one answer says more than a word found in all of them.
    const spread = new Map();
    for (const item of usable) for (const word of new Set(item.phrases.flat())) spread.set(word, (spread.get(word) || 0) + 1);
    const scored = usable.map(item => {
        if (item.title && item.title === sentence) return { item, score: 100, hint: 0 }; // the title itself (a quick-question button)
        const hits = item.phrases.map(phrase => phraseScore(phrase, words)).filter(score => score > 0).sort((a, b) => b - a);
        const score = hits.length ? hits[0] + Math.min(hits.length - 1, 3) * 0.3 : 0;
        let hint = 0;
        for (const word of new Set(item.phrases.flat())) {
            if (GENERIC.has(word) || !words.some(found => wordMatch(word, found))) continue;
            hint += Math.log(1 + usable.length / (spread.get(word) || 1));
        }
        return { item, score, hint };
    });
    const order = (a, b) => (b.score - a.score) || (Number(b.item.entry.hits || 0) - Number(a.item.entry.hits || 0)) || (Number(a.item.entry.id || 0) - Number(b.item.entry.id || 0));
    const winner = [...scored].sort(order)[0];
    const confident = winner && winner.score >= MATCH_THRESHOLD;
    const suggestions = scored
        .filter(row => row !== (confident ? winner : null) && row.hint >= 1)
        .sort((a, b) => (b.hint + b.score) - (a.hint + a.score))
        .slice(0, 3).map(row => row.item.entry);
    return confident ? { best: winner.item.entry, score: winner.score, suggestions } : { best: null, score: winner ? winner.score : 0, suggestions };
}

// Keeps the older name: the best answer or null.
export function matchKnowledgeBase(text, entries) {
    return rankKnowledge(text, entries).best;
}

// ---------- asking for a person ----------
const HUMAN_PATTERNS = [
    /\b(talk|speak|chat|connect|transfer|escalate)\b.{0,14}\b(to|with)\b.{0,14}\b(person|human|agent|staff|team|admin|administrator|someone|somebody|representative|operator|officer)\b/,
    /\b(contact|reach|call|email)\b.{0,10}\b(support|staff|team|admin|administrator|agent|human)\b/,
    /\b(real|live|actual)\b.{0,3}\b(person|human|agent|people)\b/,
    /\b(need|want|get)\b.{0,6}\b(human|person|agent)\b/,
    /\b(customer care|customer service|human please|human support)\b/,
    /\b(kenek|minisek|manussayek|staff|team|admin|officer)\b.{0,6}\bekka\b/
];
/** True when the person clearly asks for a human ("talk to a person", "real agent please"): the chat then goes straight to the team. */
export function wantsHuman(text) {
    const clean = normalizeText(text);
    return clean.length >= 5 && clean.length <= 200 && HUMAN_PATTERNS.some(pattern => pattern.test(clean));
}

// ---------- small talk ----------
// Greetings, thanks, "ok" and "who are you" are not questions: the bot answers them kindly instead of counting a "no answer" miss.
// A message is small talk only when it is made of these words and plain filler, so "hi i cannot login" still goes to the knowledge base.
const FILLER = new Set('there team sir madam miss bro machan aiya akka support all everyone again bot assistant so much very a lot you it for your help the mate dear please pls plz me the one'.split(' '));
const SMALL_TALK = [
    { id: 'thanks', phrases: ['thanks', 'thank you', 'thankyou', 'thank u', 'thx', 'ty', 'tnx', 'istuti', 'istuthi', 'istuthiyi', 'sthuthi', 'sthuthiyi', 'stuti', 'ස්තූතියි'],
        reply: 'You are welcome! If anything else comes up, write it here.' },
    { id: 'bye', phrases: ['bye', 'goodbye', 'see you', 'good night', 'cya', 'ok bye', 'bye bye'], reply: 'Goodbye! Write here any time you need help.' },
    { id: 'greet', phrases: ['hi', 'hii', 'hiii', 'hello', 'helo', 'hey', 'heyy', 'hallo', 'ayubowan', 'good morning', 'good afternoon', 'good evening', 'හායි', 'ආයුබෝවන්', 'හෙලෝ'],
        reply: 'Hi! Tell me what you need help with, for example "forgot password" or "link not working". If you would rather talk to a person, press "Talk to the support team".' },
    { id: 'ack', phrases: ['ok', 'okay', 'okk', 'k', 'kk', 'cool', 'great', 'nice', 'got it', 'alright', 'fine', 'hari', 'honda', 'sure', 'understood'],
        reply: 'Great! Is there anything else I can help with?' },
    { id: 'who', phrases: ['who are you', 'are you a bot', 'are you human', 'are you real', 'are you a robot', 'what are you', 'bot ekak da', 'who is this'],
        reply: 'I am the ULLMS support assistant, an automated helper. I answer common questions about accounts, links and settings. For anything else press "Talk to the support team" and a person will reply.' },
    { id: 'menu', phrases: ['help', 'menu', 'options', 'what can you do', 'how can you help', 'topics'],
        reply: 'I can help with: forgot password, sign-in and locked accounts, sign-up, changing your department or degree, missing or broken links, finding notes, pins, language and theme, and deleting your account. Write one of these, or press "Talk to the support team".' }
];
const SMALL_TALK_WORDS = new Set([...FILLER, ...SMALL_TALK.flatMap(item => item.phrases.flatMap(phrase => phrase.split(' ')))]);

export function smallTalkReply(text) {
    const words = normalizeText(text).split(' ').filter(Boolean);
    if (!words.length || words.length > 6) return null;
    if (!words.every(word => SMALL_TALK_WORDS.has(word))) return null;
    const sentence = ' ' + words.join(' ') + ' ';
    const hit = SMALL_TALK.find(item => item.phrases.some(phrase => sentence.includes(' ' + phrase + ' ')));
    return hit ? hit.reply : null;
}

// ---------- what the bot does with one message ----------
export const NO_MATCH_REPLY = 'I could not find an answer for that. Try a few key words, for example "forgot password" or "link not working", or press "Talk to the support team" and a person will help you.';
export const HUMAN_REPLY = 'Of course. I passed your chat to the support team. A person will reply here.';
export const SUGGEST_LINE = 'Did you mean one of these? Tap one:';

/** The "Did you mean" bot text. Each suggestion is on its own line starting with "• " (the widget turns those lines into buttons). */
export function suggestionReply(entries) {
    const titles = entries.map(entry => String(entry.title ?? '').trim()).filter(Boolean).slice(0, 3);
    return titles.length ? `${SUGGEST_LINE}\n${titles.map(title => '• ' + title).join('\n')}\nOr press "Talk to the support team".` : NO_MATCH_REPLY;
}

/**
 * Decides what the bot does with a message. Pure: the caller saves the messages and counts the misses.
 *   { type: 'human' }                    the person asked for a human: hand the chat to the team
 *   { type: 'answer', entry }            a staff answer matched
 *   { type: 'small', reply }             greeting / thanks / ok
 *   { type: 'miss', suggestions }        no answer; `suggestions` may hold the nearest ones
 * The staff answers are tried before small talk, so "hi, forgot password" is answered; asking for a person comes first of all.
 */
export function planBotReply(text, entries) {
    if (wantsHuman(text)) return { type: 'human' };
    const ranked = rankKnowledge(text, entries);
    if (ranked.best) return { type: 'answer', entry: ranked.best };
    const reply = smallTalkReply(text);
    if (reply) return { type: 'small', reply };
    return { type: 'miss', suggestions: ranked.suggestions };
}

// Higher number = answered sooner. Students come first; a locked-out person writing as a guest still ranks well.
export function computePriority({ isStudent, category, repeatContact = false }) {
    // Guests with account lock-outs still need a meaningful place in the queue; do not bury them below every student chat.
    let priority = isStudent ? 50 : 30;
    if (category === 'account') priority += 20;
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
