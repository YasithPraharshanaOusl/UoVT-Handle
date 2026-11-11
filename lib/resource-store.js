// Resource reading and saving: the student resource list for a department (kept in memory briefly), the save of one resource
// inside a transaction (also used by the representative piece), one save, and the bulk import. Moved out of portal-store.js
// unchanged, except that the memory time is handed in as `memoSeconds` instead of read from the store's constant.
// The store hands in the database pool, the memory helper, the old-data import check, the category list and the visibility checker.

export function createResourceStore({ getPool, memo, memoSeconds, ensureLegacyImport, getResourceCategories, validateVisibility }) {
    function getPortalDatabase(departmentId = null) {
        return memo('resources:' + departmentId, memoSeconds, () => loadPortalDatabase(departmentId));
    }

    async function loadPortalDatabase(departmentId) {
        await ensureLegacyImport();
        const result = await getPool().query(
            `SELECT resource.id, resource.category, resource.semester, resource.subject_title,
                    resource.link_type, resource.link_label, resource.link_url
             FROM portal_resources AS resource
             JOIN portal_resource_categories AS category
               ON category.slug = resource.category AND category.active = TRUE
            WHERE resource.active = TRUE
              AND (resource.visible_to_all_departments = TRUE
               OR EXISTS (
                   SELECT 1
                   FROM portal_resource_departments AS access
                   WHERE access.resource_id = resource.id AND access.department_id = $1
               ))
             ORDER BY resource.category, resource.semester, LOWER(resource.subject_title), resource.id`,
            [departmentId]
        );
        const categories = await getResourceCategories();
        const database = Object.fromEntries(categories.map(category => [category.slug, {}]));
        for (const row of result.rows) {
            const semester = String(row.semester);
            const subjects = database[row.category][semester] ||= [];
            let subject = subjects.find(item => item.title.toLowerCase() === row.subject_title.toLowerCase());
            if (!subject) {
                subject = { title: row.subject_title, links: [] };
                subjects.push(subject);
            }
            subject.links.push({
                id: row.id,
                type: row.link_type,
                label: row.link_label,
                url: row.link_url
            });
        }

        return database;
    }

    async function saveResourceInTransaction(client, category, semester, resource, visibility) {
        const departmentIds = validateVisibility(visibility);
        if (!visibility.all) {
            const departments = await client.query(
                `SELECT department.id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                   AND department.id = ANY($1::BIGINT[])`,
                [departmentIds]
            );
            if (departments.rowCount !== departmentIds.length) {
                throw new Error('One or more selected departments are not active.');
            }
        }
        const result = await client.query(
            `INSERT INTO portal_resources
                (category, semester, subject_title, link_type, link_label, link_url, visible_to_all_departments)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (category, semester, (LOWER(subject_title)), link_url)
             DO UPDATE SET
                link_type = EXCLUDED.link_type,
                link_label = EXCLUDED.link_label,
                visible_to_all_departments = EXCLUDED.visible_to_all_departments,
                active = TRUE
             RETURNING id`,
            [
                category, Number(semester), resource.title, resource.link.type,
                resource.link.label, resource.link.url, visibility.all
            ]
        );
        const resourceId = result.rows[0].id;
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
        return { id: resourceId };
    }

    async function saveResource(category, semester, resource, visibility) {
        await ensureLegacyImport();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await saveResourceInTransaction(client, category, semester, resource, visibility);
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
        return true;
    }

    async function bulkSaveResources(entries, visibility) {
        const validEntries = Array.isArray(entries) ? entries : [];
        if (!validEntries.length || validEntries.length > 1000) return { imported: 0, failed: 0, errors: ['Import must contain between 1 and 1,000 rows.'] };
        let imported = 0;
        const errors = [];
        for (let index = 0; index < validEntries.length; index += 1) {
            const entry = validEntries[index];
            try {
                if (!entry || !entry.category || !/^[1-8]$/.test(String(entry.semester))
                    || !entry.title || !entry.link?.label || !entry.link?.url) {
                    throw new Error('Missing category, semester, title, label, or URL.');
                }
                await saveResource(entry.category, String(entry.semester), {
                    title: entry.title,
                    link: entry.link
                }, visibility);
                imported += 1;
            } catch (error) {
                errors.push(`Row ${index + 2}: ${error.message || 'could not be saved.'}`);
            }
        }
        return { imported, failed: errors.length, errors: errors.slice(0, 25) };
    }

    return {
        getPortalDatabase,
        saveResourceInTransaction,
        saveResource,
        bulkSaveResources
    };
}
