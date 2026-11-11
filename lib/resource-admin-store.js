// Admin resource queries: the resource list (plain and paged), edit details, switch on / off, delete, and change which
// departments can see a resource. Moved out of portal-store.js unchanged.
// The store hands in the database pool, the schema check and the visibility checker it shares with the resource save.

export function createResourceAdminStore({ getPool, ensurePlatformSchema, validateVisibility }) {
    async function getAdminResources({ query = '', visibility = 'all', status = 'all', page = null, pageSize = 25, paged = false } = {}) {
        await ensurePlatformSchema();
        const pagedMode = paged || page !== null;
        const normalizedQuery = typeof query === 'string' ? query.trim().slice(0, 100) : '';
        const normalizedVisibility = ['all', 'public', 'selected'].includes(visibility) ? visibility : 'all';
        const normalizedStatus = ['all', 'active', 'inactive'].includes(status) ? status : 'all';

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
                COALESCE(department.name, '') ILIKE $${pIdx} OR
                COALESCE(faculty.name, '') ILIKE $${pIdx} OR
                COALESCE(university.name, '') ILIKE $${pIdx}
            )`);
        }

        if (normalizedVisibility === 'public') {
            filterClauses.push('resource.visible_to_all_departments = TRUE');
        } else if (normalizedVisibility === 'selected') {
            filterClauses.push('resource.visible_to_all_departments = FALSE');
        }

        if (normalizedStatus === 'active') {
            filterClauses.push('resource.active = TRUE');
        } else if (normalizedStatus === 'inactive') {
            filterClauses.push('resource.active = FALSE');
        }

        const whereSql = filterClauses.length ? `WHERE ${filterClauses.join(' AND ')}` : '';

        if (!pagedMode) {
            const result = await getPool().query(
                `SELECT resource.id, resource.category, resource.semester, resource.subject_title,
                        resource.link_type, resource.link_label, resource.link_url,
                        resource.visible_to_all_departments, resource.active,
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
                        ) AS department_names
                 FROM portal_resources AS resource
                 LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
                 LEFT JOIN portal_departments AS department ON department.id = access.department_id
                 LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
                 ${whereSql}
                 GROUP BY resource.id
                 ORDER BY resource.category, resource.semester, LOWER(resource.subject_title), resource.id`,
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
            `SELECT resource.id, resource.category, resource.semester, resource.subject_title,
                    resource.link_type, resource.link_label, resource.link_url,
                    resource.visible_to_all_departments, resource.active,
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
                    ) AS department_names
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_departments AS access ON access.resource_id = resource.id
             LEFT JOIN portal_departments AS department ON department.id = access.department_id
             LEFT JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             LEFT JOIN portal_universities AS university ON university.id = faculty.university_id
             ${whereSql}
             GROUP BY resource.id
             ORDER BY resource.category, resource.semester, LOWER(resource.subject_title), resource.id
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

    async function updateResourceDetails(resourceId, { subjectTitle, linkType, linkLabel, linkUrl }) {
        const result = await getPool().query(
            `UPDATE portal_resources
             SET subject_title = $2, link_type = $3, link_label = $4, link_url = $5
             WHERE id = $1
             RETURNING id`,
            [resourceId, subjectTitle, linkType, linkLabel, linkUrl]
        );
        return result.rowCount === 1;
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
            `DELETE FROM portal_resources
             WHERE id = $1
             RETURNING id`,
            [resourceId]
        );
        return result.rowCount === 1;
    }

    async function updateResourceVisibility(resourceId, visibility) {
        const departmentIds = validateVisibility(visibility);
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (!visibility.all) {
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
                 SET visible_to_all_departments = $2
                 WHERE id = $1
                 RETURNING id`,
                [resourceId, visibility.all]
            );
            if (result.rowCount !== 1) {
                await client.query('ROLLBACK');
                return false;
            }
            await client.query('DELETE FROM portal_resource_departments WHERE resource_id = $1', [resourceId]);
            if (!visibility.all) {
                for (const departmentId of departmentIds) {
                    await client.query(
                        `INSERT INTO portal_resource_departments (resource_id, department_id)
                         VALUES ($1, $2)`,
                        [resourceId, departmentId]
                    );
                }
            }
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
        updateResourceDetails,
        setResourceActive,
        deleteResource,
        updateResourceVisibility
    };
}
