// The save of the "Change who sees these links" panel: read what the admin asked for, find the links (the ticked ones, or every link the
// list matches), run the change in one transaction and say in plain words what happened. The rules are in lib/resource-audience-change.js,
// the writes in lib/resource-audience-store.js. Returns { message, messageType } like every other admin action.
import {
    MAX_BULK_RESOURCES, AudienceChangeError, readChange, readResourceIds, summarizeChange
} from './resource-audience-change.js';

const fail = message => ({ message, messageType: 'error' });
const count = n => `${n.toLocaleString('en-GB')} ${n === 1 ? 'link' : 'links'}`;

/**
 * `matchFilter` is what the list was filtered by (the same object getAdminResources takes), used for "select all N matching".
 * `names` maps place ids to names for the sentence (see placeNames in lib/admin-links-bulk.js).
 */
export async function runBulkAudienceAction(store, body, { names = {}, matchFilter = {} } = {}) {
    const read = readChange(body);
    if (!read.ok) return fail(read.error);

    let ids;
    if (body?.selectMatching === '1') {
        ids = await store.getAdminResourceIds(matchFilter);
        if (ids.length > MAX_BULK_RESOURCES) {
            return fail(`More than ${MAX_BULK_RESOURCES.toLocaleString('en-GB')} links match this list. Narrow it (for example choose a category or a period) and try again.`);
        }
        // The page said how many links it showed. If the list is not the same any more, do not change something the admin did not see.
        const expected = Number(body?.expectedTotal);
        if (Number.isSafeInteger(expected) && expected > 0 && expected !== ids.length) {
            return fail(`The list changed while you were working: it showed ${count(expected)} and now matches ${count(ids.length)}. Nothing was changed. Check the list and try again.`);
        }
    } else {
        const ticked = readResourceIds(body?.resourceIds);
        if (ticked === null) return fail('The ticked links could not be read. Reload the page and try again.');
        if (ticked.length > MAX_BULK_RESOURCES) return fail(`Change up to ${MAX_BULK_RESOURCES.toLocaleString('en-GB')} links at a time.`);
        ids = ticked.map(Number);
    }
    if (!ids.length) return fail('Tick at least one link first.');

    try {
        const counts = await store.changeResourceAudience(ids, read.change);
        return { message: summarizeChange(read.change, counts, names), messageType: counts.changed ? 'success' : 'error' };
    } catch (error) {
        if (error instanceof AudienceChangeError) return fail(error.message);
        console.error('Bulk audience change failed:', error);
        return fail('The change could not be saved. No link was changed. Check the server log and try again.');
    }
}
