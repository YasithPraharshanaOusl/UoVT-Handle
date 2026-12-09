// Editable public pages (About / Services / Contact): content rows, their translator phrases and the public counts.
// Moved out of portal-store.js unchanged. The store hands in what these queries share with the rest of it.

import { collectSiteContentPhrases } from './site-phrases.js';

export function createSiteContentStore({ getPool, ensurePlatformSchema }) {
    async function getSiteContentRow(key) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT content, updated_at FROM portal_site_content WHERE content_key = $1', [key]
        );
        const row = result.rows[0];
        return row ? { content: row.content, version: new Date(row.updated_at).toISOString() } : null;
    }

    async function saveSiteContentRow(key, content, updatedBy) {
        await ensurePlatformSchema();
        await insertSitePhrases(getPool(), collectSiteContentPhrases(content));
        const result = await getPool().query(
            `INSERT INTO portal_site_content (content_key, content, updated_by)
             VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (content_key) DO UPDATE
             SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = NOW()
             RETURNING updated_at`,
            [key, JSON.stringify(content), updatedBy || null]
        );
        return { version: new Date(result.rows[0].updated_at).toISOString() };
    }

    async function insertSitePhrases(database, phrases) {
        const uniquePhrases = [...new Set(phrases.filter(phrase => typeof phrase === 'string' && phrase.trim()))];
        if (!uniquePhrases.length) return;
        await database.query(
            `/*mysql:site-phrases*/ INSERT INTO public.portal_translations
                (source_text, english_text, sinhala_text, combined_text, translations)
             SELECT phrase, phrase, '', '', jsonb_build_object('en', phrase)
             FROM unnest($1::text[]) AS phrases(phrase)
             ON CONFLICT (LOWER(BTRIM(source_text))) DO NOTHING`,
            [uniquePhrases]
        );
    }

    async function deleteSiteContentRow(key) {
        await ensurePlatformSchema();
        await getPool().query('DELETE FROM portal_site_content WHERE content_key = $1', [key]);
    }

    async function getSiteContentMeta() {
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT content_key, updated_by, updated_at FROM portal_site_content');
        return Object.fromEntries(result.rows.map(row => [row.content_key, { updatedBy: row.updated_by, updatedAt: row.updated_at }]));
    }

    // How many active resources each category holds. Counts only; no links or titles leave the database.
    async function getPublicResourceCounts() {
        const result = await getPool().query(
            'SELECT category, COUNT(*)::int AS total FROM portal_resources WHERE active GROUP BY category'
        );
        return Object.fromEntries(result.rows.map(row => [row.category, row.total]));
    }

    return {
        getSiteContentRow,
        saveSiteContentRow,
        insertSitePhrases,
        deleteSiteContentRow,
        getSiteContentMeta,
        getPublicResourceCounts
    };
}
