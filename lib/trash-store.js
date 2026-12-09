// Recycle bin: list, restore and empty. What was deleted is copied in by the delete statements themselves (see lib/trash-sql.js).
import { TRASH_DAYS } from './trash-sql.js';

// kind -> where the row goes back, and what to call it on the page. Students are never kept here (their passwords must not be copied around).
export const TRASH_KINDS = {
    announcement: { table: 'portal_announcements', label: 'Announcement' },
    university: { table: 'portal_universities', label: 'University' },
    faculty: { table: 'portal_faculties', label: 'Faculty' },
    department: { table: 'portal_departments', label: 'Department' },
    degree_course: { table: 'portal_degree_courses', label: 'Degree' },
    resource_category: { table: 'portal_resource_categories', label: 'Category' },
    resource: { table: 'portal_resources', label: 'Resource link' }
};

const SKIPPED = { announcement: 'Students who had hidden it will see it again.', resource: 'Pins, ratings and click counts of this link are not restored.' };
export const restoreNote = kind => SKIPPED[kind] || '';

export function createTrashStore({ getPool, ensurePlatformSchema }) {
    let lastPurge = 0;

    /** Remove what is older than 30 days. Runs at most every 10 minutes. */
    async function purgeOldTrash(force = false) {
        if (!force && Date.now() - lastPurge < 10 * 60 * 1000) return 0;
        lastPurge = Date.now();
        await ensurePlatformSchema();
        const result = await getPool().query(`DELETE FROM portal_trash WHERE deleted_at < NOW() - ($1::INT * INTERVAL '1 day')`, [TRASH_DAYS]);
        return result.rowCount;
    }

    async function listTrash(kind = 'all') {
        await ensurePlatformSchema();
        await purgeOldTrash().catch(() => {});
        const wanted = Object.hasOwn(TRASH_KINDS, kind) ? kind : null;
        const result = await getPool().query(
            `SELECT id, kind, label, deleted_at, deleted_at + ($2::INT * INTERVAL '1 day') AS expires_at
             FROM portal_trash WHERE ($1::TEXT IS NULL OR kind = $1) ORDER BY deleted_at DESC, id DESC LIMIT 1000`,
            [wanted, TRASH_DAYS]
        );
        return result.rows;
    }

    async function countTrash() {
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT COUNT(*)::INT AS total FROM portal_trash');
        return result.rows[0]?.total || 0;
    }

    /** Put one deleted item back. Answers { ok: true, label } or { ok: false, reason }. */
    async function restoreTrash(id) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const found = await client.query('DELETE FROM portal_trash WHERE id = $1 RETURNING kind, label, snapshot', [id]);
            if (found.rowCount !== 1) { await client.query('ROLLBACK'); return { ok: false, reason: 'missing' }; }
            const { kind, label, snapshot } = found.rows[0];
            const spec = TRASH_KINDS[kind];
            if (!spec) { await client.query('ROLLBACK'); return { ok: false, reason: 'unknown', label }; }
            const { _departments: departments, _scopes: scopes, ...row } = snapshot;
            await client.query('SAVEPOINT restore');
            try {
                await client.query(`/*mysql:trash-restore-row*/ INSERT INTO ${spec.table} SELECT (jsonb_populate_record(NULL::${spec.table}, $1::jsonb)).*`, [JSON.stringify(row)]);
                if (kind === 'resource') await restoreResourceAudience(client, row.id, departments, scopes);
                if (kind === 'resource_category') await client.query('DELETE FROM portal_removed_categories WHERE slug = $1', [row.slug]);
            } catch (error) {
                await client.query('ROLLBACK TO SAVEPOINT restore');
                await client.query('ROLLBACK');
                if (error.code === '23503') return { ok: false, reason: 'parent', label };
                if (error.code === '23505') return { ok: false, reason: 'exists', label };
                throw error;
            }
            await client.query('COMMIT');
            return { ok: true, label, kind };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    // The departments and degree/faculty/university scopes a link was shown to; the ones that no longer exist are left out.
    async function restoreResourceAudience(client, resourceId, departments, scopes) {
        const ids = Array.isArray(departments) ? departments.map(Number).filter(Number.isInteger) : [];
        if (ids.length) {
            await client.query(
                `INSERT INTO portal_resource_departments (resource_id, department_id)
                 SELECT $1, department.id FROM portal_departments AS department WHERE department.id = ANY($2::BIGINT[]) ON CONFLICT DO NOTHING`,
                [resourceId, ids]
            );
        }
        if (Array.isArray(scopes) && scopes.length) {
            await client.query(
                `/*mysql:resource-scopes-restore*/ INSERT INTO portal_resource_scopes (resource_id, university_id, faculty_id, degree_course_id)
                 SELECT $1, scope.university_id, scope.faculty_id, scope.degree_course_id
                 FROM jsonb_to_recordset($2::jsonb) AS scope(university_id BIGINT, faculty_id BIGINT, degree_course_id BIGINT)
                 WHERE (scope.university_id IS NULL OR EXISTS (SELECT 1 FROM portal_universities WHERE id = scope.university_id))
                   AND (scope.faculty_id IS NULL OR EXISTS (SELECT 1 FROM portal_faculties WHERE id = scope.faculty_id))
                   AND (scope.degree_course_id IS NULL OR EXISTS (SELECT 1 FROM portal_degree_courses WHERE id = scope.degree_course_id))
                 ON CONFLICT DO NOTHING`,
                [resourceId, JSON.stringify(scopes)]
            );
        }
    }

    async function deleteForever(ids) {
        await ensurePlatformSchema();
        const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Number.isInteger);
        if (!list.length) return 0;
        const result = await getPool().query('DELETE FROM portal_trash WHERE id = ANY($1::BIGINT[])', [list]);
        return result.rowCount;
    }

    async function emptyTrash() {
        await ensurePlatformSchema();
        const result = await getPool().query('DELETE FROM portal_trash');
        return result.rowCount;
    }

    return { listTrash, countTrash, restoreTrash, deleteForever, emptyTrash, purgeOldTrash };
}
