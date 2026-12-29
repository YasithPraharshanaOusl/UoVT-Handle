// Translator phrases (read, count, save, delete) and the list of site languages.
// Moved out of portal-store.js unchanged. The store hands in the pool, the schema check, the short read cache and its clear.

import { BUILT_IN_SINHALA } from './site-phrases-si.js';

export function createTranslationStore({ getPool, ensurePlatformSchema, memo, translationSeconds, clearMemo, insertSitePhrases }) {
    // A database prepared by an earlier version already skipped the phrase list, so the admin Translator page asks for the study-period phrases
    // to be added, once per process (existing rows are never touched). Without `insertSitePhrases` (some tests) there is nothing to add.
    let builtInPhrases = null;
    function addBuiltInPhrases() {
        if (!insertSitePhrases) return Promise.resolve();
        builtInPhrases ||= (async () => {
            await ensurePlatformSchema();
            await insertSitePhrases(getPool(), Object.keys(BUILT_IN_SINHALA));
        })().catch(error => { builtInPhrases = null; console.error('Study-period phrases could not be added to the translator list:', error); });
        return builtInPhrases;
    }

    async function getTranslations({
        language = 'si', sourceSearch = '', translationSearch = '', search = '', combinedSearch = '', phraseId = null,
        status = 'all', sort = 'alphabetical', limit = 25, offset = 0
    } = {}) {
        const values = [];
        const filters = [];
        const translatedValue = `COALESCE(NULLIF(phrase.translations ->> $1::text, ''),
            CASE WHEN $1 = 'en' THEN NULLIF(phrase.english_text, '')
                 WHEN $1 = 'si' THEN NULLIF(phrase.sinhala_text, '')
                 ELSE NULL END)`;
        const normalizedSourceSearch = (typeof sourceSearch === 'string' && sourceSearch
            ? sourceSearch
            : typeof search === 'string' ? search : '').trim().slice(0, 200);
        const normalizedTranslationSearch = (typeof translationSearch === 'string' ? translationSearch : '').trim().slice(0, 200);
        // $1 is the language and is only written into the SQL by the translated-text conditions; a parameter the statement never mentions makes PostgreSQL refuse it.
        const combined = typeof combinedSearch === 'string' ? combinedSearch.trim().slice(0, 200) : '';
        if (normalizedTranslationSearch || combined || status !== 'all') values.push(language);
        if (combined) {
            values.push(`%${combined}%`);
            filters.push(`(phrase.source_text ILIKE $${values.length}::text OR (${translatedValue}) ILIKE $${values.length}::text)`);
        }
        if (normalizedSourceSearch) {
            values.push(`%${normalizedSourceSearch}%`);
            filters.push(`phrase.source_text ILIKE $${values.length}::text`);
        }
        if (normalizedTranslationSearch) {
            values.push(`%${normalizedTranslationSearch}%`);
            filters.push(`(${translatedValue}) ILIKE $${values.length}::text`);
        }
        if (Number.isSafeInteger(phraseId) && phraseId > 0) {
            values.push(phraseId);
            filters.push(`phrase.id = $${values.length}`);
        }
        if (status === 'missing') filters.push(`${translatedValue} IS NULL`);
        if (status === 'translated') filters.push(`${translatedValue} IS NOT NULL`);
        filters.unshift(`phrase.source_text !~ U&'[\\0D80-\\0DFF]'`);
        const where = `WHERE ${filters.join(' AND ')}`;
        const count = await getPool().query(
            `SELECT COUNT(*)::INT AS total FROM portal_translations AS phrase ${where}`,
            values
        );
        const pageValues = [
            ...values,
            Math.min(Math.max(Number(limit) || 25, 1), 100),
            Math.max(Number(offset) || 0, 0)
        ];
        const sorting = {
            alphabetical: 'LOWER(phrase.source_text), phrase.id',
            recent: 'phrase.updated_at DESC, phrase.id DESC',
            oldest: 'phrase.updated_at ASC, phrase.id ASC'
        };
        const orderBy = typeof sort === 'string' && Object.hasOwn(sorting, sort) ? sorting[sort] : sorting.alphabetical;
        const result = await getPool().query(
            `SELECT phrase.id, phrase.source_text, phrase.english_text, phrase.sinhala_text,
                    phrase.combined_text, phrase.translations, phrase.updated_at
             FROM portal_translations AS phrase
             ${where}
             ORDER BY ${orderBy}
             LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
            pageValues
        );
        return {
            total: count.rows[0]?.total || 0,
            items: result.rows.map(row => ({
                ...row,
                translations: {
                    ...(row.translations || {}),
                    en: row.translations?.en || row.english_text || '',
                    si: row.translations?.si || row.sinhala_text || ''
                }
            }))
        };
    }

    async function getTranslationStats(language = 'si') {
        const translatedValue = `COALESCE(NULLIF(translations ->> $1::text, ''),
            CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                 WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                 ELSE NULL END)`;
        const result = await getPool().query(
            `SELECT COUNT(*)::INT AS total,
                    COUNT(*) FILTER (WHERE ${translatedValue} IS NOT NULL)::INT AS translated
             FROM portal_translations AS phrase
             WHERE phrase.source_text !~ U&'[\\0D80-\\0DFF]'`,
            [language]
        );
        const total = result.rows[0]?.total || 0;
        const translated = result.rows[0]?.translated || 0;
        return {
            total,
            translated,
            pending: Math.max(total - translated, 0),
            percentage: total ? Math.round((translated / total) * 100) : 0
        };
    }

    function getTranslationMap(locale = 'en') {
        return memo('translations:' + locale, translationSeconds, () => loadTranslationMap(locale));
    }

    async function loadTranslationMap(locale) {
        const result = await getPool().query(
            `SELECT source_text,
                    COALESCE(NULLIF(translations ->> $1::text, ''),
                        CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                             WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                             ELSE NULL END) AS translated_text
             FROM portal_translations
             WHERE COALESCE(NULLIF(translations ->> $1::text, ''),
                    CASE WHEN $1 = 'en' THEN NULLIF(english_text, '')
                         WHEN $1 = 'si' THEN NULLIF(sinhala_text, '')
                         ELSE NULL END) IS NOT NULL`,
            [locale]
        );
        return result.rows;
    }

    async function getSiteLanguages({ includeDisabled = true } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT code, name, enabled, created_at, updated_at
             FROM portal_site_languages
             ${includeDisabled ? '' : 'WHERE enabled = TRUE'}
             ORDER BY CASE WHEN code = 'en' THEN 0 ELSE 1 END, LOWER(name), code`
        );
        return result.rows;
    }

    async function saveSiteLanguage({ code, name }, updatedBy) {
        const result = await getPool().query(
            `INSERT INTO portal_site_languages (code, name, enabled, updated_by)
             VALUES ($1, $2, TRUE, $3)
             ON CONFLICT (code) DO NOTHING
             RETURNING code`,
            [code, name, updatedBy]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function setSiteLanguageEnabled(code, enabled, updatedBy) {
        if (code === 'en' && !enabled) return false;
        const result = await getPool().query(
            `UPDATE portal_site_languages
             SET enabled = $2, updated_by = $3, updated_at = NOW()
             WHERE code = $1
             RETURNING code`,
            [code, enabled, updatedBy]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function saveTranslation({ sourceText, translations }, updatedBy) {
        const values = { en: sourceText, ...(translations || {}) };
        const hasSinhala = Object.prototype.hasOwnProperty.call(values, 'si');
        const result = await getPool().query(
            `INSERT INTO portal_translations
                (source_text, english_text, sinhala_text, combined_text, translations, updated_by)
             VALUES ($1, $1, CASE WHEN $4 THEN COALESCE($2::jsonb ->> 'si', '') ELSE '' END, '', $2::jsonb, $3)
             ON CONFLICT (LOWER(BTRIM(source_text)))
             DO UPDATE SET english_text = EXCLUDED.english_text,
                           sinhala_text = CASE WHEN $4 THEN EXCLUDED.sinhala_text ELSE portal_translations.sinhala_text END,
                           combined_text = CASE WHEN $4 THEN EXCLUDED.sinhala_text ELSE portal_translations.combined_text END,
                           translations = COALESCE(portal_translations.translations, '{}'::jsonb) || EXCLUDED.translations,
                           updated_by = EXCLUDED.updated_by,
                           updated_at = NOW()
             RETURNING id`,
            [sourceText, JSON.stringify(values), updatedBy, hasSinhala]
        );
        clearMemo();
        return result.rowCount === 1;
    }

    async function deleteTranslation(id) {
        const result = await getPool().query(
            'DELETE FROM portal_translations WHERE id = $1 RETURNING id',
            [id]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function publishExistingTranslation({ id, language, translation }, updatedBy) {
        const result = await getPool().query(
            `UPDATE portal_translations
             SET translations = COALESCE(translations, '{}'::jsonb) || $2::jsonb,
                 sinhala_text = CASE WHEN $3 = 'si' THEN $4 ELSE sinhala_text END,
                 combined_text = CASE WHEN $3 = 'si' THEN $4 ELSE combined_text END,
                 updated_by = $5, updated_at = NOW()
             WHERE id = $1 RETURNING id`, [id, JSON.stringify({ [language]: translation }), language, translation, updatedBy]);
        if (result.rowCount) clearMemo();
        return result.rowCount === 1;
    }

    async function getTranslationSource(id) {
        const result = await getPool().query('SELECT source_text FROM portal_translations WHERE id = $1', [id]);
        return result.rows[0]?.source_text || null;
    }

    async function deleteTranslations(ids) {
        const uniqueIds = [...new Set((Array.isArray(ids) ? ids : [])
            .filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 100);
        if (!uniqueIds.length) return 0;
        const result = await getPool().query(
            'DELETE FROM portal_translations WHERE id = ANY($1::bigint[]) RETURNING id',
            [uniqueIds]
        );
        if (result.rowCount) clearMemo();
        return result.rowCount;
    }

    return { getTranslations, getTranslationStats, getTranslationMap, getSiteLanguages,
        saveSiteLanguage, setSiteLanguageEnabled, saveTranslation, deleteTranslation, deleteTranslations, addBuiltInPhrases,
        getTranslationSource, publishExistingTranslation };
}
