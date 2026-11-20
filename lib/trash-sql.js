// The Recycle bin keeps a copy of every row an admin deletes, so it can be put back for 30 days.
// A delete and its copy happen in ONE statement (a data-modifying CTE): either both happen or neither does, and no extra round trip is needed.
// Use:  `WITH gone AS (DELETE FROM t AS x WHERE ... RETURNING x.*) ${trashCopy('kind', 'gone.name')} SELECT id FROM gone`
export const TRASH_DAYS = 30;

/** The second half of the CTE: copies the deleted rows (`gone`) into portal_trash. `extra` is an optional jsonb expression merged into the snapshot. */
export function trashCopy(kind, labelExpr, extra = '') {
    return `, saved AS (INSERT INTO portal_trash (kind, label, snapshot)
                SELECT '${kind}', LEFT(COALESCE(${labelExpr}, ''), 200), to_jsonb(gone)${extra ? ` || ${extra}` : ''} FROM gone RETURNING id)`;
}
