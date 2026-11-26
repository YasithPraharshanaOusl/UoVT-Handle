// "Sort by" on Admin > Resource links. The order is chosen from a fixed list: the word from the address bar picks one of these SQL texts,
// and nothing else is ever put into the query. Every order ends with the id, so a page never repeats or skips a link.
// "Problems first" uses COALESCE: a link never checked has no status (NULL), and NULL sorts first in a DESC order.

const LIVE_REPORTS = `(SELECT COUNT(*) FROM portal_link_reports AS report WHERE report.resource_id = resource.id AND report.status IN ('open', 'reviewing'))`;

export const RESOURCE_SORTS = Object.freeze({
    category: Object.freeze({ id: 'category', label: 'Category and semester', sql: 'resource.category, resource.semester, LOWER(resource.subject_title), resource.id' }),
    subject: Object.freeze({ id: 'subject', label: 'Subject A to Z', sql: 'LOWER(resource.subject_title), LOWER(resource.link_label), resource.id' }),
    newest: Object.freeze({ id: 'newest', label: 'Newest added', sql: 'resource.created_at DESC, resource.id DESC' }),
    oldest: Object.freeze({ id: 'oldest', label: 'Oldest added', sql: 'resource.created_at ASC, resource.id ASC' }),
    problems: Object.freeze({ id: 'problems', label: 'Problems first', sql: `COALESCE(resource.link_status = 'broken', FALSE) DESC, ${LIVE_REPORTS} DESC, LOWER(resource.subject_title), resource.id` })
});

export const DEFAULT_SORT = 'category';

/** The sort id for a word from the address bar; anything unknown (or a trick such as "constructor") is the default. */
export function readSort(value) {
    return typeof value === 'string' && Object.hasOwn(RESOURCE_SORTS, value) ? value : DEFAULT_SORT;
}

/** The ORDER BY text (without the words ORDER BY) for a sort id. */
export function orderBySql(value) {
    return RESOURCE_SORTS[readSort(value)].sql;
}
