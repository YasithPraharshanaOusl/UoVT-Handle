import { brandError, qualityWarnings } from './translation-quality.js';

const PLACEHOLDER = /\{[A-Za-z][A-Za-z0-9_-]*\}/g;
const MAX_LENGTH = 4000;

function placeholders(value) {
    const counts = new Map();
    for (const token of String(value || '').match(PLACEHOLDER) || []) counts.set(token, (counts.get(token) || 0) + 1);
    return counts;
}

export function validateTranslationDraft({ sourceText, translation, requireText = false } = {}) {
    if (typeof sourceText !== 'string' || !sourceText.trim()) return { error: 'The English source phrase is unavailable.' };
    if (typeof translation !== 'string') return { error: 'Enter a translation before saving.' };
    if (translation.length > MAX_LENGTH) return { error: 'Translations must be 4,000 characters or fewer.' };
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(translation)) return { error: 'Remove unsupported control characters from the translation.' };
    if (requireText && !translation.trim()) return { error: 'Complete this translation before submitting the task.' };
    const sourceTokens = placeholders(sourceText);
    const targetTokens = placeholders(translation);
    const missing = [...sourceTokens].filter(([token, count]) => (targetTokens.get(token) || 0) < count).map(([token]) => token);
    const added = [...targetTokens].filter(([token, count]) => (sourceTokens.get(token) || 0) < count).map(([token]) => token);
    if (missing.length || added.length) {
        const detail = [
            missing.length ? 'Missing: ' + missing.join(', ') : '',
            added.length ? 'Unexpected: ' + added.join(', ') : ''
        ].filter(Boolean).join('. ');
        return { error: 'Keep every placeholder exactly as it appears in the English source. ' + detail };
    }
    const markup = value => value.match(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*?)?\s*\/?>/g) || [];
    if (JSON.stringify(markup(sourceText)) !== JSON.stringify(markup(translation))) {
        return { error: 'Keep HTML markup exactly as it appears in the English source.' };
    }
    const brand = brandError(sourceText, translation);
    if (brand) return { error: brand };
    return {
        value: translation,
        warnings: [
            ...(translation.trim() && translation.trim() === sourceText.trim()
                ? ['This translation is identical to the English source. Check that this is intentional.'] : []),
            ...qualityWarnings(sourceText, translation)
        ]
    };
}

export function validateTranslatorAccount({ username, displayName, email = '', password, languageCodes = [] } = {}) {
    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';
    const codes = [...new Set((Array.isArray(languageCodes) ? languageCodes : [languageCodes])
        .filter(code => typeof code === 'string').map(code => code.trim().toLowerCase()).filter(Boolean))];
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(cleanUsername)) return { error: 'Use a username of 3–40 letters, numbers, dots, underscores or hyphens.' };
    if (cleanName.length < 2 || cleanName.length > 80) return { error: 'Enter a display name between 2 and 80 characters.' };
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { error: 'Enter a valid email address or leave it blank.' };
    if (cleanPassword.length < 12 || cleanPassword.length > 128 || !/[A-Za-z]/.test(cleanPassword) || !/[0-9]/.test(cleanPassword)) {
        return { error: 'Use a temporary password of at least 12 characters containing letters and numbers.' };
    }
    if (!codes.length || codes.length > 20 || codes.some(code => !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(code))) {
        return { error: 'Assign at least one valid target language to this Translator.' };
    }
    return { value: { username: cleanUsername, displayName: cleanName, email: cleanEmail, password: cleanPassword, languageCodes: codes } };
}
