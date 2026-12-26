// Resource feedback (helpful / not helpful), click analytics and the resource categories.
// Moved out of portal-store.js unchanged. The store hands in the database pool, the schema check and the cache clear.

import { validateCategoryIconInput, normalizeCategoryIconInput } from './category-icons.js';
import { trashCopy } from './trash-sql.js';

export function createResourceMetaStore({ getPool, ensurePlatformSchema, clearMemo }) {
    async function rateResource(resourceId, username, helpful) {
        // An explicit null removes only the signed-in student's vote, idempotently.
        if (helpful === null) {
            const active = await getPool().query('SELECT id FROM portal_resources WHERE id = $1 AND active = TRUE', [resourceId]);
            if (!active.rows[0]) return null;
            await getPool().query('DELETE FROM portal_resource_feedback WHERE resource_id = $1 AND username = $2', [resourceId, username]);
            clearMemo();
            return { resource_id: resourceId, helpful: null };
        }
        const result = await getPool().query(
            `INSERT INTO portal_resource_feedback (resource_id, username, helpful)
             SELECT $1, $2, $3
             WHERE EXISTS (SELECT 1 FROM portal_resources WHERE id = $1 AND active = TRUE)
             ON CONFLICT (resource_id, username)
             DO UPDATE SET helpful = EXCLUDED.helpful, updated_at = NOW()
             RETURNING resource_id, helpful`,
            [resourceId, username, helpful]
        );
        if (result.rows[0]) clearMemo();
        return result.rows[0] || null;
    }

    async function getStudentResourceRatings(username) {
        const result = await getPool().query(
            'SELECT resource_id, helpful FROM portal_resource_feedback WHERE username = $1', [username]);
        return result.rows;
    }

    async function getResourceRating(resourceId) {
        const result = await getPool().query(
            `SELECT COUNT(*) FILTER (WHERE helpful) AS helpful,
                    COUNT(*) FILTER (WHERE NOT helpful) AS not_helpful,
                    COUNT(*) AS total
             FROM portal_resource_feedback WHERE resource_id = $1`,
            [resourceId]
        );
        return result.rows[0] || { helpful: '0', not_helpful: '0', total: '0' };
    }

    async function recordResourceClick(resourceId, username = null) {
        const result = await getPool().query(
            `INSERT INTO portal_resource_clicks (resource_id, username)
             SELECT resource.id, $2
             FROM portal_resources AS resource
             WHERE resource.id = $1 AND resource.active = TRUE
             RETURNING resource_id`,
            [resourceId, username]
        );
        return result.rows[0] || null;
    }

    async function getResourceAnalytics({ limit = 10, days = 30 } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT resource.id AS resource_id, resource.category, resource.semester,
                    resource.subject_title, resource.link_label, resource.link_url,
                    COUNT(click.id)::INT AS clicks,
                    COUNT(click.id) FILTER (WHERE click.clicked_at >= NOW() - INTERVAL '30 days')::INT AS recent_clicks
             FROM portal_resources AS resource
             LEFT JOIN portal_resource_clicks AS click
               ON click.resource_id = resource.id
              AND click.clicked_at >= NOW() - ($2::INT * INTERVAL '1 day')
             GROUP BY resource.id
             ORDER BY clicks DESC, recent_clicks DESC, resource.id
             LIMIT $1`,
            [Math.min(Math.max(Number(limit) || 10, 1), 100), Math.min(Math.max(Number(days) || 30, 1), 365)]
        );
        return result.rows;
    }

    async function getResourceCategories({ includeInactive = false } = {}) {
        await ensurePlatformSchema();
        // The admin list also says how many links sit in each category, because a category with links cannot be deleted (hide it instead).
        const result = await getPool().query(
            `SELECT category.slug, category.label, category.icon, category.icon_type, category.icon_value, category.sort_order, category.active, category.system_category, category.semester_wise
                    ${includeInactive ? ', (SELECT COUNT(*) FROM portal_resources AS resource WHERE resource.category = category.slug)::INT AS link_count' : ''}
             FROM portal_resource_categories AS category
             ${includeInactive ? '' : 'WHERE category.active = TRUE'}
             ORDER BY category.sort_order, LOWER(category.label), category.slug`
        );
        return result.rows;
    }

    async function addResourceCategory(label, icon = '▤', { semesterWise, iconType, iconValue } = {}) {
        await ensurePlatformSchema();
        if (typeof label !== 'string') return null;
        const cleanLabel = label.trim().replace(/\s+/g, ' ');
        const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
        if (!slug || cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const choice = iconType === undefined && iconValue === undefined ? normalizeCategoryIconInput({icon}) : validateCategoryIconInput(iconType, iconValue);
        if (!choice) return null;
        const result = await getPool().query(
            `INSERT INTO portal_resource_categories (slug, label, icon, icon_type, icon_value, semester_wise, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, COALESCE((SELECT MAX(sort_order) + 10 FROM portal_resource_categories), 10))
             ON CONFLICT (slug) DO NOTHING
             RETURNING slug, label, icon, icon_type, icon_value, sort_order, active, system_category, semester_wise`,
            [slug, cleanLabel, choice.icon_type === 'symbol' ? choice.icon_value : '▤', choice.icon_type, choice.icon_value, semesterWise !== false]
        );
        if (result.rows[0]) clearMemo();
        return result.rows[0] || null;
    }

    async function updateResourceCategory(slug, label, icon, semesterWise, { iconType, iconValue } = {}) {
        await ensurePlatformSchema();
        if (typeof label !== 'string') return null;
        const cleanLabel = label.trim().replace(/\s+/g, ' ');
        if (cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const choice = iconType === undefined && iconValue === undefined ? normalizeCategoryIconInput({icon}) : validateCategoryIconInput(iconType, iconValue);
        if (!choice) return null;
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET label = $2, icon = $3, icon_type = $4, icon_value = $5, semester_wise = COALESCE($6, semester_wise)
             WHERE slug = $1
             RETURNING slug, label, icon, icon_type, icon_value, sort_order, active, system_category, semester_wise`,
            [slug, cleanLabel, choice.icon_type === 'symbol' ? choice.icon_value : '▤', choice.icon_type, choice.icon_value, typeof semesterWise === 'boolean' ? semesterWise : null]
        );
        if (result.rows[0]) clearMemo();
        return result.rows[0] || null;
    }

    // Every category, built in or not, can be hidden from students and shown again; nothing is deleted by hiding it.
    async function setResourceCategoryActive(slug, active) {
        if (typeof slug !== 'string' || !slug || typeof active !== 'boolean') return false;
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET active = $2
             WHERE slug = $1
             RETURNING slug`,
            [slug, active]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    // Delete a category that no link uses, built in or not. A category with links is never deleted (hide it instead).
    // The slug is also written to portal_removed_categories, so the start-up seed does not bring a deleted built-in category back;
    // restoring it from the Recycle bin removes that note again. The delete, the bin copy and the note are one statement.
    async function deleteResourceCategory(slug) {
        if (typeof slug !== 'string' || !slug) return false;
        const result = await getPool().query(
            `/*mysql:category-delete*/ WITH gone AS (DELETE FROM portal_resource_categories AS category
             WHERE category.slug = $1
               AND NOT EXISTS (SELECT 1 FROM portal_resources AS resource WHERE resource.category = category.slug)
             RETURNING category.*)
             ${trashCopy('resource_category', 'gone.label')},
             removed AS (INSERT INTO portal_removed_categories (slug) SELECT slug FROM gone ON CONFLICT (slug) DO NOTHING RETURNING slug)
             SELECT slug FROM gone`,
            [slug]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    // The order students see: the admin drags the rows and the page sends every slug in its new order. Only the listed categories
    // change place (10, 20, 30 ...); one category named twice, or a name that is not a slug, makes the whole request invalid.
    const CATEGORY_SLUG = /^[A-Za-z0-9_-]{1,80}$/;
    async function reorderResourceCategories(slugs) {
        if (!Array.isArray(slugs) || slugs.length < 1 || slugs.length > 200) return false;
        if (!slugs.every(slug => typeof slug === 'string' && CATEGORY_SLUG.test(slug)) || new Set(slugs).size !== slugs.length) return false;
        const result = await getPool().query(
            `/*mysql:category-order*/ UPDATE portal_resource_categories AS category
             SET sort_order = wanted.position * 10
             FROM unnest($1::TEXT[]) WITH ORDINALITY AS wanted(slug, position)
             WHERE category.slug = wanted.slug
               AND (SELECT COUNT(*) FROM portal_resource_categories) = cardinality($1::TEXT[])
               AND NOT EXISTS (SELECT 1 FROM unnest($1::TEXT[]) AS requested(slug) WHERE NOT EXISTS (SELECT 1 FROM portal_resource_categories AS existing WHERE existing.slug = requested.slug))`,
            [slugs]
        );
        if (result.rowCount === slugs.length) { clearMemo(); return true; }
        return false;
    }

    return { rateResource, getStudentResourceRatings, getResourceRating, recordResourceClick, getResourceAnalytics,
        getResourceCategories, addResourceCategory, updateResourceCategory, setResourceCategoryActive, deleteResourceCategory, reorderResourceCategories };
}
