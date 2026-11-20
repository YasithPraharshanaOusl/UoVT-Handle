// Resource feedback (helpful / not helpful), click analytics and the resource categories.
// Moved out of portal-store.js unchanged. The store hands in the database pool, the schema check and the cache clear.

import { trashCopy } from './trash-sql.js';

export function createResourceMetaStore({ getPool, ensurePlatformSchema, clearMemo }) {
    async function rateResource(resourceId, username, helpful) {
        const result = await getPool().query(
            `INSERT INTO portal_resource_feedback (resource_id, username, helpful)
             SELECT $1, $2, $3
             WHERE EXISTS (SELECT 1 FROM portal_resources WHERE id = $1 AND active = TRUE)
             ON CONFLICT (resource_id, username)
             DO UPDATE SET helpful = EXCLUDED.helpful, updated_at = NOW()
             RETURNING resource_id, helpful`,
            [resourceId, username, helpful]
        );
        return result.rows[0] || null;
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
        const result = await getPool().query(
            `SELECT slug, label, icon, sort_order, active, system_category
             FROM portal_resource_categories
             ${includeInactive ? '' : 'WHERE active = TRUE'}
             ORDER BY sort_order, LOWER(label), slug`
        );
        return result.rows;
    }

    async function addResourceCategory(label, icon = '▤') {
        await ensurePlatformSchema();
        const cleanLabel = String(label || '').trim().replace(/\s+/g, ' ');
        const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
        if (!slug || cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const result = await getPool().query(
            `INSERT INTO portal_resource_categories (slug, label, icon, sort_order)
             VALUES ($1, $2, $3, COALESCE((SELECT MAX(sort_order) + 10 FROM portal_resource_categories), 10))
             ON CONFLICT (slug) DO NOTHING
             RETURNING slug, label, icon, sort_order, active, system_category`,
            [slug, cleanLabel, String(icon || '▤').slice(0, 4)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    async function updateResourceCategory(slug, label, icon) {
        const cleanLabel = String(label || '').trim().replace(/\s+/g, ' ');
        if (cleanLabel.length < 2 || cleanLabel.length > 80) return null;
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET label = $2, icon = $3
             WHERE slug = $1 AND active = TRUE
             RETURNING slug, label, icon, sort_order, active, system_category`,
            [slug, cleanLabel, String(icon || '▤').slice(0, 4)]
        );
        clearMemo();
        return result.rows[0] || null;
    }

    async function setResourceCategoryActive(slug, active) {
        const result = await getPool().query(
            `UPDATE portal_resource_categories
             SET active = $2
             WHERE slug = $1 AND system_category = FALSE
             RETURNING slug`,
            [slug, active]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    // Delete a custom category that no link uses. Built-in categories and categories with links are never deleted (hide them instead).
    async function deleteResourceCategory(slug) {
        if (typeof slug !== 'string' || !slug) return false;
        const result = await getPool().query(
            `WITH gone AS (DELETE FROM portal_resource_categories AS category
             WHERE category.slug = $1 AND category.system_category = FALSE
               AND NOT EXISTS (SELECT 1 FROM portal_resources AS resource WHERE resource.category = category.slug)
             RETURNING category.*) ${trashCopy('resource_category', 'gone.label')} SELECT slug FROM gone`,
            [slug]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    return { rateResource, getResourceRating, recordResourceClick, getResourceAnalytics,
        getResourceCategories, addResourceCategory, updateResourceCategory, setResourceCategoryActive, deleteResourceCategory };
}
