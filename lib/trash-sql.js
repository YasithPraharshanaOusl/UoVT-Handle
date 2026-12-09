// The Recycle bin keeps a copy of every row an admin deletes, so it can be put back for 30 days.
// A delete and its copy happen in ONE statement (a data-modifying CTE): either both happen or neither does, and no extra round trip is needed.
// Use:  `WITH gone AS (DELETE FROM t AS x WHERE ... RETURNING x.*) ${trashCopy('kind', 'gone.name')} SELECT id FROM gone`
import { deleteIntoTrashMysql } from './mysql-queries.js';

export const TRASH_DAYS = 30;

/** The second half of the CTE: copies the deleted rows (`gone`) into portal_trash. `extra` is an optional jsonb expression merged into the snapshot. */
export function trashCopy(kind, labelExpr, extra = '') {
    return `, saved AS (INSERT INTO portal_trash (kind, label, snapshot)
                SELECT '${kind}', LEFT(COALESCE(${labelExpr}, ''), 200), to_jsonb(gone)${extra ? ` || ${extra}` : ''} FROM gone RETURNING id)`;
}

/**
 * Deletes the rows of `table` that match `where` and copies them into the bin: one statement on PostgreSQL (the CTE above), one transaction on MySQL / MariaDB
 * (database/README.md: MySQL cannot change data inside a WITH). `labelColumn` is the column the bin shows as the name. Answers the rows { id } that were deleted.
 */
export function deleteIntoTrash(pool, { table, alias, where, params, kind, labelColumn }) {
    if (typeof pool.custom === 'function') {
        return pool.custom(ctx => deleteIntoTrashMysql(ctx, { table, alias, where, params, kind, label: row => row[labelColumn] }));
    }
    return pool.query(
        `WITH gone AS (DELETE FROM ${table} AS ${alias} WHERE ${where} RETURNING ${alias}.*) ${trashCopy(kind, `gone.${labelColumn}`)} SELECT id FROM gone`,
        params
    );
}
