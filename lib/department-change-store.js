// Department change requests (N-07): the student asks, the admin approves or declines. One open request per student; a new one
// replaces the open one. Approving saves the requested organisation part with the normal profile update (lib/department-change.js).
import { mergeDepartmentChange } from './department-change.js';

export function createDepartmentChangeStore({ getPool, ensurePlatformSchema, getStudentProfile, updateStudentProfile, createNotification }) {
    /** Store (or replace) the open request of a student. */
    async function requestDepartmentChange(username, change, { fromLabel = '', toLabel = '' } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_department_change_requests (username, change, from_label, to_label)
             SELECT student.username, $2::jsonb, $3, $4 FROM portal_users AS student WHERE student.username = $1
             ON CONFLICT (username) WHERE status = 'pending'
             DO UPDATE SET change = EXCLUDED.change, from_label = EXCLUDED.from_label, to_label = EXCLUDED.to_label, created_at = NOW()
             RETURNING id`,
            [username, JSON.stringify(change), String(fromLabel).slice(0, 300), String(toLabel).slice(0, 300)]
        );
        if (result.rowCount !== 1) return false;
        if (createNotification) {
            await createNotification({
                audience: 'admin', kind: 'department-change', severity: 'info',
                title: 'A student asked to change the department',
                message: `${username} asked to move to ${String(toLabel).slice(0, 200)}. Open Students > Student settings to approve or decline.`,
                dedupeKey: `department-change:${username}`
            }).catch(() => {});
        }
        return true;
    }

    async function getPendingDepartmentChanges() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT request.id, request.username, request.from_label, request.to_label, request.created_at, student.display_name
             FROM portal_department_change_requests AS request
             JOIN portal_users AS student ON student.username = request.username
             WHERE request.status = 'pending' ORDER BY request.created_at LIMIT 200`
        );
        return result.rows;
    }

    /** The newest request of a student that still matters to them: open, or decided and not yet read. */
    async function getDepartmentChangeFor(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT id, status, from_label, to_label, created_at, decided_at
             FROM portal_department_change_requests
             WHERE username = $1 AND (status = 'pending' OR seen_at IS NULL)
             ORDER BY created_at DESC LIMIT 1`,
            [username]
        );
        return result.rows[0] || null;
    }

    /** The student has read the outcome: it is not shown again. */
    async function markDepartmentChangeSeen(username) {
        await ensurePlatformSchema();
        await getPool().query(
            `UPDATE portal_department_change_requests SET seen_at = NOW() WHERE username = $1 AND status <> 'pending' AND seen_at IS NULL`,
            [username]
        );
    }

    /** Approve or decline the open request with this id. Returns { ok, reason? }. Approving saves the change; if that fails the request stays open. */
    async function decideDepartmentChange(id, decision, actor = 'admin') {
        await ensurePlatformSchema();
        if (decision !== 'approved' && decision !== 'declined') return { ok: false, reason: 'decision' };
        const found = await getPool().query(
            `SELECT id, username, change FROM portal_department_change_requests WHERE id = $1 AND status = 'pending'`, [id]
        );
        const request = found.rows[0];
        if (!request) return { ok: false, reason: 'gone' };
        if (decision === 'approved') {
            const row = await getStudentProfile(request.username);
            if (!row) return { ok: false, reason: 'gone' };
            try {
                const saved = await updateStudentProfile(request.username, mergeDepartmentChange(row, request.change));
                if (!saved) return { ok: false, reason: 'save' };
            } catch (error) {
                console.error('Department change could not be applied:', error.code || error.message);
                return { ok: false, reason: 'save' };
            }
        }
        const done = await getPool().query(
            `UPDATE portal_department_change_requests SET status = $2, decided_at = NOW(), decided_by = $3, seen_at = NULL
             WHERE id = $1 AND status = 'pending' RETURNING id`,
            [id, decision, String(actor).slice(0, 80)]
        );
        return done.rowCount === 1 ? { ok: true } : { ok: false, reason: 'gone' };
    }

    return { requestDepartmentChange, getPendingDepartmentChanges, getDepartmentChangeFor, markDepartmentChangeSeen, decideDepartmentChange };
}
