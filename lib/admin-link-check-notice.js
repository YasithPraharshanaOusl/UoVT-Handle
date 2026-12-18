// "Check all links" on the admin's Resource links page: what happens after the button is pressed.
//
// The answer to the button is a REDIRECT to the plain list, never the list drawn as the answer to the form. A page that is the answer to
// a form is sent again by the browser's Refresh (and by a script's location.reload()), and the check page reloaded itself when the check
// finished, so every finished check started the next one: progress, refresh, progress, refresh, for ever. After a redirect the list is an
// ordinary page that can be refreshed as often as anyone likes.
//
// The short note ("The link check is running…") travels in the address as a fixed word (?done=check-started), looked up in the table
// below, so nobody can put their own text on the page. The list's own filters travel with it, so the admin comes back to the same list.
// Pure: no database, no page.

/** The names of the list's filters, in the form and in the address. */
export const LIST_FILTER_KEYS = Object.freeze([
    'resourceSearch', 'resourceVisibility', 'resourceStatus', 'resourceCategory', 'resourceBatch', 'resourceUniversity',
    'resourceFaculty', 'resourceDepartment', 'resourceCourse', 'resourceSemester', 'resourceSort', 'resourcePage'
]);

/** word -> [text, colour]. */
export const LINK_CHECK_NOTICES = Object.freeze({
    'check-started': ['The link check is running in the background. This page shows the progress and the result; you can keep working.', 'success'],
    'check-running': ['A link check is already running. The progress is shown below.', 'success'],
    'check-empty': ['There are no links to check yet.', 'success'],
    'check-unavailable': ['The link check could not be started. Try again in a moment.', 'error']
});

/** The word for what the job said when it was asked to start: { started, total } or nothing at all (no job, or it failed). */
export function linkCheckNoticeKey(result) {
    if (!result || result.unavailable) return 'check-unavailable';
    if (!result.started) return 'check-running';
    return Number(result.total) > 0 ? 'check-started' : 'check-empty';
}

/**
 * The address of the list: `path`, the filters found in `source` (the form that was sent, or the address that was asked for), and the
 * word of the note to show. Only the known filters travel, each as plain short text; an empty one or "all" is left out.
 */
export function linksAddress(path, source = {}, notice = '') {
    const params = new URLSearchParams();
    for (const key of LIST_FILTER_KEYS) {
        const value = typeof source?.[key] === 'string' ? source[key].trim().slice(0, 100) : '';
        if (!value || value === 'all' || (key === 'resourcePage' && value === '1')) continue;
        params.set(key, value);
    }
    if (Object.hasOwn(LINK_CHECK_NOTICES, notice)) params.set('done', notice);
    const text = params.toString();
    return path + (text ? `?${text}` : '');
}

/** The note an address asks for: { message, messageType }, both empty when there is none or the word is not one of ours. */
export function readLinkCheckNotice(query) {
    const word = typeof query?.done === 'string' ? query.done : '';
    if (!Object.hasOwn(LINK_CHECK_NOTICES, word)) return { message: '', messageType: '' };
    const [message, messageType] = LINK_CHECK_NOTICES[word];
    return { message, messageType };
}
