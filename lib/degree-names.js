// Degree names that change over time. A degree course keeps ONE database row for its whole life, and everything that matters
// (past papers, notes, representatives, students) points at that row, never at the name. So a rename or an extension of the
// name ("Bachelor of Technology in X" -> "Bachelor of Engineering Technology in X") moves nothing. The old names are kept on
// the row as `previous_names`, so a student who still knows the old name can recognise the degree, and the starter list loader
// never adds a second copy of a degree that was only renamed.
//
// Pure helpers only (no database), so they are easy to test.

export const MAX_PREVIOUS_NAMES = 10;
const NAME_MAX = 120;

/** White space collapsed and trimmed, cut to the name limit. */
export function tidyName(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** The key two spellings of the same name share: lower case, "&" = "and", no punctuation, single spaces. */
export function nameKey(value) {
    return tidyName(value).toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** A key for matching a department name: also without a leading "Department of" / "Faculty of". */
export function departmentKey(value) {
    return nameKey(value).replace(/^(department|dept|faculty) of /, '').replace(/^the /, '');
}

/** The previous names as a clean list: tidy, no empty, no copy (ignoring case and spacing), none equal to `currentName`, at most 10. */
export function cleanPreviousNames(values, currentName = '') {
    const list = Array.isArray(values) ? values : typeof values === 'string' ? values.split(/\r?\n/) : [];
    const seen = new Set([nameKey(currentName)]);
    const result = [];
    for (const item of list) {
        const name = tidyName(item);
        const key = nameKey(name);
        if (name.length < 2 || seen.has(key)) continue;
        seen.add(key);
        result.push(name);
        if (result.length >= MAX_PREVIOUS_NAMES) break;
    }
    return result;
}

/**
 * The previous names after a course is saved under `newName`. The name it had before joins the front of the list when it really
 * changed (a change of case or spacing only does not count), and a name that is current again leaves the list.
 *   `extra` = names the admin typed into the "Former names" box (null = the box was not on the form: keep what is stored)
 */
export function nextPreviousNames(oldName, newName, stored = [], extra = null) {
    const base = extra === null ? (Array.isArray(stored) ? stored : []) : cleanPreviousNames(extra, newName);
    const changed = nameKey(oldName) !== '' && nameKey(oldName) !== nameKey(newName);
    return cleanPreviousNames(changed ? [oldName, ...base] : base, newName);
}

/** "formerly A / B" for the sign-up and admin lists, or an empty string. Shows at most two names to stay short. */
export function formerlyLabel(previousNames) {
    const names = cleanPreviousNames(previousNames).slice(0, 2);
    return names.length ? `formerly ${names.join(' / ')}` : '';
}
