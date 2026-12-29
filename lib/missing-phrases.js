// Missing-translation queue. Status is worked out on every read, so it always matches the current translations.
import { createHash } from 'node:crypto';

const canonical = v => String(v || '').normalize('NFC').trim().replace(/\s+/g, ' ');
const norm = v => canonical(v).toLowerCase();
const hash = v => createHash('sha256').update(norm(v)).digest('hex');
const template = v => (v.match(/\d+(?:[.,]\d+)*/g) || []).length === 1 ? v.replace(/\d+(?:[.,]\d+)*/, '{count}') : v;

const flat = v => `LOWER(BTRIM(REGEXP_REPLACE(NORMALIZE(${v}, NFC), '\\s+', ' ', 'g')))`;
const tokens = v => `ARRAY(SELECT m[1] FROM REGEXP_MATCHES(${v}, '(\\{[A-Za-z][A-Za-z0-9_-]*\\})', 'g') m ORDER BY 1)`;
const markup = v => `ARRAY(SELECT m[1] FROM REGEXP_MATCHES(${v}, '(</?[A-Za-z][A-Za-z0-9-]*(?:\\s[^<>]*?)?\\s*/?>)', 'g') WITH ORDINALITY AS result(m, seq) ORDER BY seq)`;
// $1 = language. The runtime uses an exact translation before any {count} template, even a broken one, so the order below matches it.
const CLASSIFIED = `WITH reg AS (
    SELECT id, source_text AS s, ${flat('source_text')} AS k, COALESCE(NULLIF(BTRIM(translations ->> $1::text), ''),
        CASE WHEN $1::text = 'si' THEN NULLIF(BTRIM(sinhala_text), '') END) AS t FROM portal_translations),
  known AS (
    SELECT DISTINCT ON (k) k, id, t, CASE WHEN t IS NULL THEN 'untranslated'
        WHEN ${tokens('s')} = ${tokens('t')} AND ${markup('s')} = ${markup('t')}
            AND char_length(t) <= 4000
            AND (s NOT LIKE '%ULLMS%' OR t LIKE '%ULLMS%')
            AND (s NOT LIKE '%University Learning Links Management Space%' OR t LIKE '%University Learning Links Management Space%') THEN 'translated' ELSE 'invalid' END AS state
    FROM reg ORDER BY k, (t IS NULL), id),
  matched AS (
    SELECT c.key_hash, c.source_text, c.location, c.occurrences, c.template_key, c.last_seen, st.ignore_reason, st.verified_text,
        CASE WHEN own.state IN ('translated', 'invalid') THEN own.id WHEN shared.state IN ('translated', 'invalid') THEN shared.id ELSE own.id END AS phrase_id,
        CASE WHEN own.state = 'translated' THEN own.t END AS translation,
        CASE WHEN st.ignore_reason IS NOT NULL THEN 'ignored' WHEN own.state IN ('translated', 'invalid') THEN own.state
            WHEN shared.state = 'translated' THEN 'template' WHEN shared.state = 'invalid' THEN 'invalid'
            WHEN own.id IS NOT NULL THEN 'untranslated' ELSE 'new' END AS base
    FROM portal_missing_phrases c LEFT JOIN known own ON own.k = ${flat('c.source_text')} LEFT JOIN known shared ON shared.k = c.template_key
        LEFT JOIN portal_missing_phrase_state st ON st.key_hash = c.key_hash AND st.language_code = $1::text),
  classified AS (
    SELECT m.*, w.batch_id, w.translator_id, CASE
        WHEN m.base IN ('untranslated', 'invalid') AND w.status = 'assigned' THEN 'assigned'
        WHEN m.base IN ('untranslated', 'invalid') AND w.status = 'in_progress' THEN 'draft'
        WHEN m.base IN ('untranslated', 'invalid') AND w.status = 'submitted' THEN 'review'
        WHEN m.base IN ('untranslated', 'invalid') AND w.status = 'changes_requested' THEN 'returned'
        WHEN m.base = 'translated' AND m.verified_text = m.translation THEN 'verified' ELSE m.base END AS status
    FROM matched m LEFT JOIN LATERAL (SELECT portal_translation_work.status, batch_id, portal_translation_work.translator_id FROM portal_translation_work
        JOIN portal_translation_batches batch ON batch.id = portal_translation_work.batch_id
        WHERE phrase_id = m.phrase_id AND portal_translation_work.language_code = $1::text
          AND (batch.status = 'open' OR portal_translation_work.status = 'submitted')
        ORDER BY CASE portal_translation_work.status WHEN 'submitted' THEN 0 WHEN 'changes_requested' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'assigned' THEN 3 ELSE 4 END,
            portal_translation_work.updated_at DESC, portal_translation_work.id DESC LIMIT 1) w ON TRUE)`;
const FILTER = `WHERE ($2::text = '' OR status = $2) AND ($3::text = '' OR source_text ILIKE $3 OR location ILIKE $3)
    AND ($4::text = '' OR ($4 = 'dynamic') = (template_key <> '')) AND ($5::text = '' OR ($5 = 'high') = (occurrences >= 3))`;

export function createMissingPhraseStore({ getPool, ensurePlatformSchema, clearMemo = () => {}, getEngine = () => 'postgres' }) {
    const query = async (sql, values) => { await ensurePlatformSchema(); return (await getPool().query(sql, values)).rows; };
    return {
        missingPhraseQueueSupported: () => getEngine() === 'postgres',
        // Upserts in batches of 500: importing again never adds a second row or undoes an ignore.
        async importMissingPhrases(items) {
            const unique = [...new Map(items.map(i => [hash(i.text), i])).entries()];
            for (let at = 0; at < unique.length; at += 500) {
                const batch = unique.slice(at, at + 500);
                const rows = batch.map((_, n) => `(${[1, 2, 3, 4, 5].map(c => '$' + (n * 5 + c)).join()})`).join(',');
                await query(`INSERT INTO portal_missing_phrases (key_hash, source_text, location, occurrences, template_key) VALUES ${rows}
                    ON CONFLICT (key_hash) DO UPDATE SET location = EXCLUDED.location, occurrences = EXCLUDED.occurrences, template_key = EXCLUDED.template_key, last_seen = NOW()`,
                    batch.flatMap(([key, i]) => [key, i.text, i.at, i.count, template(i.text) === i.text ? '' : norm(template(i.text))]));
            }
            return unique.length;
        },
        // Filtering, counting and paging all happen in the database; only one page of rows comes back.
        async listMissingPhrases(language, { status = '', q = '', type = '', priority = '', page = 1, size = 25 } = {}) {
            const filters = [language, status, q ? '%' + q.replace(/[\\%_]/g, '\\$&') + '%' : '', type, priority];
            const pageSize = Math.min(100, Math.max(1, Math.floor(Number(size)) || 25));
            const requested = Math.min(100000, Math.max(1, Math.floor(Number(page)) || 1));
            const [result] = await query(`${CLASSIFIED},
                filtered AS MATERIALIZED (SELECT * FROM classified ${FILTER}),
                counts AS (SELECT status, COUNT(*)::int AS n FROM classified GROUP BY status),
                totals AS (SELECT COUNT(*)::int AS total FROM filtered),
                bounds AS (SELECT total, GREATEST(1, CEIL(total::numeric / $6::int))::int AS pages FROM totals),
                paging AS (SELECT *, LEAST(pages, $7::int) AS page FROM bounds),
                items AS (SELECT * FROM filtered ORDER BY source_text, key_hash
                    LIMIT $6::int OFFSET (SELECT (page - 1) * $6::int FROM paging))
                SELECT total, pages, page,
                    COALESCE((SELECT jsonb_object_agg(status, n) FROM counts), '{}'::jsonb) AS counts,
                    COALESCE((SELECT jsonb_agg(to_jsonb(items) || jsonb_build_object(
                        'phrase_id', phrase_id::text, 'batch_id', batch_id::text, 'translator_id', translator_id::text)
                        ORDER BY source_text, key_hash) FROM items), '[]'::jsonb) AS items FROM paging`,
                [...filters, pageSize, requested]);
            return result;
        },
        // Same unique index as the Phrase Library (LOWER(BTRIM(source_text))), so the two cannot create a pair; nothing existing is updated.
        async addMissingPhrase(key, user) {
            const [item] = await query('SELECT source_text FROM portal_missing_phrases WHERE key_hash = $1', [key]);
            if (!item) return null;
            const source = canonical(item.source_text);
            const find = () => query(`SELECT id FROM portal_translations WHERE ${flat('source_text')} = $1 ORDER BY id LIMIT 1`, [norm(source)]);
            let [row] = await find();
            if (row) return { id: row.id, created: false };
            [row] = await query(`INSERT INTO portal_translations (source_text, english_text, combined_text, updated_by) VALUES ($1, $1::text, $1::text, $2)
                ON CONFLICT (LOWER(BTRIM(source_text))) DO NOTHING RETURNING id`, [source, user]);
            if (!row) return { id: (await find())[0]?.id ?? null, created: false };
            clearMemo();
            return { id: row.id, created: true };
        },
        getMissingPhrases: (language, keys) => query(`${CLASSIFIED} SELECT * FROM classified WHERE key_hash = ANY($2::text[])`, [language, keys]),
        // Ignore and verify are per language. An empty reason reopens. Verification lapses when the translation text changes.
        async setMissingPhraseStates(language, states, user) {
            if (!states.length) return [];
            const rows = await query(`INSERT INTO portal_missing_phrase_state (key_hash, language_code, ignore_reason, verified_text, updated_by)
                SELECT c.key_hash, $1, input.reason, input.verified, $3
                FROM jsonb_to_recordset($2::jsonb) AS input(key_hash text, reason text, verified text)
                JOIN portal_missing_phrases c ON c.key_hash = input.key_hash
                ON CONFLICT (key_hash, language_code) DO UPDATE SET ignore_reason = EXCLUDED.ignore_reason, verified_text = EXCLUDED.verified_text,
                    updated_by = EXCLUDED.updated_by, updated_at = NOW()
                WHERE (portal_missing_phrase_state.ignore_reason, portal_missing_phrase_state.verified_text)
                    IS DISTINCT FROM (EXCLUDED.ignore_reason, EXCLUDED.verified_text)
                RETURNING key_hash`, [language, JSON.stringify(states), user]);
            return rows.map(row => row.key_hash);
        }
    };
}

const fail = (code, message) => ({ code, message });

// Returns { code, message } on refusal, or { code: 0, message } saying what really changed. Drafts, submission, review
// and publishing stay in the existing task and review pages; "assign" creates an ordinary translation batch.
export async function applyQueueAction(store, user, body = {}, manifest = [], language = '') {
    if (user.role !== 'admin') return fail(403, 'Only a Reviewer can change the queue.');
    const { action } = body;
    if (!['import', 'add', 'assign', 'verify', 'ignore', 'reopen'].includes(action)) return fail(400, 'Unknown action.');
    const audit = detail => store.recordSecurityEvent({ eventType: 'missing_phrase_' + action, actor: user.username, subject: language || 'all', detail });
    if (action === 'import') {
        const count = await store.importMissingPhrases(manifest);
        await audit(`${count} phrases imported`);
        return { code: 0, message: `Imported ${count} phrases.` };
    }
    const keys = [...new Set([body.key].flat())];
    if (!keys.length || keys.length > 50 || keys.some(k => typeof k !== 'string' || !/^[a-f0-9]{64}$/.test(k))) return fail(400, 'Select between 1 and 50 phrases.');
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
    if (action === 'ignore' && !reason) return fail(400, 'Give a reason for ignoring.');
    if (action === 'assign' && !/^[1-9]\d{0,11}$/.test(body.translator)) return fail(400, 'Choose a Translator.');
    if (typeof language !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(language) || language === 'en') return fail(400, 'Choose a target language.');
    if (action === 'assign') {
        const target = await store.findTranslatorById(body.translator);
        const allowed = target?.status === 'active' && !target.deactivated_at
            && (await store.getTranslatorLanguages(body.translator)).some(l => l.code === language && l.enabled);
        if (!allowed) return fail(400, 'Choose an active Translator assigned to this language.');
    }
    const items = await store.getMissingPhrases(language, keys);
    const done = [], phraseIds = [], registered = [], states = [];
    for (const item of items) {
        const open = ['new', 'untranslated', 'invalid'].includes(item.status);
        if (action === 'ignore' || action === 'reopen') {
            if ((action === 'ignore') === (item.status === 'ignored')) continue;
            states.push({ key_hash: item.key_hash, reason: action === 'ignore' ? reason : null, verified: null });
            continue;
        } else if (action === 'verify') {
            if (item.status !== 'translated') continue;
            states.push({ key_hash: item.key_hash, reason: null, verified: item.translation });
            continue;
        } else if (action === 'add') {
            if (item.status !== 'new' || !(await store.addMissingPhrase(item.key_hash, user.username))?.created) continue;
        } else {
            if (!open) continue; // already assigned, in review, done, ignored or covered by a template
            const registration = item.phrase_id ? { id: item.phrase_id } : await store.addMissingPhrase(item.key_hash, user.username);
            if (!registration?.id) continue;
            if (registration.created) registered.push(item.key_hash.slice(0, 8));
            phraseIds.push(registration.id);
        }
        done.push(item.key_hash.slice(0, 8));
    }
    if (states.length) done.push(...(await store.setMissingPhraseStates(language, states, user.username)).map(key => key.slice(0, 8)));
    if (action === 'assign' && phraseIds.length) {
        try {
            await store.createTranslationBatch({ translatorId: body.translator, language, title: 'Missing translations', phraseIds, actor: user.username, requireUnassigned: true });
        } catch (error) {
            if (registered.length) await audit(`No task created; ${registered.length} source phrases registered: ${registered.join(' ')}`.slice(0, 500));
            if (!(error instanceof TypeError)) console.error('Queue assignment failed:', error.code || 'unknown');
            return fail(error instanceof TypeError ? 400 : 503, 'No task was created: ' + (error instanceof TypeError ? error.message : 'The task service is temporarily unavailable.') + (registered.length ? ` ${registered.length} source phrases were registered, without translations.` : ''));
        }
    }
    if (done.length) await audit(`${done.length} phrases: ${done.join(' ')}`.slice(0, 500));
    const skipped = keys.length - done.length;
    return { code: 0, message: `${done.length} of ${keys.length} changed.` + (skipped ? ` ${skipped} skipped (not eligible for this action).` : '') };
}
