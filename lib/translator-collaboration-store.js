import { readFile } from 'node:fs/promises';

const version = 'translator-collaboration-v1';
const schema = new URL('../database/install/postgres/005-translator-collaboration.sql', import.meta.url);

export function createTranslatorCollaborationStore({ getPool, ensurePlatformSchema }) {
    let ready;
    const migrated = async connection => Boolean((await connection.query('SELECT migration_id FROM portal_migrations WHERE migration_id = $1', [version])).rows.length);
    async function migrate() {
        await ensurePlatformSchema();
        const pool = getPool();
        if (await migrated(pool)) return;
        if (pool.custom) throw new Error('Translator collaboration migration required. Run npm run setup:db.');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT pg_advisory_xact_lock(hashtext('ullms-translator-collaboration-v1'))");
            if (!await migrated(client)) await client.query(await readFile(schema, 'utf8'));
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    function ensure() {
        return ready ||= migrate().catch(error => { ready = null; throw error; });
    }

    async function listTranslationTerms(language, source = '') {
        await ensure();
        const result = await getPool().query(
            `SELECT source_term, target_term FROM portal_translation_glossary
             WHERE language_code = $1 AND ($2 = '' OR POSITION(LOWER(source_term) IN LOWER($2)) > 0)
             ORDER BY term_key LIMIT 200`, [language, source]);
        return result.rows;
    }

    // The management list searches either language, independently of phrase-level matching.
    async function browseTranslationTerms(language, query, limit = 50, offset = 0) {
        await ensure();
        const result = await getPool().query(
            `SELECT source_term, target_term FROM portal_translation_glossary
             WHERE language_code = $1 AND ($2 = '' OR POSITION(LOWER($2) IN LOWER(source_term)) > 0
                 OR POSITION(LOWER($2) IN LOWER(target_term)) > 0)
             ORDER BY term_key LIMIT $3 OFFSET $4`, [language, query, limit + 1, offset]);
        return result.rows;
    }

    async function saveTranslationTerm(language, source, target) {
        await ensure();
        await getPool().query(
            `INSERT INTO portal_translation_glossary (language_code, term_key, source_term, target_term)
             VALUES ($1, $2, $3, $4) ON CONFLICT (language_code, term_key) DO UPDATE
             SET source_term = EXCLUDED.source_term, target_term = EXCLUDED.target_term`, [language, source.toLowerCase(), source, target]);
    }

    async function deleteTranslationTerm(language, source) {
        await ensure();
        await getPool().query('DELETE FROM portal_translation_glossary WHERE language_code = $1 AND term_key = $2', [language, source.toLowerCase()]);
    }

    async function newTranslatorMessage({ translatorId, kind, body, phraseId = null, batchId = null, language = null }) {
        await ensure();
        const result = await getPool().query(
            `INSERT INTO portal_translation_messages (translator_id, kind, body, phrase_id, batch_id, language_code)
             SELECT account.id, $2, $3, $4, $5, $6 FROM portal_translators AS account
             WHERE account.id = $1 AND account.status = 'active' AND account.deactivated_at IS NULL
               AND ($4::bigint IS NULL OR EXISTS (SELECT 1 FROM portal_translations WHERE id = $4))
               AND ($5::bigint IS NULL OR EXISTS (SELECT 1 FROM portal_translation_batches WHERE id = $5 AND translator_id = account.id))
               AND ($6::text IS NULL OR EXISTS (
                   SELECT 1 FROM portal_translator_languages AS allowed
                   JOIN portal_site_languages AS language ON language.code = allowed.language_code AND language.enabled = TRUE
                   WHERE allowed.translator_id = account.id AND allowed.language_code = $6))
             RETURNING id`, [translatorId, kind, body, phraseId, batchId, language]);
        return result.rowCount === 1;
    }

    async function listTranslatorMessages(translatorId = null) {
        await ensure();
        const result = await getPool().query(
            `SELECT message.*, account.display_name, phrase.source_text, batch.title AS batch_title
             FROM portal_translation_messages AS message
             LEFT JOIN portal_translators AS account ON account.id = message.translator_id
             LEFT JOIN portal_translations AS phrase ON phrase.id = message.phrase_id
             LEFT JOIN portal_translation_batches AS batch ON batch.id = message.batch_id
             ${translatorId ? "WHERE message.translator_id = $1 OR message.kind = 'notice'" : ''}
             ORDER BY ${translatorId ? '' : "CASE WHEN message.reply IS NULL AND message.kind <> 'notice' THEN 0 ELSE 1 END,"} message.id DESC LIMIT 100`,
            translatorId ? [translatorId] : []);
        return result.rows;
    }

    async function replyToTranslatorMessage(id, reply) {
        await ensure();
        const result = await getPool().query(
            `UPDATE portal_translation_messages SET reply = $2, replied_at = NOW()
             WHERE id = $1 AND kind <> 'notice' AND reply IS NULL RETURNING id`, [id, reply]);
        return result.rowCount === 1;
    }

    async function postTranslatorNotice(body) {
        await ensure();
        await getPool().query("INSERT INTO portal_translation_messages (kind, body) VALUES ('notice', $1)", [body]);
    }

    async function getTranslatorNote(translator, phrase, language) {
        await ensure();
        const result = await getPool().query(
            `SELECT note.body FROM portal_translation_notes AS note
             JOIN portal_translator_languages AS allowed ON allowed.translator_id = note.translator_id AND allowed.language_code = note.language_code
             JOIN portal_site_languages AS language ON language.code = note.language_code AND language.enabled = TRUE
             WHERE note.translator_id = $1 AND note.phrase_id = $2 AND note.language_code = $3`, [translator, phrase, language]);
        return result.rows[0]?.body || '';
    }

    async function saveTranslatorNote(translator, phrase, language, body) {
        await ensure();
        const result = await getPool().query(
            `INSERT INTO portal_translation_notes (translator_id, phrase_id, language_code, body)
             SELECT allowed.translator_id, phrase.id, allowed.language_code, $4
             FROM portal_translator_languages AS allowed
             JOIN portal_site_languages AS language ON language.code = allowed.language_code AND language.enabled = TRUE
             JOIN portal_translations AS phrase ON phrase.id = $2
             WHERE allowed.translator_id = $1 AND allowed.language_code = $3
             ON CONFLICT (translator_id, phrase_id, language_code) DO UPDATE SET body = EXCLUDED.body RETURNING phrase_id`,
            [translator, phrase, language, body]);
        return result.rowCount === 1;
    }

    async function getTranslationGuide(language) {
        await ensure();
        const result = await getPool().query('SELECT body FROM portal_translation_guides WHERE language_code = $1', [language]);
        return result.rows[0]?.body || '';
    }

    async function saveTranslationGuide(language, body) {
        await ensure();
        await getPool().query(
            `INSERT INTO portal_translation_guides (language_code, body) VALUES ($1, $2)
             ON CONFLICT (language_code) DO UPDATE SET body = EXCLUDED.body`, [language, body]);
    }

    return { listTranslationTerms, browseTranslationTerms, saveTranslationTerm, deleteTranslationTerm, newTranslatorMessage, listTranslatorMessages,
        replyToTranslatorMessage, postTranslatorNotice, getTranslatorNote, saveTranslatorNote, getTranslationGuide, saveTranslationGuide };
}
