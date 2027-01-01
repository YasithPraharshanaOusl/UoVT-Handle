// Admin resource queries: the resource list (plain and paged), edit details, switch on / off, delete, and change who can see a
// resource (all students, departments, or a degree course / faculty / university, see lib/resource-scope.js).
// Moved out of portal-store.js. The store hands in the database pool, the schema check and the visibility checker it shares with the resource save.
import { scopeIdsOf, assertScopesUsable, replaceScopes } from './resource-scope.js';
import { trashCopy } from './trash-sql.js';
import { readBatch, sortBatches, NO_BATCH } from './resource-batch.js';
import { audienceClause, readSemesterFilter } from './resource-audience-filter.js';
import { orderBySql } from './resource-sort.js';

// Two more columns of the list: the names of the university / faculty / degree-course audiences, and the degree-course ids (for the edit form).
// (One query over the scopes with LEFT JOINs, not a derived table: MySQL / MariaDB cannot see the outer `resource` inside a derived table.)
const SCOPE_LABEL = `CASE WHEN scope.degree_course_id IS NOT NULL THEN 'Degree course · ' || scope_university.name || ' → ' || scope_faculty.name || ' → ' || scope_department.name || ' → ' || scope_course.name
                     WHEN scope.faculty_id IS NOT NULL THEN 'Faculty · ' || scope_university.name || ' → ' || scope_faculty.name
                     ELSE 'University · ' || scope_university.name END`;
const SCOPE_COLUMNS = `COALESCE((
            SELECT ARRAY_AGG(${SCOPE_LABEL} ORDER BY ${SCOPE_LABEL})
            FROM portal_resource_scopes AS scope
            LEFT JOIN portal_degree_courses AS scope_course ON scope_course.id = scope.degree_course_id
            LEFT JOIN portal_departments AS scope_department ON scope_department.id = scope_course.department_id
            LEFT JOIN portal_faculties AS scope_faculty ON scope_faculty.id = COALESCE(scope.faculty_id, scope_department.faculty_id)
            LEFT JOIN portal_universities AS scope_university ON scope_university.id = COALESCE(scope.university_id, scope_faculty.university_id)
            WHERE scope.resource_id = resource.id
        ), ARRAY[]::TEXT[]) AS scope_names,
        COALESCE((
            SELECT ARRAY_AGG(scope.degree_course_id ORDER BY scope.degree_course_id)
            FROM portal_resource_scopes AS scope
            WHERE scope.resource_id = resource.id AND scope.degree_course_id IS NOT NULL
        ), ARRAY[]::BIGINT[]) AS degree_course_ids`;

/**
 * The WHERE piece of the admin's link list for one set of filters, and its parameters (starting at $1, in the order they are used).
 * The list, its count and the list of ids for a bulk change all use it, so they always agree about which links "match".
 */
export function buildResourceFilter({ query = '', visibility = 'all', status = 'all', cover = 'all', category = '', batch = '', audience = null, semester = '' } = {}) {
    const normalizedQuery = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    const normalizedVisibility = ['all', 'public', 'selected', 'admin'].includes(visibility) ? visibility : 'all';
    const normalizedStatus = ['all', 'active', 'inactive', 'broken', 'broken-only', 'reported', 'duplicate', 'cross-university'].includes(status) ? status : 'all';

    const filterClauses = [];
    const values = [];

    if (normalizedQuery) {
        values.push(`%${normalizedQuery}%`);
        const pIdx = values.length;
        filterClauses.push(`(
            resource.subject_title ILIKE $${pIdx} OR
            resource.link_label ILIKE $${pIdx} OR
            resource.link_url ILIKE $${pIdx} OR
            resource.category ILIKE $${pIdx} OR
            COALESCE(resource.batch, '') ILIKE $${pIdx} OR
            COALESCE(department.name, '') ILIKE $${pIdx} OR
            COALESCE(faculty.name, '') ILIKE $${pIdx} OR
            COALESCE(university.name, '') ILIKE $${pIdx}
        )`);
    }

    if (normalizedVisibility === 'public') {
        filterClauses.push('resource.visible_to_all_departments = TRUE AND COALESCE(resource.admin_only, FALSE) = FALSE');
    } else if (normalizedVisibility === 'selected') {
        filterClauses.push('resource.visible_to_all_departments = FALSE AND COALESCE(resource.admin_only, FALSE) = FALSE');
    } else if (normalizedVisibility === 'admin') {
        filterClauses.push('COALESCE(resource.admin_only, FALSE) = TRUE');
    }

    if (normalizedStatus === 'active') {
        filterClauses.push('resource.active = TRUE');
    } else if (normalizedStatus === 'inactive') {
        filterClauses.push('resource.active = FALSE');
    } else if (normalizedStatus === 'broken') {
        filterClauses.push(`(resource.link_status = 'broken' OR EXISTS (SELECT 1 FROM portal_link_reports AS report WHERE report.resource_id = resource.id AND report.status IN ('open', 'reviewing')))`);
    } else if (normalizedStatus === 'broken-only') {
        filterClauses.push(`resource.link_status = 'broken'`);
    } else if (normalizedStatus === 'reported') {
        filterClauses.push(`EXISTS (SELECT 1 FROM portal_link_reports AS report WHERE report.resource_id = resource.id AND report.status IN ('open', 'reviewing'))`);
    }

    if (normalizedStatus === 'duplicate') filterClauses.push('EXISTS (SELECT 1 FROM portal_resources AS twin WHERE twin.link_url = resource.link_url AND twin.id <> resource.id)');
    if (normalizedStatus === 'cross-university' && process.env.RESOURCE_PLACEMENTS === 'on') filterClauses.push(`EXISTS (
        SELECT placement.resource_id FROM portal_resource_placements AS placement
        JOIN portal_departments AS placement_department ON placement_department.id = placement.department_id
        JOIN portal_faculties AS placement_faculty ON placement_faculty.id = placement_department.faculty_id
        WHERE placement.resource_id = resource.id GROUP BY placement.resource_id
        HAVING COUNT(DISTINCT placement_faculty.university_id) > 1)`);
    if (cover === 'manual') filterClauses.push("COALESCE(resource.subject_image_url, '') <> ''");
    else if (['pending','generated','failed','unsupported','fallback'].includes(cover)) {
        values.push(cover);
        filterClauses.push(`COALESCE(resource.subject_image_url, '') = '' AND COALESCE(resource.cover_status, 'pending') = $${values.length}`);
    }

    // Category and batch: batch only means something inside one category, so it is ignored when no category is chosen.
    const normalizedCategory = typeof category === 'string' ? category.trim().slice(0, 60) : '';
    if (normalizedCategory) {
        values.push(normalizedCategory);
        filterClauses.push(`resource.category = $${values.length}`);
        if (batch === NO_BATCH) {
            filterClauses.push('resource.batch IS NULL');
        } else {
            const wanted = readBatch(batch);
            if (wanted.ok && wanted.value) {
                values.push(wanted.value);
                filterClauses.push(`resource.batch = $${values.length}`);
            }
        }
    }

    const academicStart = filterClauses.length;
    const extra = [];
    // Where the link is set (university / faculty / department / degree: the most specific one asked for) and its semester or tab.
    if (audience && audience.id && /^[1-9][0-9]{0,17}$/.test(String(audience.id))) {
        const clause = audienceClause(audience.level, values.length + 1);
        if (clause) {
            values.push(String(audience.id));
            filterClauses.push(clause);
            const column = { university: 'pf.university_id', faculty: 'pd.faculty_id', department: 'p.department_id', course: 'p.degree_course_id' }[audience.level];
            extra.push(`${column} = $${values.length}`);
        }
    }
    if (semester === 'programme') {
        filterClauses.push('resource.semester IS NULL AND resource.study_year IS NULL');
    } else if (typeof semester === 'string' && /^year:[1-4]$/.test(semester)) {
        values.push(Number(semester.slice(5)));
        filterClauses.push(`resource.study_year = $${values.length}`);
        extra.push(`p.study_year = $${values.length}`);
    } else {
        const wantedSemester = readSemesterFilter(semester);
        if (wantedSemester !== null) {
            values.push(wantedSemester);
            filterClauses.push(`resource.semester = $${values.length}`);
            if (wantedSemester !== 0 && wantedSemester !== 9)
                extra.push(`(CASE WHEN p.semester >= 9 THEN p.semester + 1 ELSE p.semester END) = $${values.length}`);
        }
    }

    // Keep the campus AND semester on one row. A shared link in A/1 and B/3 must not match A/3.
    if (process.env.RESOURCE_PLACEMENTS === 'on' && extra.length && extra.length === filterClauses.length - academicStart) {
        const base = filterClauses.splice(academicStart).join(' AND ');
        filterClauses.push(`((${base}) OR EXISTS (SELECT 1 FROM portal_resource_placements p
            JOIN portal_departments pd ON pd.id = p.department_id
            JOIN portal_faculties pf ON pf.id = pd.faculty_id
            WHERE p.resource_id = resource.id AND ${extra.join(' AND ')}))`);
    }
    const whereSql = filterClauses.length ? `WHERE ${filterClauses.join(' AND ')}` : '';
    return { whereSql, values };
}

export function createResourceAdminStore({ getPool, ensurePlatformSchema, validateVisibility }) {
    async function getResourcePlacementPage(resourceId, { query = '', page = 1, pageSize = 5 } = {}) {
        const pool = getPool();
        const search = typeof query === 'string' ? query.trim().slice(0, 100) : '';
        const pattern = search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : '';
        const safePageSize = Math.min(Math.max(Number(pageSize) || 5, 1), 10);
        const safePage = Math.max(Number(page) || 1, 1);
        const contextFields = await pool.query(`SELECT COUNT(*)::INT AS fields FROM information_schema.columns
            WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'portal_resource_placements'
              AND column_name IN ('lecturer_assignment_id', 'curriculum_label')`);
        const hasContext = Number(contextFields.rows[0]?.fields) === 2;
        const base = `FROM portal_resource_placements AS placement
            JOIN portal_departments AS department ON department.id = placement.department_id
            JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
            JOIN portal_universities AS university ON university.id = faculty.university_id
            LEFT JOIN portal_degree_courses AS degree ON degree.id = placement.degree_course_id
            ${hasContext ? 'LEFT JOIN portal_lecturer_assignments AS assignment ON assignment.id = placement.lecturer_assignment_id LEFT JOIN portal_lecturers AS lecturer ON lecturer.id = assignment.lecturer_id' : ''}
            WHERE placement.resource_id = $1
              AND ($2 = '' OR university.name ILIKE $2 OR faculty.name ILIKE $2 OR department.name ILIKE $2
                   OR COALESCE(degree.name, '') ILIKE $2 ${hasContext ? "OR COALESCE(lecturer.display_name, '') ILIKE $2 OR COALESCE(placement.curriculum_label, '') ILIKE $2" : ''}
                   OR placement.subject_title ILIKE $2 OR COALESCE(placement.module_code, '') ILIKE $2
                   )`;
        const values = [resourceId, pattern];
        const totalResult = await pool.query(`SELECT COUNT(*)::INT AS total ${base}`, values);
        const total = Number(totalResult.rows[0]?.total) || 0;
        const pageCount = Math.max(1, Math.ceil(total / safePageSize));
        const effectivePage = Math.min(safePage, pageCount);
        const result = await pool.query(`SELECT placement.id, placement.department_id, placement.degree_course_id,
                placement.study_year, placement.semester, placement.subject_title, placement.module_code,
                ${hasContext ? 'placement.curriculum_label, lecturer.display_name AS lecturer_name,' : 'NULL AS curriculum_label, NULL AS lecturer_name,'}
                university.name AS university_name, faculty.name AS faculty_name, department.name AS department_name,
                degree.name AS degree_name
            ${base}
            ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name), LOWER(degree.name), placement.semester, placement.id
            LIMIT $3 OFFSET $4`, [resourceId, pattern, safePageSize, (effectivePage - 1) * safePageSize]);
        return { items: result.rows, total, page: effectivePage, pageSize: safePageSize, pageCount };
    }

    async function getAdminResources({ query = '', visibility = 'all', status = 'all', cover = 'all', category = '', batch = '', audience = null, semester = '', sort = 'category', page = null, pageSize = 25, paged = false } = {}) {
        await ensurePlatformSchema();
        const orderSql = orderBySql(sort);
        const pagedMode = paged || page !== null;
        const { whereSql, values } = buildResourceFilter({ query, visibility, status, cover, category, batch, audience, semester });

        if (!pagedMode) {
            const result = await getPool().query(
                `SELECT resource.id, resource.category, resource.semester, resource.study_year, resource.subject_title, resource.description,
                        resource.link_type, resource.link_label, resource.link_url,
                        resource.link_status, resource.link_status_code, resource.link_checked_at, resource.added_by, resource.added_role, resource.batch, resource.subject_image_url, resource.created_at, resource.automatic_image_url, resource.cover_status,
                        (SELECT COUNT(*)::INT FROM portal_link_reports AS report WHERE report.resource_id = resource.id AND report.status IN ('open', 'reviewing')) AS report_count,
                        resource.visible_to_all_departments, resource.admin_only, resource.active,
                        COALESCE(
                            ARRAY_AGG(department.id ORDER BY LOWER(department.name))
                                FILTER (WHERE department.id IS NOT NULL),
                            ARRAY[]::BIGINT[]
                        ) AS department_ids,
                        COALESCE(
                            ARRAY_AGG(university.name || ' → ' || faculty.name || ' → ' || department.name
                                      ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name))
                                FILTER (WHERE department.id IS NOT NULL),
                            ARRAY[]::TEXT[]
                        ) AS department_names,
                        (SELECT COUNT(*) FROM portal_resource_clicks AS click WHERE click.resource_id = resource.id)::INT AS opens,
                    (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND vote.helpful)::INT AS up,
                        (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND NOT vote.helpful)::INT AS down,
                        ${SCOPE_COLUMNS}
                 FROM portal_resources AS resource
                 LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
                 LEFT JOIN portal_departments AS department ON department.id = access.department_id
                 LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
                 ${whereSql}
                 GROUP BY resource.id
                 ORDER BY ${orderSql}`,
                values
            );
            return result.rows;
        }

        const safePageSize = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
        const safePage = Math.max(Number(page) || 1, 1);

        const countResult = await getPool().query(
            `SELECT COUNT(DISTINCT resource.id)::INT AS total
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
             LEFT JOIN portal_departments AS department ON department.id = access.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
             ${whereSql}`,
            values
        );
        const total = countResult.rows[0]?.total || 0;
        const pageCount = Math.max(1, Math.ceil(total / safePageSize));
        const effectivePage = Math.min(safePage, pageCount);
        const effectiveOffset = (effectivePage - 1) * safePageSize;

        const pageValues = [...values, safePageSize, effectiveOffset];
        const limitParam = `$${pageValues.length - 1}`;
        const offsetParam = `$${pageValues.length}`;

        const result = await getPool().query(
            `SELECT resource.id, resource.category, resource.semester, resource.study_year, resource.subject_title, resource.description,
                    resource.link_type, resource.link_label, resource.link_url,
                    resource.link_status, resource.link_status_code, resource.link_checked_at, resource.added_by, resource.added_role, resource.batch, resource.subject_image_url, resource.created_at, resource.automatic_image_url, resource.cover_status,
                    (SELECT COUNT(*)::INT FROM portal_link_reports AS report WHERE report.resource_id = resource.id AND report.status IN ('open', 'reviewing')) AS report_count,
                    resource.visible_to_all_departments, resource.admin_only, resource.active,
                    COALESCE(
                        ARRAY_AGG(department.id ORDER BY LOWER(department.name))
                            FILTER (WHERE department.id IS NOT NULL),
                        ARRAY[]::BIGINT[]
                    ) AS department_ids,
                    COALESCE(
                        ARRAY_AGG(university.name || ' → ' || faculty.name || ' → ' || department.name
                                  ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name))
                            FILTER (WHERE department.id IS NOT NULL),
                        ARRAY[]::TEXT[]
                    ) AS department_names,
                    (SELECT COUNT(*) FROM portal_resource_clicks AS click WHERE click.resource_id = resource.id)::INT AS opens,
                    (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND vote.helpful)::INT AS up,
                    (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND NOT vote.helpful)::INT AS down,
                    ${SCOPE_COLUMNS}
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
             LEFT JOIN portal_departments AS department ON department.id = access.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
             ${whereSql}
             GROUP BY resource.id
             ORDER BY ${orderSql}
             LIMIT ${limitParam} OFFSET ${offsetParam}`,
            pageValues
        );

        return {
            total,
            page: effectivePage,
            pageSize: safePageSize,
            pageCount,
            items: result.rows
        };
    }

    // Everything about a link except who can see it. `category` and `semester` are optional so older callers keep working.
    // A new address forgets the last link check (it described the old address).
    async function updateResourceDetails(resourceId, { subjectTitle, linkType, linkLabel, linkUrl, category = null, semester = null, batch }) {
        // batch: undefined leaves it as it is, '' / null clears it, text sets it (validated by readBatch).
        const batchRead = batch === undefined ? { ok: true, value: null } : readBatch(batch);
        if (!batchRead.ok) throw new Error(batchRead.error);
        const changeBatch = batch !== undefined;
        const result = await getPool().query(
            `UPDATE portal_resources
             SET subject_title = $2, link_type = $3, link_label = $4,
                 category = COALESCE($6, category), semester = COALESCE($7::INT, semester),
                 batch = CASE WHEN $8::BOOLEAN THEN $9 ELSE batch END,
                 link_status = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE link_status END,
                 link_status_code = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE link_status_code END,
                 link_checked_at = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE link_checked_at END,
                 automatic_image_url = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE automatic_image_url END,
                 cover_status = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE cover_status END,
                 cover_checked_at = CASE WHEN link_url IS DISTINCT FROM $5 THEN NULL ELSE cover_checked_at END,
                 link_url = $5
             WHERE id = $1
             RETURNING id`,
            [resourceId, subjectTitle, linkType, linkLabel, linkUrl, category, semester, changeBatch, batchRead.value]
        );
        return result.rowCount === 1;
    }

    // Every batch that exists in one category (newest first) and how many links have none, for the Batch filter of the admin list.
    async function getResourceBatches(category) {
        await ensurePlatformSchema();
        const wanted = typeof category === 'string' ? category.trim().slice(0, 60) : '';
        if (!wanted) return { batches: [], withoutBatch: 0 };
        const result = await getPool().query(
            `SELECT batch, COUNT(*)::INT AS total FROM portal_resources WHERE category = $1 GROUP BY batch`,
            [wanted]
        );
        const counts = new Map();
        let withoutBatch = 0;
        for (const row of result.rows) {
            if (row.batch) counts.set(row.batch, row.total);
            else withoutBatch += row.total;
        }
        return { batches: sortBatches([...counts.keys()]).map(batch => ({ batch, total: counts.get(batch) })), withoutBatch };
    }

    async function setResourceActive(resourceId, active) {
        const result = await getPool().query(
            `UPDATE portal_resources
             SET active = $2
             WHERE id = $1
             RETURNING id`,
            [resourceId, active]
        );
        return result.rowCount === 1;
    }

    async function deleteResource(resourceId) {
        const result = await getPool().query(
            `/*mysql:resource-delete*/ WITH gone AS (DELETE FROM portal_resources WHERE id = $1 RETURNING *)
             ${trashCopy('resource', "gone.subject_title || ' — ' || gone.link_label", `jsonb_build_object(
                '_departments', COALESCE((SELECT jsonb_agg(access.department_id) FROM portal_resource_departments AS access WHERE access.resource_id = gone.id), '[]'::jsonb),
                '_scopes', COALESCE((SELECT jsonb_agg(to_jsonb(scope)) FROM portal_resource_scopes AS scope WHERE scope.resource_id = gone.id), '[]'::jsonb))`)}
             SELECT id FROM gone`,
            [resourceId]
        );
        return result.rowCount === 1;
    }

    async function updateResourceVisibility(resourceId, visibility) {
        const adminOnly = Boolean(visibility?.adminOnly);
        const departmentIds = adminOnly ? [] : (validateVisibility(visibility) || []);
        const scopes = adminOnly ? { universityIds: [], facultyIds: [], degreeCourseIds: [] } : scopeIdsOf(visibility);
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (!visibility.all && !adminOnly) await assertScopesUsable(client, scopes);
            if (!visibility.all && !adminOnly && departmentIds.length) {
                const departments = await client.query(
                    `SELECT department.id
                     FROM portal_departments AS department
                     JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                     WHERE department.active = TRUE AND faculty.active = TRUE
                       AND department.id = ANY($1::BIGINT[])`,
                    [departmentIds]
                );
                if (departments.rowCount !== departmentIds.length) {
                    throw new Error('One or more selected departments are not active.');
                }
            }
            const result = await client.query(
                `UPDATE portal_resources
                 SET visible_to_all_departments = $2, admin_only = $3
                 WHERE id = $1
                 RETURNING id`,
                [resourceId, Boolean(visibility.all && !adminOnly), adminOnly]
            );
            if (result.rowCount !== 1) {
                await client.query('ROLLBACK');
                return false;
            }
            await client.query('DELETE FROM portal_resource_departments WHERE resource_id = $1', [resourceId]);
            if (!visibility.all && !adminOnly) {
                for (const departmentId of departmentIds) {
                    await client.query(
                        `INSERT INTO portal_resource_departments (resource_id, department_id)
                         VALUES ($1, $2)`,
                        [resourceId, departmentId]
                    );
                }
            }
            // The form sends the whole audience, so the scope rows are replaced with what it sent (none when public or admin-only).
            await replaceScopes(client, resourceId, scopes);
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        getAdminResources,
        getResourcePlacementPage,
        getResourceBatches,
        updateResourceDetails,
        setResourceActive,
        deleteResource,
        updateResourceVisibility
    };
}
