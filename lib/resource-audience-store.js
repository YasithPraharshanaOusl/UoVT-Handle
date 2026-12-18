// Change who sees MANY resource links in one transaction (the bulk bar of the admin's Resource links page), and the list of ids behind
// "select all N matching". The rules for one link are in lib/resource-audience-change.js; this file reads the links, applies the rules,
// and writes only what really changes: the two flags, and the rows of portal_resource_departments / portal_resource_scopes that are
// taken away or added. It is all or nothing: one failed statement leaves every link as it was.
import { parseId } from './api-validate.js';
import { assertScopesUsable } from './resource-scope.js';
import { buildResourceFilter } from './resource-admin-store.js';
import {
    MAX_BULK_RESOURCES, PLACE_KINDS, AudienceChangeError, audienceState, changeAudience, placeDifference
} from './resource-audience-change.js';

const flag = value => value === true || value === 1 || value === '1' || value === 't' || value === 'true';
const numbers = ids => ids.map(Number);
const INSERT_CHUNK = 400;
// Where each kind of place is stored: universities, faculties and degree courses are rows of portal_resource_scopes (one column each), departments have their own table.
const SCOPE_COLUMN = { universityIds: 'university_id', facultyIds: 'faculty_id', degreeCourseIds: 'degree_course_id' };

/** Every place the links will be shown to must exist and be switched on (a department also needs its faculty and university on). */
async function assertPlacesUsable(client, places) {
    try {
        await assertScopesUsable(client, { universityIds: numbers(places.universityIds), facultyIds: numbers(places.facultyIds), degreeCourseIds: numbers(places.degreeCourseIds) });
        if (places.departmentIds.length) {
            const found = await client.query(
                `SELECT department.id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                   AND department.id = ANY($1::BIGINT[])`,
                [numbers(places.departmentIds)]
            );
            if (found.rowCount !== places.departmentIds.length) throw new Error('One or more selected departments are not active.');
        }
    } catch (error) {
        // These sentences are written for the admin; any other error (a broken connection, say) is not.
        if (/^One or more selected (universities|faculties|degree courses|departments) are not active\.$/.test(String(error?.message))) throw new AudienceChangeError(error.message);
        throw error;
    }
}

const push = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };

export function createResourceAudienceStore({ getPool, ensurePlatformSchema }) {
    /** The ids of every link the admin's list matches (same filters as the list), at most MAX_BULK_RESOURCES + 1 so the caller can tell "too many". */
    async function getAdminResourceIds(options = {}) {
        await ensurePlatformSchema();
        const { whereSql, values } = buildResourceFilter(options);
        const result = await getPool().query(
            `SELECT resource.id
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
             LEFT JOIN portal_departments AS department ON department.id = access.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
             ${whereSql}
             GROUP BY resource.id
             ORDER BY resource.id
             LIMIT $${values.length + 1}`,
            [...values, MAX_BULK_RESOURCES + 1]
        );
        return result.rows.map(row => Number(row.id));
    }

    /**
     * Apply one change (see readChange in lib/resource-audience-change.js) to the links `resourceIds`.
     * Returns the counts { changed, same, notSelected, notInFrom, wouldBeEmpty, missing }. Throws AudienceChangeError for a request that cannot be done.
     */
    async function changeResourceAudience(resourceIds, change) {
        const ids = [...new Set((Array.isArray(resourceIds) ? resourceIds : []).map(parseId).filter(id => id !== null))];
        if (!ids.length) throw new AudienceChangeError('Choose at least one link.');
        if (ids.length > MAX_BULK_RESOURCES) throw new AudienceChangeError(`Change up to ${MAX_BULK_RESOURCES.toLocaleString('en-GB')} links at a time. Narrow the list and run it again.`);
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const showsToPlaces = change.kind === 'move' || change.kind === 'add' || (change.kind === 'replace' && change.mode === 'selected');
            if (showsToPlaces) await assertPlacesUsable(client, change.to);

            // Lock the links first, so two admins changing the same links cannot overwrite each other's rows.
            const found = await client.query(
                `SELECT id, visible_to_all_departments AS everyone, COALESCE(admin_only, FALSE) AS admin_only
                 FROM portal_resources WHERE id = ANY($1::BIGINT[]) ORDER BY id FOR UPDATE`,
                [ids]
            );
            const present = found.rows.map(row => Number(row.id));
            const counts = { changed: 0, same: 0, notSelected: 0, notInFrom: 0, wouldBeEmpty: 0, missing: ids.length - present.length };
            if (!present.length) { await client.query('ROLLBACK'); return counts; }

            const departmentRows = await client.query('SELECT resource_id, department_id FROM portal_resource_departments WHERE resource_id = ANY($1::BIGINT[])', [present]);
            const scopeRows = await client.query('SELECT resource_id, university_id, faculty_id, degree_course_id FROM portal_resource_scopes WHERE resource_id = ANY($1::BIGINT[])', [present]);
            const own = new Map(present.map(id => [id, { departmentIds: [], universityIds: [], facultyIds: [], degreeCourseIds: [] }]));
            for (const row of departmentRows.rows) own.get(Number(row.resource_id))?.departmentIds.push(row.department_id);
            for (const row of scopeRows.rows) {
                const places = own.get(Number(row.resource_id));
                if (!places) continue;
                if (row.university_id !== null && row.university_id !== undefined) places.universityIds.push(row.university_id);
                else if (row.faculty_id !== null && row.faculty_id !== undefined) places.facultyIds.push(row.faculty_id);
                else if (row.degree_course_id !== null && row.degree_course_id !== undefined) places.degreeCourseIds.push(row.degree_course_id);
            }

            // Decide link by link, and collect what has to be written (so it can be written in a few statements, not one per link).
            const plan = { everyone: [], adminOnly: [], selected: [], clearAll: [], remove: new Map(), add: Object.fromEntries(PLACE_KINDS.map(kind => [kind.key, []])) };
            for (const row of found.rows) {
                const id = Number(row.id);
                const before = audienceState({ everyone: flag(row.everyone), adminOnly: flag(row.admin_only), ...own.get(id) });
                const { result, next } = changeAudience(before, change);
                counts[result] += 1;
                if (result !== 'changed') continue;
                if (next.mode !== before.mode) {
                    // Another kind of audience (Everyone, Only admin, places): set the two flags, forget the old rows, write the new places.
                    (next.mode === 'public' ? plan.everyone : next.mode === 'admin' ? plan.adminOnly : plan.selected).push(id);
                    plan.clearAll.push(id);
                    for (const kind of PLACE_KINDS) for (const placeId of next.places[kind.key]) plan.add[kind.key].push([id, Number(placeId)]);
                } else {
                    const { removed, added } = placeDifference(before, next);
                    for (const kind of PLACE_KINDS) {
                        for (const placeId of removed[kind.key]) push(plan.remove, `${kind.key}:${placeId}`, id);
                        for (const placeId of added[kind.key]) plan.add[kind.key].push([id, Number(placeId)]);
                    }
                }
            }

            const setFlags = async (list, everyone, adminOnly) => {
                if (list.length) await client.query('UPDATE portal_resources SET visible_to_all_departments = $2, admin_only = $3 WHERE id = ANY($1::BIGINT[])', [list, everyone, adminOnly]);
            };
            await setFlags(plan.everyone, true, false);
            await setFlags(plan.adminOnly, false, true);
            await setFlags(plan.selected, false, false);
            if (plan.clearAll.length) {
                await client.query('DELETE FROM portal_resource_departments WHERE resource_id = ANY($1::BIGINT[])', [plan.clearAll]);
                await client.query('DELETE FROM portal_resource_scopes WHERE resource_id = ANY($1::BIGINT[])', [plan.clearAll]);
            }
            for (const [key, list] of plan.remove) {
                const [kindKey, placeId] = key.split(':');
                if (kindKey === 'departmentIds') await client.query('DELETE FROM portal_resource_departments WHERE department_id = $1 AND resource_id = ANY($2::BIGINT[])', [Number(placeId), list]);
                else await client.query(`DELETE FROM portal_resource_scopes WHERE ${SCOPE_COLUMN[kindKey]} = $1 AND resource_id = ANY($2::BIGINT[])`, [Number(placeId), list]);
            }
            for (const kind of PLACE_KINDS) {
                const rows = plan.add[kind.key];
                const table = kind.key === 'departmentIds' ? 'portal_resource_departments' : 'portal_resource_scopes';
                const column = kind.key === 'departmentIds' ? 'department_id' : SCOPE_COLUMN[kind.key];
                for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
                    const chunk = rows.slice(start, start + INSERT_CHUNK);
                    await client.query(
                        `INSERT INTO ${table} (resource_id, ${column}) VALUES ${chunk.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`).join(', ')}`,
                        chunk.flat()
                    );
                }
            }
            await client.query('COMMIT');
            return counts;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    return { getAdminResourceIds, changeResourceAudience };
}
