// Spam rules for the support chat. Pure functions, so they are easy to test and cost nothing to run.
// The only stored state is one tiny document per person (see support-store.js, collection support_spam), and MongoDB
// removes it by itself 24 hours after the last message (TTL index), so it never needs manual clean-up.
//
// What is checked, in order: muted? -> sending too fast? -> hourly cap -> same text again and again -> too many links
// -> obvious spam phrases / character floods. Content problems add a "strike"; three strikes mute the person for 15 minutes
// (doubling each time it happens again, up to about 4 hours).
import { createHash } from 'node:crypto';

export const SPAM_LIMITS = {
    minGapMs: { student: 1200, guest: 3000 },
    hourlyMessages: { student: 60, guest: 20 },
    maxLinks: { student: 2, guest: 1 },
    duplicateWindowMs: 10 * 60 * 1000,
    maxRepeats: 2,            // the same text may be sent twice; the third copy is blocked
    strikesToMute: 3,
    baseMuteMs: 15 * 60 * 1000,
    maxMuteDoublings: 4,
    stateTtlMs: 24 * 3600 * 1000
};

const SPAM_PHRASES = [
    'free followers', 'earn money fast', 'make money online', 'click here to claim', 'crypto giveaway', 'guaranteed profit',
    'casino bonus', 'bet now', 'buy cheap pills', 'viagra', 'telegram investment', 'whatsapp me for loans', 'adult content'
];
const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|xyz|top|club|site|online|link|ru|cn|tk)\b\S*/gi;

export const normalizeForHash = text => String(text ?? '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const hashText = text => createHash('sha1').update(normalizeForHash(text)).digest('hex').slice(0, 16);
export const countLinks = text => (String(text ?? '').match(URL_PATTERN) || []).length;

function contentProblem(text, kind) {
    const raw = String(text ?? '');
    if (countLinks(raw) > SPAM_LIMITS.maxLinks[kind]) return { reason: 'links', message: 'Please send fewer links in one message. Describe the problem in words and the team will ask for a link if needed.' };
    const lower = normalizeForHash(raw);
    if (SPAM_PHRASES.some(phrase => lower.includes(phrase))) return { reason: 'spam_words', message: 'That message looks like spam, so it was not sent.' };
    if (/(.)\1{14,}/u.test(raw)) return { reason: 'flood', message: 'Please write a normal message.' };
    const letters = raw.replace(/[^\p{L}]/gu, '');
    const upper = raw.replace(/[^\p{Lu}]/gu, '');
    if (letters.length >= 40 && upper.length / letters.length > 0.85) return { reason: 'shouting', message: 'Please turn off caps lock and try again.' };
    return null;
}

// state: the stored document for this person (or null). Returns { allowed, reason, message, retryAfter (seconds), state }.
export function evaluateSpam({ state = null, text, now = Date.now(), isStudent = false } = {}) {
    const kind = isStudent ? 'student' : 'guest';
    const current = {
        last_at: 0, last_hash: '', repeat: 0, window_start: now, window_count: 0, strikes: 0, mutes: 0, muted_until: 0, ...(state || {})
    };
    const next = { ...current };
    const blocked = (reason, message, retryAfter, strike = false) => {
        if (strike) {
            next.strikes += 1;
            if (next.strikes >= SPAM_LIMITS.strikesToMute) {
                const doublings = Math.min(next.mutes, SPAM_LIMITS.maxMuteDoublings);
                next.muted_until = now + SPAM_LIMITS.baseMuteMs * 2 ** doublings;
                next.mutes += 1;
                next.strikes = 0;
                return { allowed: false, reason: 'muted', message: 'Too many blocked messages. Chat is paused for a while.', retryAfter: Math.ceil((next.muted_until - now) / 1000), state: next };
            }
        }
        return { allowed: false, reason, message, retryAfter: Math.max(1, Math.ceil(retryAfter)), state: next };
    };

    if (current.muted_until > now) {
        return { allowed: false, reason: 'muted', message: 'Chat is paused for a short time because of repeated spam. Please try again later.', retryAfter: Math.ceil((current.muted_until - now) / 1000), state: next };
    }
    if (now - current.last_at < SPAM_LIMITS.minGapMs[kind]) {
        return blocked('too_fast', 'You are sending messages very quickly. Wait a moment and try again.', (SPAM_LIMITS.minGapMs[kind] - (now - current.last_at)) / 1000);
    }
    if (now - current.window_start >= 3600 * 1000) { next.window_start = now; next.window_count = 0; }
    if (next.window_count >= SPAM_LIMITS.hourlyMessages[kind]) {
        return blocked('hourly_cap', 'You have reached the hourly message limit. Please try again later.', (next.window_start + 3600 * 1000 - now) / 1000);
    }
    const hash = hashText(text);
    const sameAsLast = hash && hash === current.last_hash && now - current.last_at < SPAM_LIMITS.duplicateWindowMs;
    const repeat = sameAsLast ? current.repeat + 1 : 1;
    if (repeat > SPAM_LIMITS.maxRepeats) {
        return blocked('duplicate', 'You already sent that message. Please wait for a reply.', 30, true);
    }
    const problem = contentProblem(text, kind);
    if (problem) return blocked(problem.reason, problem.message, 5, true);

    next.last_at = now;
    next.last_hash = hash;
    next.repeat = repeat;
    next.window_count += 1;
    return { allowed: true, reason: null, message: '', retryAfter: 0, state: next };
}
