// Translation checks: a changed brand blocks saving; everything else is only a warning.
const BRANDS = ['University Learning Links Management Space', 'ULLMS'];

export function brandError(source, translation) {
    const lost = translation.trim() && BRANDS.find(brand => source.includes(brand) && !translation.includes(brand));
    return lost ? `Keep "${lost}" exactly as written; it is never translated.` : '';
}

export function qualityWarnings(source, translation) {
    if (!translation.trim()) return [];
    const warnings = [];
    if (translation !== translation.trim() && source === source.trim()) warnings.push('Remove the spaces at the start or end.');
    if (translation.includes('\uFFFD')) warnings.push('The text contains a broken character (U+FFFD).');
    // A Sinhala vowel sign or al-lakuna cannot start a word.
    if (/(^|\s)[\u0DCA-\u0DDF\u0DF2\u0DF3]/u.test(translation)) warnings.push('A Sinhala vowel sign has no base letter.');
    if (/(^|\s)(\p{L}[\p{L}\p{M}\u200D]+)\s+\2(?=\s|$)/u.test(translation)) warnings.push('A word is repeated.');
    const numbers = value => (value.replace(/\{[^}]*\}/g, '').match(/\d+/g) || []).sort().join();
    if (numbers(source) !== numbers(translation)) warnings.push('The numbers differ from the English source.');
    return warnings;
}
