// Resource reading and saving: the student resource list for a department (kept in memory briefly), the save of one resource
// inside a transaction (also used by the representative piece), one save, and the bulk import. Moved out of portal-store.js
// unchanged, except that the memory time is handed in as `memoSeconds` instead of read from the store's constant.
// The store hands in the database pool, the memory helper, the old-data import check, the category list and the visibility checker.
// Who sees a resource (everyone, departments, or a university / faculty / degree course) is decided in lib/resource-scope.js.
import { existingResource, youtubeId } from './studio-link-check.js';
import { placementsFor, applyPlacements, validatePlacements, checkAcademic, checkTeaching, insertPlacements } from './resource-placements.js';
import { readPeriod } from './library-period.js';
import { readStudyYear } from './study-period.js';
import { readBatch } from './resource-batch.js';
import { scopeIdsOf, visibleToStudentSql, libraryKey, assertScopesUsable, replaceScopes } from './resource-scope.js';

function normalizePeriodInput(periodOrSemester) {
    if (periodOrSemester && typeof periodOrSemester === 'object') {
        const kind = periodOrSemester.kind || periodOrSemester.periodKind;
        if (kind === 'programme') return { semester: null, studyYear: null };
        if (kind === 'year') {
            const year = readStudyYear(periodOrSemester.year ?? periodOrSemester.studyYear);
            if (year === null) throw new TypeError('Choose a valid study year from 1 to 4.');
            return { semester: null, studyYear: year };
        }
        const sem = readPeriod(String(periodOrSemester.semester ?? ''));
        if (sem === null) throw new TypeError('Choose a valid semester.');
        return { semester: sem, studyYear: null };
    }
    const sem = readPeriod(String(periodOrSemester ?? ''));
    if (sem === null) throw new TypeError('Choose a valid semester.');
    return { semester: sem, studyYear: null };
}

export function createResourceStore({ getPool, memo, memoSeconds, ensureLegacyImport, getResourceCategories, validateVisibility }) {
    // One library per department and degree course (the course is empty for a department that asks for none, so only
    // departments with several courses get more than one memory key).
    function getPortalDatabase(departmentId = null, degreeCourseId = null) {
        return memo('resources:' + libraryKey(departmentId, degreeCourseId), memoSeconds, () => loadPortalDatabase(departmentId, degreeCourseId));
    }

    async function loadPortalDatabase(departmentId, degreeCourseId = null) {
        await ensureLegacyImport();
        // Beside each link: when it was added and what students said about it (helpful votes, not-helpful votes, opens). The votes only
        // decide the order of the "Most helpful" sort, so if they cannot be read the library still loads without them.
        const base = `SELECT resource.id, resource.category, resource.semester, resource.study_year, resource.subject_title, resource.description,
                    resource.link_type, resource.link_label, resource.link_url, resource.created_at, resource.subject_image_url, resource.automatic_image_url`;
        const stats = `, resource.added_by, resource.added_role, resource.batch,
                    (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND vote.helpful)::INT AS up,
                    (SELECT COUNT(*) FROM portal_resource_feedback AS vote WHERE vote.resource_id = resource.id AND NOT vote.helpful)::INT AS down,
                    (SELECT COUNT(*) FROM portal_resource_clicks AS click WHERE click.resource_id = resource.id)::INT AS opens`;
        const placements = await placementsFor(getPool(), { departmentId, degreeCourseId });
        const from = `
             FROM portal_resources AS resource
             JOIN portal_resource_categories AS category
               ON category.slug = resource.category AND category.active = TRUE
            WHERE resource.active = TRUE
              AND ${visibleToStudentSql('resource', '$1', '$2')}
             ORDER BY resource.category, COALESCE(resource.semester, -1), COALESCE(resource.study_year, 0), LOWER(resource.subject_title), resource.id`;
        let result;
        try {
            result = await getPool().query(base + stats + from, [departmentId, degreeCourseId]);
        } catch (error) {
            console.error('Library votes could not be read:', error.code || error.message);
            result = await getPool().query(base + from, [departmentId, degreeCourseId]);
        }
        const categories = await getResourceCategories();
        const database = Object.fromEntries(categories.map(category => [category.slug, {}]));
        for (const row of applyPlacements(result.rows, [], placements)) {
            const periodKey = row.semester !== null && row.semester !== undefined
                ? String(row.semester)
                : (row.study_year !== null && row.study_year !== undefined ? `year:${Number(row.study_year)}` : 'programme');
            const subjects = database[row.category][periodKey] ||= [];
            let subject = subjects.find(item => item.title.toLowerCase() === row.subject_title.toLowerCase());
            if (!subject) {
                subject = {
                    title: row.subject_title,
                    ...(row.description ? { description: row.description } : {}),
                    ...(row.semester == null && row.study_year ? { periodKind: 'year', studyYear: Number(row.study_year) } : {}),
                    ...(row.semester == null && row.study_year == null ? { periodKind: 'programme' } : {}),
                    links: []
                };
                subjects.push(subject);
            }
            if (row.description && !subject.description) subject.description = row.description;
            if (row.subject_image_url && !subject.image) subject.image = row.subject_image_url; // the picture of the card (S-08): the first link that has one
            if (row.automatic_image_url && (!subject.autoImage || (subject.autoImage.startsWith('/subject-images/preview-') && row.automatic_image_url.startsWith('https://')))) subject.autoImage = row.automatic_image_url;
            subject.links.push({
                id: row.id,
                type: row.link_type,
                label: row.link_label,
                url: row.link_url,
                addedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
                up: Number(row.up) || 0,
                down: Number(row.down) || 0,
                opens: Number(row.opens) || 0,
                addedBy: row.added_by || null,
                addedRole: row.added_role || null,
                batch: row.batch || null
            });
        }

        return database;
    }

    // `added` says who put the link in: { by: 'admin name', role: 'admin' | 'import' | 'representative' } (kept for the library's details panel).
    async function saveResourceInTransaction(client, category, periodOrSemester, resource, visibility, added = {}) {
        const adminOnly = Boolean(visibility?.adminOnly);
        // Mapped destinations already grant Access. A second direct grant would survive placement removal.
        const placementOnly = added.createOnly && added.studio && added.placements?.length &&
            !visibility.departmentIds.length && !visibility.degreeCourseIds.length &&
            !visibility.universityIds.length && !visibility.facultyIds.length;
        const departmentIds = adminOnly || placementOnly ? [] : (validateVisibility(visibility) || []);
        const scopes = adminOnly ? { universityIds: [], facultyIds: [], degreeCourseIds: [] } : scopeIdsOf(visibility);
        const { semester, studyYear } = normalizePeriodInput(periodOrSemester);
        if (!visibility.all && !adminOnly) {
            await assertScopesUsable(client, scopes);
        }
        if (!visibility.all && !adminOnly && departmentIds.length) {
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
        // A Studio import must never change another campus's existing resource or its grants.
        if (added.createOnly) {
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [resource.link.url]);
            const video = added.studio && youtubeId(resource.link.url);
            if (video) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['studio:yt:' + video]);
            if (await existingResource(client, resource.link.url, video)) return null;
        }
        const result = await client.query(
            `INSERT INTO portal_resources
                (category, semester, study_year, subject_title, description, link_type, link_label, link_url, visible_to_all_departments, admin_only, added_by, added_role, batch)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
             ON CONFLICT (category, (COALESCE(semester, -1)), (COALESCE(study_year, 0)), (LOWER(subject_title)), link_url)
             ${added.createOnly ? 'DO NOTHING' : `DO UPDATE SET
                description = COALESCE(EXCLUDED.description, portal_resources.description),
                link_type = EXCLUDED.link_type,
                link_label = EXCLUDED.link_label,
                visible_to_all_departments = EXCLUDED.visible_to_all_departments,
                admin_only = EXCLUDED.admin_only,
                -- A save without a batch keeps the batch the link already has; a save with one replaces it.
                batch = COALESCE(EXCLUDED.batch, portal_resources.batch),
                active = TRUE`}
             RETURNING id`,
            [
                category, semester, studyYear, resource.title, String(resource.description || '').trim().slice(0, 600) || null, resource.link.type,
                resource.link.label, resource.link.url, Boolean(visibility.all && !adminOnly), adminOnly,
                added.by ? String(added.by).slice(0, 80) : null, added.role ? String(added.role).slice(0, 20) : null,
                readBatch(resource.batch).value
            ]
        );
        if (added.createOnly && !result.rows.length) return null;
        const resourceId = result.rows[0].id;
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
        await replaceScopes(client, resourceId, scopes);
        return { id: resourceId };
    }

    async function saveResource(category, semester, resource, visibility, added = {}) {
        await ensureLegacyImport();
        let placementRows = [];
        if (added.placements !== undefined) {
            if (process.env.RESOURCE_PLACEMENTS !== 'on') throw new TypeError('Academic placements are not enabled.');
            const checked = validatePlacements(added.placements, null);
            if (checked.error) throw new TypeError(checked.error);
            placementRows = checked.rows;
        }
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            if (placementRows.length) {
                const problem = await checkAcademic(client, placementRows) || await checkTeaching(client, placementRows);
                if (problem) throw Object.assign(new TypeError(problem), { code: 'PLACEMENT_INVALID' });
            }
            const saved = await saveResourceInTransaction(client, category, semester, resource, visibility, added);
            if (!saved) { await client.query('ROLLBACK'); return false; }
            if (placementRows.length) await insertPlacements(client, saved.id, placementRows);
            if (added.createOnly && added.studio && (added.studio.hidden || added.studio.image)) {
                await client.query('UPDATE portal_resources SET active=$2, subject_image_url=$3 WHERE id=$1',
                    [saved.id, !added.studio.hidden, added.studio.image]);
            }
            await client.query('COMMIT');
            return added.studio ? saved : true;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async function bulkSaveResources(entries, visibility, added = {}) {
        const validEntries = Array.isArray(entries) ? entries : [];
        if (!validEntries.length || validEntries.length > 2000) return { imported: 0, failed: 0, errors: ['Import must contain between 1 and 2,000 rows.'] };
        const importedLinks = [];
        const errors = [];
        for (let index = 0; index < validEntries.length; index += 1) {
            const entry = validEntries[index];
            try {
                const hasPeriodObj = entry && (entry.periodKind === 'year' || entry.periodKind === 'programme');
                if (!entry || !entry.category || (!hasPeriodObj && readPeriod(String(entry.semester)) === null)
                    || !entry.title || !entry.link?.label || !entry.link?.url) {
                    throw new Error('Missing category, semester, title, label, or URL.');
                }
                const periodArg = entry.periodKind === 'programme'
                    ? { kind: 'programme' }
                    : entry.periodKind === 'year'
                        ? { kind: 'year', year: entry.studyYear }
                        : String(entry.semester);
                const saved = await saveResource(entry.category, periodArg, {
                    title: entry.title,
                    link: entry.link,
                    batch: entry.batch
                }, visibility, added);
                if (!saved) throw new Error('Link already exists. Use Academic access to share it.');
                importedLinks.push(entry.link.url);
            } catch (error) {
                errors.push(`Row ${index + 2}: ${error.message || 'could not be saved.'}`);
            }
        }
        return { imported: importedLinks.length, importedLinks, failed: errors.length, errors: errors.slice(0, 25) };
    }

    return {
        getPortalDatabase,
        saveResourceInTransaction,
        saveResource,
        bulkSaveResources
    };
}
