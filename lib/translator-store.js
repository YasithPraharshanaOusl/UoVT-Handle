// Relational Translator accounts, language assignments, task batches and reviewed translation drafts.
import { validateTranslationDraft } from './translator-validators.js';
import { encodeReviewFeedback } from './translator-review-feedback.js';
const clean = value => typeof value === 'string' ? value.trim() : '';
const idOf = value => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
};
const languageCode = value => typeof value === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(value.trim())
    ? value.trim().toLowerCase() : '';

export function createTranslatorStore({ getPool, ensurePlatformSchema, clearMemo = () => {} }) {
    async function findTranslator(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT * FROM portal_translators WHERE LOWER(username) = LOWER($1) LIMIT 1',
            [clean(username)]
        );
        return result.rows[0] || null;
    }

    async function findTranslatorById(id) {
        const parsed = idOf(id);
        if (!parsed) return null;
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT * FROM portal_translators WHERE id = $1 LIMIT 1', [parsed]);
        return result.rows[0] || null;
    }

    async function getTranslatorLanguages(translatorId) {
        const id = idOf(translatorId);
        if (!id) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT assignment.language_code AS code, language.name, language.enabled,
                    assignment.assigned_by, assignment.assigned_at
             FROM portal_translator_languages AS assignment
             JOIN portal_site_languages AS language ON language.code = assignment.language_code
             WHERE assignment.translator_id = $1
             ORDER BY LOWER(language.name), language.code`,
            [id]
        );
        return result.rows;
    }

    async function listTranslators() {
        await ensurePlatformSchema();
        const [accounts, languageRows, taskRows] = await Promise.all([
            getPool().query(`SELECT id, username, display_name, email, status, must_change_password,
                                    last_login_at, created_at, updated_at
                             FROM portal_translators ORDER BY created_at DESC, LOWER(username)`),
            getPool().query(`SELECT translator_id, language_code, language.name
                             FROM portal_translator_languages AS assignment
                             JOIN portal_site_languages AS language ON language.code = assignment.language_code
                             ORDER BY LOWER(language.name)`),
            getPool().query(`SELECT translator_id, COUNT(*) AS task_count,
                                    SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_count,
                                    SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_count,
                                    SUM(CASE WHEN status = 'changes_requested' THEN 1 ELSE 0 END) AS returned_count
                             FROM portal_translation_work GROUP BY translator_id`)
        ]);
        return accounts.rows.map(row => ({
            ...row,
            languages: languageRows.rows.filter(item => String(item.translator_id) === String(row.id)),
            work: taskRows.rows.find(item => String(item.translator_id) === String(row.id)) || {
                task_count: 0, submitted_count: 0, published_count: 0, returned_count: 0
            }
        }));
    }

    async function createTranslator({ username, displayName, email = null, passwordSalt, passwordHash, languageCodes = [], actor }) {
        const user = clean(username), name = clean(displayName).slice(0, 80);
        const codes = [...new Set((Array.isArray(languageCodes) ? languageCodes : [languageCodes]).map(languageCode).filter(Boolean))];
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(user) || name.length < 2 || !passwordSalt || !passwordHash || !codes.length || codes.includes('en')) {
            throw new TypeError('Enter a valid Translator account, temporary password and at least one non-English language.');
        }
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            for (const code of codes) {
                const language = await client.query('SELECT code FROM portal_site_languages WHERE code = $1 AND enabled = TRUE', [code]);
                if (!language.rowCount) throw new TypeError('One of the selected languages is unavailable or disabled.');
            }
            const inserted = await client.query(
                `INSERT INTO portal_translators
                    (username, display_name, email, password_salt, password_hash, created_by)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING id, username`,
                [user, name, clean(email) || null, passwordSalt, passwordHash, clean(actor).slice(0, 80)]
            );
            for (const code of codes) {
                await client.query(
                    'INSERT INTO portal_translator_languages (translator_id, language_code, assigned_by) VALUES ($1, $2, $3)',
                    [inserted.rows[0].id, code, clean(actor).slice(0, 80) || 'admin']
                );
            }
            await client.query('COMMIT');
            return inserted.rows[0];
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function setTranslatorLanguages(translatorId, codes = [], actor = 'admin') {
        const id = idOf(translatorId);
        const selected = [...new Set((Array.isArray(codes) ? codes : [codes]).map(languageCode).filter(Boolean))];
        if (!id || !selected.length || selected.includes('en') || selected.length > 20) throw new TypeError('Assign between one and 20 valid non-English languages.');
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const account = await client.query('SELECT id FROM portal_translators WHERE id = $1 FOR UPDATE', [id]);
            if (!account.rowCount) throw new TypeError('Translator account not found.');
            for (const code of selected) {
                const language = await client.query('SELECT code FROM portal_site_languages WHERE code = $1 AND enabled = TRUE', [code]);
                if (!language.rowCount) throw new TypeError('One of the selected languages is unavailable or disabled.');
            }
            await client.query('DELETE FROM portal_translator_languages WHERE translator_id = $1', [id]);
            for (const code of selected) {
                await client.query(
                    'INSERT INTO portal_translator_languages (translator_id, language_code, assigned_by) VALUES ($1, $2, $3)',
                    [id, code, clean(actor).slice(0, 80) || 'admin']
                );
            }
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function setTranslatorStatus(id, status) {
        const parsed = idOf(id);
        if (!parsed || !['active', 'suspended', 'deactivated'].includes(status)) return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_translators
             SET status = $2, deactivated_at = CASE WHEN $2 = 'deactivated' THEN NOW() ELSE NULL END, updated_at = NOW()
             WHERE id = $1 RETURNING username`,
            [parsed, status]
        );
        if (result.rowCount && status !== 'active') {
            await getPool().query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'translator'", [result.rows[0].username]);
        }
        return result.rowCount === 1;
    }

    async function changeTranslatorPassword(id, salt, hash, { mustChange = true } = {}) {
        const parsed = idOf(id);
        if (!parsed || !salt || !hash) return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            'UPDATE portal_translators SET password_salt = $2, password_hash = $3, must_change_password = $4, updated_at = NOW() WHERE id = $1 RETURNING username',
            [parsed, salt, hash, Boolean(mustChange)]
        );
        if (result.rowCount) await getPool().query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'translator'", [result.rows[0].username]);
        return result.rowCount === 1;
    }

    async function touchTranslatorLogin(id) {
        await ensurePlatformSchema();
        await getPool().query('UPDATE portal_translators SET last_login_at = NOW() WHERE id = $1', [idOf(id)]);
    }

    async function createTranslationBatch({ translatorId, language, title, instructions = '', dueDate = null, phraseIds = [], actor }) {
        const ownerId = idOf(translatorId), code = languageCode(language);
        const name = clean(title), note = clean(instructions).slice(0, 2000);
        const ids = [...new Set((Array.isArray(phraseIds) ? phraseIds : [phraseIds]).map(idOf).filter(Boolean))];
        const due = dueDate == null || dueDate === '' ? null : String(dueDate);
        if (!ownerId || !code || code === 'en' || name.length < 2 || name.length > 160 || !ids.length || ids.length > 200) {
            throw new TypeError('Choose a Translator and language, enter a task title, and select between 1 and 200 phrases.');
        }
        if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new TypeError('Choose a valid due date.');
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const target = await client.query(
                `SELECT translator.id FROM portal_translators AS translator
                 JOIN portal_translator_languages AS allowed ON allowed.translator_id = translator.id
                 JOIN portal_site_languages AS language_row ON language_row.code = allowed.language_code AND language_row.enabled = TRUE
                 WHERE translator.id = $1 AND translator.status = 'active' AND translator.deactivated_at IS NULL
                   AND allowed.language_code = $2`,
                [ownerId, code]
            );
            if (!target.rowCount) throw new TypeError('This Translator is not active or is not assigned to the selected language.');
            for (const phraseId of ids) {
                const phrase = await client.query(
                    'SELECT id, source_text FROM portal_translations WHERE id = $1',
                    [phraseId]
                );
                const sourceText = String(phrase.rows[0]?.source_text || '');
                if (!phrase.rowCount || !sourceText.trim() || /[\\u0D80-\\u0DFF]/.test(sourceText)) {
                    throw new TypeError('Every selected phrase must be an available English source phrase.');
                }
            }
            const batch = await client.query(
                `INSERT INTO portal_translation_batches
                    (translator_id, language_code, title, instructions, due_date, assigned_by)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
                [ownerId, code, name, note, due, clean(actor).slice(0, 80) || 'admin']
            );
            for (const phraseId of ids) {
                await client.query(
                    `INSERT INTO portal_translation_work
                        (batch_id, phrase_id, translator_id, language_code, status)
                     VALUES ($1, $2, $3, $4, 'assigned')`,
                    [batch.rows[0].id, phraseId, ownerId, code]
                );
            }
            await client.query('COMMIT');
            return { id: Number(batch.rows[0].id), phraseCount: ids.length };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function listTranslatorTasks(translatorId) {
        const id = idOf(translatorId);
        if (!id) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT batch.id, batch.language_code, language.name AS language_name,
                    batch.title, batch.instructions, batch.due_date, batch.status AS batch_status,
                    batch.assigned_by, batch.created_at, batch.updated_at,
                    COUNT(work.id) AS phrase_count,
                    SUM(CASE WHEN work.status = 'published' THEN 1 ELSE 0 END) AS published_count,
                    SUM(CASE WHEN work.status = 'submitted' THEN 1 ELSE 0 END) AS submitted_count,
                    SUM(CASE WHEN work.status = 'changes_requested' THEN 1 ELSE 0 END) AS returned_count,
                    SUM(CASE WHEN work.status IN ('assigned','in_progress') THEN 1 ELSE 0 END) AS remaining_count,
                    SUM(CASE WHEN work.status IN ('assigned','in_progress','changes_requested') AND BTRIM(work.draft_text) <> '' THEN 1 ELSE 0 END) AS draft_count
             FROM portal_translation_batches AS batch
             JOIN portal_site_languages AS language ON language.code = batch.language_code AND language.enabled = TRUE
             JOIN portal_translator_languages AS allowed ON allowed.translator_id = batch.translator_id AND allowed.language_code = batch.language_code
             LEFT JOIN portal_translation_work AS work ON work.batch_id = batch.id AND work.translator_id = $1
             WHERE batch.translator_id = $1
             GROUP BY batch.id, language.name
             ORDER BY CASE WHEN batch.status = 'open' THEN 0 ELSE 1 END,
                      CASE WHEN batch.due_date IS NULL THEN 1 ELSE 0 END, batch.due_date ASC, batch.updated_at DESC, batch.id DESC`,
            [id]
        );
        return result.rows;
    }

    async function getTranslationTaskForTranslator(translatorId, batchId) {
        const ownerId = idOf(translatorId), id = idOf(batchId);
        if (!ownerId || !id) return null;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT batch.id, batch.translator_id, batch.language_code, language.name AS language_name,
                    batch.title, batch.instructions, batch.due_date, batch.status AS batch_status,
                    translator.username, translator.display_name
             FROM portal_translation_batches AS batch
             JOIN portal_translators AS translator ON translator.id = batch.translator_id
             JOIN portal_translator_languages AS allowed
               ON allowed.translator_id = batch.translator_id AND allowed.language_code = batch.language_code
             JOIN portal_site_languages AS language ON language.code = batch.language_code AND language.enabled = TRUE
             WHERE batch.id = $1 AND batch.translator_id = $2
               AND translator.status = 'active' AND translator.deactivated_at IS NULL`,
            [id, ownerId]
        );
        if (!result.rows[0]) return null;
        const task = result.rows[0];
        const work = await getPool().query(
            `SELECT work.id, work.phrase_id, work.draft_text, work.status, work.review_note,
                    work.revision_no, work.submitted_at, work.reviewed_at,
                    phrase.source_text,
                    COALESCE(NULLIF(phrase.translations ->> work.language_code, ''),
                        CASE WHEN work.language_code = 'si' THEN NULLIF(phrase.sinhala_text, '')
                             WHEN work.language_code = 'en' THEN NULLIF(phrase.english_text, '') ELSE NULL END) AS published_text
             FROM portal_translation_work AS work
             JOIN portal_translations AS phrase ON phrase.id = work.phrase_id
             WHERE work.batch_id = $1 AND work.translator_id = $2
             ORDER BY LOWER(phrase.source_text), phrase.id`,
            [id, ownerId]
        );
        return { ...task, phrases: work.rows };
    }

    // Published site translations only; never return another translator's private drafts.
    // A fresh assignment/status check is part of the bounded query, not only the HTTP guard.
    async function searchTranslatorMemory({ translatorId, language, query, kind = 'memory' }) {
        const ownerId = idOf(translatorId), code = languageCode(language), term = clean(query);
        if (!ownerId || !code || term.length < 2 || term.length > 120 || !['memory', 'glossary'].includes(kind)) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT candidate.source_text, candidate.target_text
             FROM (
                 SELECT phrase.source_text, phrase.id,
                        COALESCE(NULLIF(phrase.translations ->> $2::text, ''),
                            CASE WHEN $2 = 'si' THEN NULLIF(phrase.sinhala_text, '')
                                 WHEN $2 = 'en' THEN NULLIF(phrase.english_text, '') ELSE NULL END) AS target_text
                 FROM portal_translations AS phrase
                 WHERE EXISTS (
                     SELECT 1 FROM portal_translators AS translator
                     JOIN portal_translator_languages AS allowed ON allowed.translator_id = translator.id
                     JOIN portal_site_languages AS language ON language.code = allowed.language_code AND language.enabled = TRUE
                     WHERE translator.id = $1 AND translator.status = 'active' AND translator.deactivated_at IS NULL
                       AND allowed.language_code = $2
                 )
                 AND ($4 = 'memory' OR CHAR_LENGTH(phrase.source_text) <= 80)
             ) AS candidate
             WHERE candidate.target_text IS NOT NULL AND BTRIM(candidate.target_text) <> ''
               AND (POSITION(LOWER($3) IN LOWER(candidate.source_text)) > 0
                    OR POSITION(LOWER($3) IN LOWER(candidate.target_text)) > 0)
             ORDER BY CASE WHEN LOWER(candidate.source_text) = LOWER($3) THEN 0 ELSE 1 END,
                      CHAR_LENGTH(candidate.source_text), candidate.id
             LIMIT 12`,
            [ownerId, code, term, kind]
        );
        return result.rows.map(row => ({ source: row.source_text, target: row.target_text }));
    }

    async function saveTranslationDraft({ translatorId, batchId, workId, translation, actor, expectedRevision = null }) {
        const ownerId = idOf(translatorId), batch = idOf(batchId), item = idOf(workId);
        if (!ownerId || !batch || !item || typeof translation !== 'string' || translation.length > 4000
            || (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))) return false;
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_translation_work
                 SET draft_text = $4, status = CASE WHEN status = 'changes_requested' THEN status ELSE 'in_progress' END,
                     revision_no = revision_no + 1, updated_at = NOW()
                 WHERE id = $1 AND batch_id = $2 AND translator_id = $3
                   AND ($5::int IS NULL OR revision_no = $5::int)
                   AND status IN ('assigned','in_progress','changes_requested')
                   AND EXISTS (
                       SELECT 1 FROM portal_translation_batches AS batch
                       JOIN portal_translators AS translator ON translator.id = batch.translator_id
                       JOIN portal_translator_languages AS allowed
                         ON allowed.translator_id = translator.id AND allowed.language_code = batch.language_code
                       JOIN portal_site_languages AS language ON language.code = batch.language_code AND language.enabled = TRUE
                       WHERE batch.id = portal_translation_work.batch_id AND batch.status = 'open'
                         AND translator.status = 'active' AND translator.deactivated_at IS NULL
                   )
                 RETURNING id, revision_no, draft_text`,
                [item, batch, ownerId, translation, expectedRevision]
            );
            if (!result.rowCount) { await client.query('ROLLBACK'); return false; }
            await client.query(
                `INSERT INTO portal_translation_revisions
                    (work_id, revision_no, translation_text, state, actor, actor_role)
                 VALUES ($1, $2, $3, 'draft', $4, 'translator')`,
                [item, result.rows[0].revision_no, result.rows[0].draft_text, clean(actor).slice(0, 80) || 'translator']
            );
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function submitTranslationBatch(translatorId, batchId, actor) {
        const ownerId = idOf(translatorId), batch = idOf(batchId);
        if (!ownerId || !batch) return { ok: false, reason: 'invalid' };
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const eligible = await client.query(
                `SELECT SUM(CASE WHEN work.status IN ('assigned','in_progress','changes_requested') THEN 1 ELSE 0 END) AS eligible_count,
                        SUM(CASE WHEN work.status IN ('assigned','in_progress','changes_requested') AND BTRIM(work.draft_text) = '' THEN 1 ELSE 0 END) AS empty_count
                 FROM portal_translation_work AS work
                 JOIN portal_translation_batches AS batch ON batch.id = work.batch_id
                 JOIN portal_translators AS translator ON translator.id = work.translator_id
                 JOIN portal_translator_languages AS allowed
                   ON allowed.translator_id = translator.id AND allowed.language_code = work.language_code
                 JOIN portal_site_languages AS language ON language.code = work.language_code AND language.enabled = TRUE
                 WHERE work.batch_id = $1 AND work.translator_id = $2
                   AND batch.status = 'open' AND translator.status = 'active' AND translator.deactivated_at IS NULL`,
                [batch, ownerId]
            );
            const row = eligible.rows[0] || {};
            const eligibleCount = Number(row.eligible_count || 0), empty = Number(row.empty_count || 0);
            if (!eligibleCount) { await client.query('ROLLBACK'); return { ok: false, reason: 'already-submitted' }; }
            if (empty) { await client.query('ROLLBACK'); return { ok: false, reason: 'incomplete', missing: empty }; }
            const updated = await client.query(
                `UPDATE portal_translation_work
                 SET status = 'submitted', submitted_at = NOW(), review_note = '',
                     revision_no = revision_no + 1, updated_at = NOW()
                 WHERE batch_id = $1 AND translator_id = $2
                   AND status IN ('assigned','in_progress','changes_requested')
                   AND BTRIM(draft_text) <> ''
                   AND EXISTS (
                       SELECT 1 FROM portal_translation_batches AS batch
                       JOIN portal_translators AS translator ON translator.id = batch.translator_id
                       JOIN portal_translator_languages AS allowed
                         ON allowed.translator_id = translator.id AND allowed.language_code = batch.language_code
                       JOIN portal_site_languages AS language ON language.code = batch.language_code AND language.enabled = TRUE
                       WHERE batch.id = portal_translation_work.batch_id AND batch.status = 'open'
                         AND translator.status = 'active' AND translator.deactivated_at IS NULL
                   )
                 RETURNING id, revision_no, draft_text`,
                [batch, ownerId]
            );
            if (updated.rowCount !== eligibleCount) { await client.query('ROLLBACK'); return { ok: false, reason: 'already-submitted' }; }
            for (const item of updated.rows) await client.query(
                `INSERT INTO portal_translation_revisions
                    (work_id, revision_no, translation_text, state, actor, actor_role)
                 VALUES ($1, $2, $3, 'submitted', $4, 'translator')`,
                [item.id, item.revision_no, item.draft_text, clean(actor).slice(0, 80) || 'translator']
            );
            await client.query('COMMIT');
            return { ok: true, submitted: updated.rowCount };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function listSubmittedTranslationWork() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT work.id, work.batch_id, work.phrase_id, work.language_code, work.draft_text,
                    work.submitted_at, work.revision_no,
                    batch.title AS batch_title, batch.instructions,
                    language.name AS language_name,
                    translator.username AS translator_username, translator.display_name AS translator_name,
                    phrase.source_text,
                    COALESCE(NULLIF(phrase.translations ->> work.language_code, ''),
                        CASE WHEN work.language_code = 'si' THEN NULLIF(phrase.sinhala_text, '')
                             WHEN work.language_code = 'en' THEN NULLIF(phrase.english_text, '') ELSE NULL END) AS published_text
             FROM portal_translation_work AS work
             JOIN portal_translation_batches AS batch ON batch.id = work.batch_id
             JOIN portal_translators AS translator ON translator.id = work.translator_id
             JOIN portal_site_languages AS language ON language.code = work.language_code
             JOIN portal_translations AS phrase ON phrase.id = work.phrase_id
             WHERE work.status = 'submitted'
             ORDER BY work.submitted_at ASC, work.id ASC
             LIMIT 200`
        );
        return result.rows;
    }

    async function reviewTranslationWork({ workId, decision, note = '', excerpt = '', translation, expectedRevision = null, reviewer }) {
        const id = idOf(workId), actor = clean(reviewer).slice(0, 80) || 'admin';
        if (!id || !['approve','changes_requested'].includes(decision)
            || (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))) return false;
        if (typeof note !== 'string' || note.length > 1000) throw new TypeError('Review feedback must be 1,000 characters or fewer.');
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const selected = await client.query(
                `SELECT work.id, work.batch_id, work.phrase_id, work.language_code,
                        work.draft_text, work.revision_no, phrase.source_text
                 FROM portal_translation_work AS work
                 JOIN portal_translations AS phrase ON phrase.id = work.phrase_id
                 WHERE work.id = $1 AND work.status = 'submitted'
                 FOR UPDATE`,
                [id]
            );
            if (!selected.rowCount) { await client.query('ROLLBACK'); return false; }
            const item = selected.rows[0];
            if (expectedRevision !== null && Number(item.revision_no) !== expectedRevision) {
                await client.query('ROLLBACK'); return false;
            }
            let approvedText = item.draft_text;
            const reviewNote = decision === 'changes_requested'
                ? encodeReviewFeedback(note, excerpt, item.draft_text) : '';
            if (decision === 'approve') {
                const validated = validateTranslationDraft({ sourceText: item.source_text,
                    translation: translation === undefined ? item.draft_text : translation, requireText: true });
                if (validated.error) throw new TypeError(validated.error);
                approvedText = validated.value;
                const values = { en: item.source_text, [item.language_code]: approvedText };
                const hasSinhala = item.language_code === 'si';
                await client.query(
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
                    [item.source_text, JSON.stringify(values), actor, hasSinhala]
                );
            }
            const nextNo = Number(item.revision_no || 0) + 1;
            const status = decision === 'approve' ? 'published' : 'changes_requested';
            const changed = await client.query(
                `UPDATE portal_translation_work
                 SET status = $2, review_note = $3, reviewed_at = NOW(), reviewed_by = $4,
                     published_at = CASE WHEN $2 = 'published' THEN NOW() ELSE NULL END,
                     draft_text = $6, revision_no = $5, updated_at = NOW()
                 WHERE id = $1 AND status = 'submitted' RETURNING id`,
                [id, status, reviewNote, actor, nextNo, approvedText]
            );
            if (!changed.rowCount) { await client.query('ROLLBACK'); return false; }
            await client.query(
                `INSERT INTO portal_translation_revisions
                    (work_id, revision_no, translation_text, state, actor, actor_role, review_note)
                 VALUES ($1, $2, $3, $4, $5, 'admin', $6)`,
                [id, nextNo, approvedText, status, actor, decision === 'approve' ? clean(note) : reviewNote]
            );
            await client.query('COMMIT');
            if (decision === 'approve') clearMemo();
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        findTranslator, findTranslatorById, getTranslatorLanguages, listTranslators,
        createTranslator, setTranslatorLanguages, setTranslatorStatus, changeTranslatorPassword, touchTranslatorLogin,
        createTranslationBatch, listTranslatorTasks, getTranslationTaskForTranslator, searchTranslatorMemory, saveTranslationDraft,
        submitTranslationBatch, listSubmittedTranslationWork, reviewTranslationWork
    };
}
