// Change who sees MANY resource links in one go (the "Change who sees them" panel of the admin's Resource links page).
// Pure: no database, no page. The rules live here once, so the store, the page and the tests agree.
//
// A link is in one of three states: Everyone, Only admin, or Selected places (universities, faculties, departments and degree courses).
// Four changes:
//   move     a link set for ANY of the FROM places is set for the TO places instead. A link set for none of the FROM places stays as it is.
//            (This is the "I set these for the department, now that the degrees exist, put them on the degree" change.)
//   add      the TO places are added to the links that are set for selected places.
//   remove   the FROM places are taken away. A link that would be left with nobody able to see it stays as it is.
//   replace  forget who sees each link and use Everyone, Only admin or the TO places.
// add, remove and move edit "selected places". A link that everyone sees, or only admin sees, has no places to edit, so it is left as it is and counted.
import { parseId } from './api-validate.js';

export const CHANGE_KINDS = Object.freeze(['move', 'add', 'remove', 'replace']);
export const REPLACE_MODES = Object.freeze(['public', 'admin', 'selected']);
export const BULK_AUDIENCE_ACTION = 'bulk-audience';
/** The most links one change may touch (the same limit as an import file). */
export const MAX_BULK_RESOURCES = 2000;

// key: the list name in a visibility choice and in the form field names; field: the form field name after "from" / "to".
export const PLACE_KINDS = Object.freeze([
    { key: 'universityIds', field: 'UniversityIds', one: 'university', many: 'universities', title: 'University' },
    { key: 'facultyIds', field: 'FacultyIds', one: 'faculty', many: 'faculties', title: 'Faculty' },
    { key: 'departmentIds', field: 'DepartmentIds', one: 'department', many: 'departments', title: 'Department' },
    { key: 'degreeCourseIds', field: 'DegreeCourseIds', one: 'degree', many: 'degrees', title: 'Degree' }
]);

export const emptyPlaces = () => ({ universityIds: [], facultyIds: [], departmentIds: [], degreeCourseIds: [] });
export const placeCount = places => PLACE_KINDS.reduce((sum, kind) => sum + (places?.[kind.key]?.length || 0), 0);
export const hasPlaces = places => placeCount(places) > 0;

const byNumber = (a, b) => Number(a) - Number(b);

/** Ids from a form (one value or many) as sorted, unique strings. null when anything in it is not a plain positive whole number. */
export function strictIds(value) {
    const raw = Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value];
    const ids = [];
    for (const item of raw) {
        const id = typeof item === 'string' || typeof item === 'number' ? parseId(item) : null;
        if (id === null) return null;
        ids.push(String(id));
    }
    return [...new Set(ids)].sort(byNumber);
}

/** The ticked links of the list: one comma separated text or a list. null when something is not an id; more than the limit is cut off by the caller. */
export function readResourceIds(value) {
    const parts = (Array.isArray(value) ? value : [value]).flatMap(item => typeof item === 'string' ? item.split(',') : typeof item === 'number' ? [String(item)] : [])
        .map(part => part.trim()).filter(Boolean);
    return strictIds(parts);
}

/** `prefix` is 'from' or 'to': the four lists the picker sent (fromUniversityIds ... toDegreeCourseIds). null when one of them holds something that is not an id. */
export function readPlaces(body, prefix) {
    const places = emptyPlaces();
    for (const kind of PLACE_KINDS) {
        const ids = strictIds(body?.[prefix + kind.field]);
        if (ids === null) return null;
        places[kind.key] = ids;
    }
    return places;
}

/**
 * What the admin asked for, checked: { ok: true, change: { kind, mode, from, to } } or { ok: false, error }.
 * `mode` is only used by replace ('public', 'admin' or 'selected').
 */
export function readChange(body) {
    const kind = CHANGE_KINDS.includes(body?.change) ? body.change : null;
    if (!kind) return { ok: false, error: 'Choose what to do with the selected links.' };
    const from = readPlaces(body, 'from');
    const to = readPlaces(body, 'to');
    if (!from || !to) return { ok: false, error: 'The places you ticked could not be read. Reload the page and try again.' };
    if (kind === 'replace') {
        const mode = REPLACE_MODES.includes(body?.replaceMode) ? body.replaceMode : null;
        if (!mode) return { ok: false, error: 'Choose Everyone, Only admin or the places that can see the links.' };
        if (mode === 'selected' && !hasPlaces(to)) return { ok: false, error: 'Tick at least one university, faculty, department or degree that can see the links.' };
        return { ok: true, change: { kind, mode, from: emptyPlaces(), to: mode === 'selected' ? to : emptyPlaces() } };
    }
    if ((kind === 'move' || kind === 'remove') && !hasPlaces(from)) return { ok: false, error: kind === 'move' ? 'Tick the places the links are set for now (From).' : 'Tick the places to stop showing the links to.' };
    if ((kind === 'move' || kind === 'add') && !hasPlaces(to)) return { ok: false, error: kind === 'move' ? 'Tick the places to move the links to (To).' : 'Tick the places to also show the links to.' };
    return { ok: true, change: { kind, mode: 'selected', from: kind === 'add' ? emptyPlaces() : from, to: kind === 'remove' ? emptyPlaces() : to } };
}

/** One link's audience: { mode: 'public' | 'admin' | 'selected', places }. Admin only wins over Everyone, as everywhere else. */
export function audienceState({ everyone = false, adminOnly = false, departmentIds = [], universityIds = [], facultyIds = [], degreeCourseIds = [] } = {}) {
    if (adminOnly) return { mode: 'admin', places: emptyPlaces() };
    if (everyone) return { mode: 'public', places: emptyPlaces() };
    const list = ids => [...new Set(ids.map(String))].sort(byNumber);
    return { mode: 'selected', places: { universityIds: list(universityIds), facultyIds: list(facultyIds), departmentIds: list(departmentIds), degreeCourseIds: list(degreeCourseIds) } };
}

const sameList = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);
export const samePlaces = (a, b) => PLACE_KINDS.every(kind => sameList(a[kind.key], b[kind.key]));
const overlaps = (a, b) => PLACE_KINDS.some(kind => a[kind.key].some(id => b[kind.key].includes(id)));
const without = (places, taken) => Object.fromEntries(PLACE_KINDS.map(kind => [kind.key, places[kind.key].filter(id => !taken[kind.key].includes(id))]));
const withAdded = (places, added) => Object.fromEntries(PLACE_KINDS.map(kind => [kind.key, [...new Set([...places[kind.key], ...added[kind.key]])].sort(byNumber)]));

/**
 * What one change does to one link. Returns { result, next }:
 *   changed         next is the new audience
 *   same            the link already is the way the change wants it
 *   notSelected     add / remove / move on a link that everyone, or only admin, sees: left as it is
 *   notInFrom       move / remove on a link that is set for none of the FROM places: left as it is
 *   wouldBeEmpty    remove would leave nobody able to see the link: left as it is
 */
export function changeAudience(current, change) {
    if (change.kind === 'replace') {
        const target = change.mode === 'public' ? audienceState({ everyone: true })
            : change.mode === 'admin' ? audienceState({ adminOnly: true })
                : { mode: 'selected', places: withAdded(emptyPlaces(), change.to) };
        const same = target.mode === current.mode && samePlaces(target.places, current.places);
        return { result: same ? 'same' : 'changed', next: same ? current : target };
    }
    if (current.mode !== 'selected') return { result: 'notSelected', next: current };
    if (change.kind !== 'add' && !overlaps(current.places, change.from)) return { result: 'notInFrom', next: current };
    const kept = change.kind === 'add' ? current.places : without(current.places, change.from);
    const places = change.kind === 'remove' ? kept : withAdded(kept, change.to);
    if (!hasPlaces(places)) return { result: 'wouldBeEmpty', next: current };
    const next = { mode: 'selected', places };
    return samePlaces(places, current.places) ? { result: 'same', next: current } : { result: 'changed', next };
}

/** The places a link has now that it will not have (and the ones it gets): { removed, added } as the same four lists. */
export function placeDifference(from, to) {
    const removed = emptyPlaces();
    const added = emptyPlaces();
    for (const kind of PLACE_KINDS) {
        removed[kind.key] = from.places[kind.key].filter(id => !to.places[kind.key].includes(id));
        added[kind.key] = to.places[kind.key].filter(id => !from.places[kind.key].includes(id));
    }
    return { removed, added };
}

const plural = (n, one, many) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** Names for a set of places, "A, B and 2 more". `names` maps kind key -> { id: name }. */
export function describePlaces(places, names = {}, limit = 3) {
    const labels = [];
    for (const kind of PLACE_KINDS) {
        for (const id of places?.[kind.key] || []) labels.push(`${names[kind.key]?.[id] || `${kind.title} ${id}`} (${kind.one})`);
    }
    if (labels.length <= limit) return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}` : labels[0] || 'no place';
    return `${labels.slice(0, limit).join(', ')} and ${labels.length - limit} more`;
}

/** The sentence the admin reads after a change: what happened, then why some links were left alone. */
export function summarizeChange(change, counts, names = {}) {
    const linkWord = n => plural(n, 'link', 'links');
    const to = describePlaces(change.to, names);
    const from = describePlaces(change.from, names);
    const asked = {
        move: `moved from ${from} to ${to}`,
        add: `now also shown to ${to}`,
        remove: `no longer shown to ${from}`,
        replace: change.mode === 'public' ? 'now shown to everyone' : change.mode === 'admin' ? 'now shown to admin only' : `now shown only to ${to}`
    }[change.kind];
    const lines = [];
    lines.push(counts.changed ? `${linkWord(counts.changed)} ${asked}.` : 'No link was changed.');
    const left = [];
    if (counts.same) left.push(`${linkWord(counts.same)} already ${counts.same === 1 ? 'was' : 'were'} set that way`);
    if (counts.notInFrom) left.push(`${linkWord(counts.notInFrom)} ${counts.notInFrom === 1 ? 'is' : 'are'} not set for ${from}`);
    if (counts.notSelected) left.push(`${linkWord(counts.notSelected)} ${counts.notSelected === 1 ? 'is' : 'are'} shown to everyone or to admin only, so there is no place to edit`);
    if (counts.wouldBeEmpty) left.push(`${linkWord(counts.wouldBeEmpty)} would have been left with nobody able to see ${counts.wouldBeEmpty === 1 ? 'it' : 'them'}`);
    if (counts.missing) left.push(`${linkWord(counts.missing)} could not be found any more`);
    if (left.length) lines.push(`Left as they were: ${left.join('; ')}.`);
    return lines.join(' ');
}

/** A user-facing problem with a request (shown to the admin as it is). Anything else that goes wrong is a server error. */
export class AudienceChangeError extends Error {
    constructor(message) { super(message); this.name = 'AudienceChangeError'; }
}
