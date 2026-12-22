// Structured correction feedback stored in the existing bounded review_note field.
const PREFIX = 'ullms-feedback-v1:';

export function encodeReviewFeedback(note, excerpt, submittedText) {
    const message = typeof note === 'string' ? note.trim() : '';
    const quote = typeof excerpt === 'string' ? excerpt : '';
    if (message.length < 2 || message.length > 1000) throw new TypeError('Write feedback of 2–1,000 characters.');
    if (!quote.trim()) {
        if (message.startsWith(PREFIX)) throw new TypeError('Use ordinary feedback text.');
        return message;
    }
    if (quote.length > 240 || !String(submittedText || '').includes(quote)) {
        throw new TypeError('Highlight up to 240 characters exactly as they appear in the submitted translation.');
    }
    const encoded = PREFIX + JSON.stringify({ note: message, excerpt: quote });
    if (encoded.length > 1000) throw new TypeError('Shorten the feedback or highlighted excerpt to fit the 1,000-character limit.');
    return encoded;
}

export function decodeReviewFeedback(value) {
    const raw = typeof value === 'string' ? value : '';
    if (raw.startsWith(PREFIX)) {
        try {
            const details = JSON.parse(raw.slice(PREFIX.length));
            if (typeof details.note === 'string' && typeof details.excerpt === 'string') {
                return { note: details.note, excerpt: details.excerpt };
            }
        } catch { /* Legacy/plain text remains readable. */ }
    }
    return { note: raw, excerpt: '' };
}
