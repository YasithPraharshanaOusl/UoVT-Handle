// Strict input readers for the JSON API (api/*). Rule: a value is accepted only when it is exactly the right kind.
// Number(...) is NOT used on request data, because Number(true) is 1, Number([5]) is 5, Number(" 7 ") is 7 and Number("1e1") is 10.

/** A positive whole number given as a number or as plain digits ("12"). Anything else (true, [5], " 7 ", "1e1", 1.5, 0, -1) -> null. */
export function parseId(value) {
    if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null;
    if (typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value)) {
        const number = Number(value);
        return Number.isSafeInteger(number) ? number : null;
    }
    return null;
}

/** true / false / "true" / "false" -> a boolean. Anything else (1, "yes", undefined) -> null. */
export function parseFlag(value) {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return null;
}

/** A trimmed string cut to `max` characters. A value that is not a string (object, number, array) becomes ''. */
export function cleanString(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** A whole number inside [min, max], from a number or plain digits; otherwise `fallback`. */
export function parseBounded(value, { min = 1, max, fallback }) {
    const number = typeof value === 'number' ? value : (typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : NaN);
    if (!Number.isInteger(number)) return fallback;
    return Math.min(Math.max(number, min), max);
}
