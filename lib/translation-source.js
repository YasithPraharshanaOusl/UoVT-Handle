// Only flag obvious non-language strings. Never delete records or infer duplicate context.
export function isNonTranslatableSource(source) {
    const text = typeof source === 'string' ? source.trim() : '';
    if (!text || !/\p{L}/u.test(text)) return true;
    return /^\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(text) ||
        /^(?:https?:\/\/|\/)[^\s]+$/.test(text);
}
