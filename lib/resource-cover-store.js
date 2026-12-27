import { randomUUID } from 'node:crypto';
import { resolveResourceCover } from './resource-cover-provider.js';

export const COVER_MODES = ['missing', 'failed', 'unsupported', 'refresh', 'selected'];
const BATCH_SIZE = 2;
const LOCK = 'resource_cover_batch_lock';
const eligible = "active = TRUE AND admin_only = FALSE";
const manual = "COALESCE(subject_image_url, '') <> ''";
const modes = {
    missing: 'cover_status IS NULL',
    failed: "cover_status = 'failed'",
    unsupported: "cover_status IN ('unsupported', 'fallback')",
    refresh: "cover_status = 'generated'",
    selected: "cover_status IN ('failed', 'unsupported', 'fallback')"
};

export function validCoverSelection(mode, ids) {
    if (mode !== 'selected') return ids === undefined;
    return Array.isArray(ids) && ids.length > 0 && ids.length <= BATCH_SIZE &&
        ids.every(id => Number.isSafeInteger(id) && id > 0) && new Set(ids).size === ids.length;
}

export function createResourceCoverStore({ getPool, ensurePlatformSchema, clearMemo, resolve = resolveResourceCover }) {
    async function getResourceCoverCounts() {
        await ensurePlatformSchema();
        const { rows } = await getPool().query(
            `SELECT CASE WHEN ${manual} THEN 'manual' ELSE COALESCE(cover_status, 'pending') END AS status,
             COUNT(*) AS total FROM portal_resources WHERE ${eligible} GROUP BY 1`);
        const counts = { manual: 0, generated: 0, pending: 0, failed: 0, unsupported: 0, fallback: 0 };
        for (const row of rows) if (Object.hasOwn(counts, row.status)) counts[row.status] = Number(row.total);
        return counts;
    }

    async function getResourceCoverIssues() {
        await ensurePlatformSchema();
        const { rows } = await getPool().query(`SELECT id, subject_title, link_url, cover_status FROM portal_resources
            WHERE ${eligible} AND NOT (${manual}) AND cover_status IN ('failed', 'unsupported', 'fallback')
            ORDER BY id LIMIT 100`);
        return rows.map(row => {
            let host = '', kind = '';
            try {
                const url = new URL(row.link_url);
                host = url.hostname;
                if (host === 'drive.google.com' && /\/folders\//.test(url.pathname)) kind = 'Shared folder';
            } catch {}
            return { id: Number(row.id), title: row.subject_title, host, kind, status: row.cover_status };
        });
    }

    async function generateResourceCoverBatch({ mode, after, selectedIds }) {
        if (!COVER_MODES.includes(mode) || !Number.isSafeInteger(after) || after < 0 || !validCoverSelection(mode, selectedIds)) throw new TypeError('Invalid generation request.');
        await ensurePlatformSchema();
        const pool = getPool();
        const token = randomUUID();
        // One short database-backed lease across serverless instances, not an in-memory job.
        // A crash releases eligibility after 90 seconds. No transaction remains open during network I/O.
        await pool.query(`INSERT INTO portal_system_settings (setting_key, setting_value, updated_at)
            VALUES ($1, '', $2) ON CONFLICT DO NOTHING`, [LOCK, new Date(0)]);
        const claimed = await pool.query(`UPDATE portal_system_settings SET setting_value = $2, updated_at = $3
            WHERE setting_key = $1 AND updated_at < $4`, [LOCK, token, new Date(), new Date(Date.now() - 90000)]);
        if (claimed.rowCount !== 1) return { busy: true };
        try {
            const { rows } = await pool.query(`SELECT id, link_url, automatic_image_url FROM portal_resources
                WHERE ${eligible} AND NOT (${manual}) AND ${modes[mode]} AND ${mode === "selected" ? "id = ANY($1::BIGINT[])" : "id > $1"} ORDER BY id LIMIT $2`, [mode === "selected" ? selectedIds : after, BATCH_SIZE]);
            const items = await Promise.all(rows.map(async row => {
                let result;
                try { result = await resolve(row.link_url); } catch { result = { status: 'failed', url: null }; }
                // Never replace a previously saved real cover with a generic fallback.
                if (row.automatic_image_url?.startsWith('https://') && result.status !== 'generated') return { status: 'retained' };
                // Preserve an existing working cover if a refresh temporarily fails.
                const changed = await pool.query(`UPDATE portal_resources SET
                    automatic_image_url = CASE WHEN $3::TEXT IS NULL AND $4 = 'failed' THEN automatic_image_url ELSE $3 END,
                    cover_status = $4, cover_checked_at = $5
                    WHERE id = $1 AND link_url = $2 AND ${eligible} AND NOT (${manual})`,
                    [row.id, row.link_url, result.url, result.status, new Date()]);
                return { status: changed.rowCount ? result.status : 'skipped' };
            }));
            if (rows.length) clearMemo();
            if (mode === "selected") while (items.length < selectedIds.length) items.push({status:"skipped"});
            return { busy: false, next: rows.length ? Number(rows.at(-1).id) : after, done: mode === "selected" || rows.length < BATCH_SIZE, items };
        } finally {
            await pool.query(`UPDATE portal_system_settings SET setting_value = '', updated_at = $3
                WHERE setting_key = $1 AND setting_value = $2`, [LOCK, token, new Date(0)]);
        }
    }
    return { getResourceCoverCounts, getResourceCoverIssues, generateResourceCoverBatch };
}
