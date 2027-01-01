import { escapeHtml as e } from './html.js';
import { parseId } from './api-validate.js';

// Keys identify actual rows. Two programmes with the same title never share a key.
const levels = [
    ['u', 'University', 'university_id'],
    ['f', 'Faculty', 'faculty_id'],
    ['d', 'Department', 'department_id'],
    ['c', 'Degree', 'degree_course_id']
];

export async function grantOptions(db, resourceId) {
    const { rows } = await db.query(`SELECT u.id AS uid, u.name AS uname, u.active AS uactive,
        f.id AS fid, f.name AS fname, f.active AS factive,
        d.id AS did, d.name AS dname, d.active AS dactive,
        c.id AS cid, c.name AS cname, c.active AS cactive,
        EXISTS(SELECT 1 FROM portal_resource_scopes s WHERE s.resource_id=$1 AND s.university_id=u.id) AS uown,
        EXISTS(SELECT 1 FROM portal_resource_scopes s WHERE s.resource_id=$1 AND s.faculty_id=f.id) AS fown,
        EXISTS(SELECT 1 FROM portal_resource_departments s WHERE s.resource_id=$1 AND s.department_id=d.id) AS "down",
        EXISTS(SELECT 1 FROM portal_resource_scopes s WHERE s.resource_id=$1 AND s.degree_course_id=c.id) AS cown
        FROM portal_universities u LEFT JOIN portal_faculties f ON f.university_id=u.id
        LEFT JOIN portal_departments d ON d.faculty_id=f.id
        LEFT JOIN portal_degree_courses c ON c.department_id=d.id
        ORDER BY u.name, u.id, f.name, f.id, d.name, d.id, c.name, c.id`, [resourceId]);
    const options = new Map();
    for (const row of rows) {
        let active = true;
        const path = [];
        for (const [level, label] of levels) {
            const id = parseId(row[level + 'id']);
            if (!id) break;
            active = active && row[level + 'active'];
            path.push(row[level + 'name']);
            const key = level + ':' + id;
            options.set(key, { key, level, id, active, own: row[level + 'own'],
                title: label + ' · ' + path.join(' → ') + ' (#' + id + ')' });
        }
    }
    return [...options.values()];
}

export function grantEditor(resource, options) {
    if (resource.admin_only || resource.visible_to_all_departments || !options.length) return '';
    const existing = options.filter(item => item.own);
    return `<section class="rs-card rs-grants"><div class="rs-hero"><h2>Academic access · ${existing.length}</h2>
        <button type="button" data-open-grants class="admin-secondary-button" hidden>＋ Add access</button></div>
        <p>Share the original study period. For a different semester, use semester placements.</p>
        <details><summary>Current selections</summary><ul>${existing.map(item => `<li>${e(item.title)}${item.active ? '' : ' (inactive)'}</li>`).join('')}</ul></details>
        <a href="/team/resource-studio/library?edit=${Number(resource.id)}">Edit original access in Library</a>
        <dialog class="rs-place-panel" data-grants aria-labelledby="rs-grants-title">
        <header class="rs-hero"><h2 id="rs-grants-title">Add academic access</h2><button class="admin-secondary-button" data-close-grants type="button" aria-label="Close">×</button></header>
        <div class="rs-place-body">
        <p>Combine levels across universities. A whole university, faculty or department includes its future degrees. Current access stays in place.</p>
        <label>Search by campus, name or ID<input type="search" data-grant-search></label>
        <label>Level<select data-level><option value="">All levels</option>${levels.map(([k, label]) => `<option value="${k}">${label}</option>`).join('')}</select></label>
        <form method="POST" action="/team/resource-studio/access" id="rs-share">
        <input type="hidden" name="resource" value="${Number(resource.id)}"><input type="hidden" name="action" value="append-grants">
        ${options.filter(item => item.active && !item.own).map(item => `<label data-grant="${item.level}"><input type="checkbox" name="grant" value="${item.key}"><span>${e(item.title)}</span></label>`).join('')}
        </form><p data-no-grants hidden>No matching destinations.</p>
        </div><footer><span data-grant-total role="status"></span>
        <button type="button" data-show-selected class="admin-secondary-button">Review</button>
        <button type="submit" form="rs-share" class="admin-primary-button" hidden>Confirm access</button></footer></dialog></section>`;
}

// Append under the same resource lock as the placement editor. Never clear existing access on a share.
export async function appendGrants(pool, resourceId, raw) {
    const keys = [...new Set([].concat(raw ?? []))];
    if (!keys.length || keys.length > 500 || keys.some(key => typeof key !== 'string' || !/^[ufdc]:[1-9]\d*$/.test(key)))
        return { error: 'Choose 1 to 500 destinations.' };
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { rows: [resource] } = await client.query('SELECT admin_only, visible_to_all_departments FROM portal_resources WHERE id=$1 FOR UPDATE', [resourceId]);
        const choices = new Map((await grantOptions(client, resourceId)).map(item => [item.key, item]));
        if (!resource || resource.admin_only || resource.visible_to_all_departments || keys.some(k => !choices.get(k)?.active)) {
            await client.query('ROLLBACK');
            return { error: 'Access or the academic structure has changed. Reload before sharing.' };
        }
        let added = 0;
        for (const [level, , column] of levels) {
            const ids = keys.map(key => choices.get(key)).filter(item => item.level === level && !item.own).map(item => item.id);
            if (!ids.length) continue;
            const table = level === 'd' ? 'portal_resource_departments' : 'portal_resource_scopes';
            const result = await client.query(`INSERT INTO ${table} (resource_id, ${column})
                SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`, [resourceId, ids]);
            added += result.rowCount;
        }
        await client.query('COMMIT');
        return { added };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}
