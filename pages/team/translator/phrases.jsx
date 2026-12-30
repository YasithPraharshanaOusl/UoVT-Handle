import { helpButton, translatorHelp } from '../../../lib/translator-help.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { isNonTranslatableSource } from '../../../lib/translation-source.js';
import { decodeReviewFeedback } from '../../../lib/translator-review-feedback.js';
import { toolkitDictionary, toolkitInputTools, toolkitLookup, toolkitQuality, toolkitSuggestions } from '../../../lib/translator-toolkit-view.js';
import { loadPhraseLibrary, phraseEditor, phraseFilters, phraseId, phraseLibraryUrl, phrasePagination, phraseQueue, publishPhrase } from '../../../lib/phrase-library.js';
import { parsePhraseCsv, phraseCsv, similarNumberedPhrases } from '../../../lib/translator-phrase-batch.js';

const path = '/team/translator/phrases';
const workStatus = { assigned: 'Assigned', draft: 'Draft', in_progress: 'Draft saved', submitted: 'Under review', changes_requested: 'Correction requested', published: 'Published' };
const notices = { added: 'Phrase registered. You can now translate it.', draft: 'Draft saved.', submitted: 'Submitted for review.', published: 'Translation saved.', deleted: 'Selected phrases removed.' };

export default async function translatorPhrases(req, res) {
    const { user, languages, csrfToken, store } = req.translator;
    const canPublish = user.role === 'admin';
    const query = req.query || {};
    let message = typeof query.saved === 'string' && Object.hasOwn(notices, query.saved) ? notices[query.saved] : '';
    let failed = false;
    let unsaved;
    let batchErrors = [];
    let library;
    if (req.method === 'POST') {
        if (!languages.some(language => language.code === query.language && language.code !== 'en')) {
            return res.status(403).send('Choose an available translation language.');
        }
        const { action, translation, workId, revision, phraseIds, csv } = req.body || {};
        const id = phraseId(query.phrase);
        let result;
        let saved;
        if (action === 'add-phrase') {
            const source = typeof req.body?.sourceText === 'string' ? req.body.sourceText.trim() : '';
            if (!source || source.length > 200 || !/[A-Za-z]/.test(source) || /[\u0D80-\u0DFF<>\u0000-\u001F]/.test(source) || /https?:\/\/|[^\s@]+@[^\s@]+/.test(source)) {
                result = { status: 400, message: 'Enter a plain English UI phrase (1–200 characters), without private information, URLs or HTML.' };
            } else {
                const pool = store.getPool();
                await pool.query(`INSERT INTO portal_translations (source_text, english_text, sinhala_text, combined_text, translations, updated_by)
                    VALUES ($1, $1, '', '', jsonb_build_object('en', $1::text), $2)
                    ON CONFLICT (LOWER(BTRIM(source_text))) DO NOTHING`, [source, user.username]);
                const found = await pool.query('SELECT id FROM portal_translations WHERE LOWER(BTRIM(source_text)) = LOWER(BTRIM($1::text))', [source]);
                return res.redirect(303, phraseLibraryUrl(path, { language: query.language, phrase: found.rows[0]?.id, q: source, saved: 'added' }));
            }
        } else if (canPublish && (action === 'delete-phrase' || action === 'bulk-delete')) {
            const values = action === 'delete-phrase' ? [id] : Array.isArray(phraseIds) ? phraseIds : [phraseIds];
            const ids = values.map(phraseId);
            if (!ids.length || ids.length > 100 || ids.some(value => !value)) return res.status(400).send('Select between 1 and 100 valid phrases to delete.');
            const count = await store.deleteTranslations(ids);
            result = count ? { status: 200 } : { status: 404, message: 'The selected phrases no longer exist.' };
            saved = 'deleted';
        } else if (canPublish && action === 'publish') {
            result = await publishPhrase(store, { id, language: query.language, translation, actor: user.username, checkPlaceholders: true });
            saved = 'published';
        } else if (!canPublish && ['import-csv', 'apply-similar'].includes(action)) {
            let rows;
            try {
                if (action === 'import-csv') rows = parsePhraseCsv(csv, query.language);
                else {
                    library = await loadPhraseLibrary(store, languages, query, true);
                    const selected = library.selected;
                    const work = selected && Number(selected.id) === id ? await store.getTranslatorPhraseWork(user.id, query.language, id) : null;
                    if (!work?.draft_text || !['in_progress', 'changes_requested'].includes(work.status)) throw new TypeError('Save a draft for the source phrase first.');
                    const ids = new Set((Array.isArray(phraseIds) ? phraseIds : [phraseIds]).map(phraseId));
                    rows = similarNumberedPhrases(library.result.items, selected).filter(item => ids.has(item.id)).map(item => {
                        const number = new RegExp('\\b' + item.original + '\\b', 'g');
                        if (work.draft_text.match(number)?.length !== 1) throw new TypeError('The saved draft must contain the source number once.');
                        return { phraseId: item.id, expectedSource: item.source, expectedRevision: 0, translation: work.draft_text.replace(number, item.number) };
                    });
                }
                if (!rows.length) throw new TypeError('Choose at least one phrase with a translation.');
            } catch (error) {
                if (!(error instanceof TypeError)) throw error;
                return res.status(400).send(e(error.message));
            }
            for (const row of rows) {
                const outcome = await store.writeTranslatorPhrase({ ...row, translatorId: user.id, language: query.language, actor: user.username });
                if (outcome.status !== 200) batchErrors.push(`Phrase ${row.phraseId}: ${outcome.message}`);
            }
            result = { status: batchErrors.length === rows.length ? 409 : 200,
                message: `${rows.length - batchErrors.length} drafts saved${batchErrors.length ? `, ${batchErrors.length} skipped` : ''}.` };
        } else if (!canPublish && ['save-draft', 'submit-draft'].includes(action)) {
            const submit = action === 'submit-draft';
            result = await store.writeTranslatorPhrase({ translatorId: user.id, language: query.language, phraseId: id,
                workId, expectedRevision: typeof revision === 'string' && /^\d+$/.test(revision) ? Number(revision) : NaN,
                translation, submit, actor: user.username });
            saved = submit ? 'submitted' : 'draft';
            if (submit && result.status === 200) await store.recordSecurityEvent({
                eventType: 'translator_work_submitted', actor: user.username, subject: String(id), detail: 'Translator submitted a phrase for review.'
            });
        } else {
            return res.status(403).send('This action is unavailable in your workspace.');
        }
        if (result.status === 200 && saved) return res.redirect(303, phraseLibraryUrl(path, {
            language: query.language, q: query.q, status: query.status, sort: query.sort, pageSize: query.pageSize, page: phraseId(req.body?.advancePage) || query.page,
            workspace: canPublish ? 'reviewer' : '', phrase: saved === 'deleted' || phraseId(req.body?.advancePage) ? null : phraseId(req.body?.nextPhrase) || id, saved
        }));
        res.status(result.status);
        message = result.message;
        failed = result.status >= 400;
        if (typeof translation === 'string') unsaved = { id, value: translation.slice(0, 4000) };
    }

    library ||= await loadPhraseLibrary(store, languages, { ...query, workspace: canPublish ? 'reviewer' : '' }, true);
    const { selected, state, result } = library;
    if (query.export === 'csv' && req.method !== 'POST') {
        const rows = await Promise.all(result.items.map(async item => {
            const found = canPublish ? null : await store.getTranslatorPhraseWork(user.id, state.language, item.id);
            return [item.id, state.language, item.source_text, found?.draft_text || item.translations?.[state.language] || '', found?.id || '', found?.revision_no || 0];
        }));
        res.set('Content-Disposition', `attachment; filename="translations-${state.language || 'phrases'}.csv"`);
        return res.type('text/csv; charset=utf-8').send(Buffer.from(phraseCsv(rows), 'utf8'));
    }
    const work = selected && !canPublish ? await store.getTranslatorPhraseWork(user.id, state.language, selected.id) : null;
    const feedback = decodeReviewFeedback(work?.review_note);
    const history = selected ? await store.getTranslatorPhraseHistory({ translatorId: user.id, language: state.language,
        phraseId: selected.id, admin: canPublish }) : [];
    const approval = history.find(version => version.state === 'published');
    const reviewed = approval && history.find(version => version.state === 'submitted' && version.work_id === approval.work_id
        && Number(version.revision_no) < Number(approval.revision_no));
    const locked = work?.status === 'submitted';
    const published = selected?.translations?.[state.language] || '';
    const draft = work && !['assigned', 'published'].includes(work.status) ? work.draft_text : published;
    const target = !locked && selected && unsaved?.id === Number(selected.id) ? unsaved.value : draft;
    const action = selected ? e(phraseLibraryUrl(path, state, { phrase: selected.id })) : '';
    const notice = message ? `<p class="trn-notice ${failed ? 'is-error' : 'is-success'}" role="${failed ? 'alert' : 'status'}">${e(message)}</p>` : '';
    const similar = !canPublish && ['in_progress', 'changes_requested'].includes(work?.status) ? similarNumberedPhrases(result.items, selected) : [];
    const position = result.items.findIndex(item => Number(item.id) === Number(selected?.id));
    const neighbor = (offset, label) => {
        const item = position >= 0 && result.items[position + offset];
        return item ? `<a class="trn-secondary" href="${e(phraseLibraryUrl(path, state, { phrase: item.id }))}">${label}</a>` : '';
    };
    const variables = [...new Set(String(selected?.source_text || '').match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || [])];
    const templatePreview = variables.length ? `<section class="trn-template-preview" data-template-preview aria-label="Dynamic template preview"><h3>Template preview</h3>
        <small>Sample values only. Preview does not save or change your phrase.</small>
        ${variables.map(token => `<label>${e(token)}<input type="text" maxlength="80" data-template-value="${e(token.slice(1,-1))}" value="${token === '{count}' ? '2' : 'Sample'}"></label>`).join('')}
        <strong>Source</strong><p data-template-source lang="en"></p><strong>Target</strong><p data-template-target lang="${e(state.language)}" dir="auto"></p></section>` : '';
    const editor = selected ? `<div class="trn-workbench" data-toolkit data-phrase-toolkit data-technical="${isNonTranslatableSource(selected.source_text)}" data-workspace="${canPublish ? 'reviewer' : ''}">
        <nav class="trn-workbench-jump" aria-label="Editor panels"><a href="#translation-workbench">Translate</a><a href="#translation-helpers">Language helpers</a></nav>
        <div class="trn-workbench-main" id="translation-workbench">
        <section class="trn-panel phrase-editor">
            <header class="trn-panel-heading trn-phrase-editor-heading">
                <div><h2>Phrase editor</h2><small class="trn-phrase-id">Phrase #${e(selected.id)}</small>${work ? ` <span class="trn-count">${workStatus[work.status]}</span>` : ''}</div>
                <div class="trn-editor-nav" aria-label="Phrase actions">
                ${canPublish ? `<form method="POST" class="pl-delete" action="${action}" data-confirm="Delete this phrase and all of its translations?"><button type="submit" class="trn-secondary" name="action" value="delete-phrase" data-delete-one>Delete phrase</button></form>` : ''}<button type="button" class="trn-secondary" data-pane="queue" hidden>Phrase list</button>${neighbor(-1,'← Previous')}${neighbor(1,'Next →')}
                <button type="button" class="trn-secondary" data-bookmark-phrase data-bookmark-id="${e(selected.id)}" data-bookmark-language="${e(state.language)}" data-bookmark-label="${e(selected.source_text)}" hidden aria-pressed="false">Bookmark</button><button type="button" class="trn-secondary" data-pane="feed" hidden>Language helpers</button></div></header>
            ${feedback.note ? `<div class="trn-review-note"><strong>Reviewer correction request</strong>${feedback.excerpt ? `<blockquote dir="auto"><mark>${e(feedback.excerpt)}</mark></blockquote>` : ''}<p>${e(feedback.note)}</p></div>` : ''}
            <form class="trn-form" method="POST" action="${action}" data-phrase-edit data-original="${e(draft)}" data-phrase="${e(selected.id)}"
                data-owner="${e((canPublish ? 'reviewer:' : 'translator:') + user.username)}" data-revision="${work?.revision_no || 0}">
                <input type="hidden" name="workId" value="${e(work?.id || '')}"><input type="hidden" name="revision" value="${work?.revision_no || 0}">
                <input type="hidden" data-toolkit-language value="${e(state.language)}">
                <div data-draft-recovery hidden><p data-recovery-status role="status"></p>
                    <button type="button" class="trn-secondary" data-restore-recovery>Restore browser copy</button>
                    <button type="button" class="trn-secondary" data-discard-recovery>Discard browser copy</button></div>
                ${phraseEditor({ source: selected.source_text, target, published: canPublish || published === target ? '' : published, language: state.language, readOnly: locked, advanced: true })}
                <div class="trn-editor-actions">${locked ? '<p>This draft is waiting for review.</p>' : `
                    <button class="trn-primary" type="submit" name="action" value="${canPublish ? 'publish' : 'save-draft'}" data-save-phrase>${canPublish ? 'Save and publish' : 'Save draft'}</button>
                    ${!canPublish && work?.draft_text && ['in_progress', 'changes_requested'].includes(work.status) ? '<button class="trn-secondary" type="submit" name="action" value="submit-draft" data-submit-phrase>Submit for review</button>' : ''}
                    <button type="submit" class="trn-secondary" data-advance-save name="action" value="${canPublish ? 'publish' : 'save-draft'}" hidden>${canPublish ? 'Publish & next' : 'Save draft & next'}</button>
                    <span data-unsaved hidden>Unsaved</span><span class="trn-save-hint" data-save-hint hidden><kbd>Ctrl / Cmd</kbd> + <kbd>Enter</kbd> to save</span>`}</div>
                ${toolkitQuality()}
                <p class="trn-term-note" data-consistency role="status"></p><p class="trn-term-note" data-glossary-warning role="status"></p>
                ${toolkitInputTools()}
            </form>
            <div class="trn-phrase-extras">${canPublish ? '' : `
            <a class="trn-secondary" href="/team/translator/messages?language=${encodeURIComponent(state.language)}&amp;phrase=${e(selected.id)}">Ask Reviewer</a>
            <details class="phrase-history" data-private-note data-note-url="/team/translator/notes?language=${encodeURIComponent(state.language)}&amp;phrase=${e(selected.id)}">
                <summary>Private note</summary><form class="trn-form" data-note-form>
                    <label>Note<textarea name="note" dir="auto" maxlength="2000" rows="3" disabled></textarea></label>
                    <button type="submit" class="trn-secondary" disabled>Save note</button><p data-note-status role="status"></p></form></details>`}
            ${similar.length ? `<details class="phrase-history"><summary>Apply saved draft to similar phrases</summary>
                <form class="trn-form" method="POST" action="${action}"><p>Replace the number for each selected phrase. Existing work stays in place.</p>
                    ${similar.map(item => `<label><input type="checkbox" name="phraseIds" value="${item.id}"> ${e(item.source)}</label>`).join('')}
                    <button class="trn-secondary" name="action" value="apply-similar" type="submit">Create drafts</button></form></details>` : ''}
            </div>
        </section>
        </div>
        <aside class="trn-workbench-helper" id="translation-helpers" aria-label="Context and linguistic helpers">
        <div class="trn-helper-tabs" data-helper-tabs role="tablist" aria-label="Helpers" hidden>
            ${[['suggestions', 'Suggestions'], ['search', 'Search'], ['preview', 'Preview'], ['history', 'History']].map(([id, label]) =>
                `<button type="button" role="tab" id="helper-tab-${id}" aria-controls="helper-${id}" data-helper-tab="${id}">${label}</button>`).join('')}
        </div>
        <div class="trn-helper-pane" id="helper-suggestions" data-helper-pane="suggestions"><section class="trn-panel" data-phrase-terms hidden><h3>Glossary</h3></section>${toolkitSuggestions()}</div>
        <div class="trn-helper-pane" id="helper-search" data-helper-pane="search">${toolkitLookup()}${toolkitDictionary()}
            <section class="trn-panel"><button type="button" class="trn-secondary" data-read-guide>Style guide</button>
            <p class="trn-guide-text" dir="auto" lang="${e(state.language)}" role="status" data-guide-text hidden></p><a class="trn-tool-link" href="/team/translator/glossary?language=${encodeURIComponent(state.language)}${canPublish ? '&amp;workspace=reviewer' : ''}" target="_blank" rel="noopener">${canPublish ? 'Manage language resources' : 'Browse language resources'} ↗</a></section></div>
        <div class="trn-helper-pane" id="helper-preview" data-helper-pane="preview">
        <section class="trn-panel" aria-label="Phone-width preview"><h3>Phone-width preview</h3>
            <div class="phrase-phone"><h3 data-preview-text lang="${e(state.language)}" dir="auto"></h3><article class="trn-panel" data-preview-text lang="${e(state.language)}" dir="auto"></article>
            <span class="trn-primary" data-preview-text lang="${e(state.language)}" dir="auto"></span></div></section>
        ${templatePreview}
        </div>
        <div class="trn-helper-pane" id="helper-history" data-helper-pane="history">
        ${reviewed && approval.translation_text !== reviewed.translation_text ? `<details class="trn-panel phrase-history"><summary>Reviewer changes</summary>
            <div class="trn-editor-columns"><div><strong>You submitted</strong><p dir="auto">${e(reviewed.translation_text)}</p></div><div><strong>Reviewer published</strong><p dir="auto">${e(approval.translation_text)}</p></div></div></details>` : ''}
        <section class="trn-panel phrase-history"><h3>Version history</h3>
            ${history.length ? history.map(version => `<details><summary>${e(workStatus[version.state] || version.state)} · ${e(new Date(version.created_at).toLocaleString('en-GB'))}</summary>
                <div class="trn-editor-columns"><div><strong>Earlier version</strong><p dir="auto" data-history-text>${e(version.translation_text)}</p></div>
                <div><strong>Current saved text</strong><p dir="auto">${e(draft)}</p></div></div>
                ${locked ? '' : `<button class="trn-secondary" type="button" data-use-history>${canPublish ? 'Load into editor' : 'Load as draft'}</button>`}</details>`).join('') : '<p>No review or draft revisions yet.</p>'}
        </section>
        </div>
        </aside>
    </div>` : '';
    const body = `<div data-phrase-view data-view-owner="${e((canPublish ? 'reviewer:' : 'translator:') + user.username)}" data-language="${e(state.language)}">${notice}${batchErrors.length ? `<ul>${batchErrors.map(error => `<li>${e(error)}</li>`).join('')}</ul>` : ''}
        <div class="trn-phrase-head">${phraseFilters(path, library, true)}
        <div class="trn-phrase-actions-bar"><div class="trn-phrase-toolbar">
        ${state.language ? `<details class="phrase-editor" name="phrase-tools"><summary>+ Add phrase</summary>
            <div class="trn-menu"><form class="trn-form" method="POST" action="${e(phraseLibraryUrl(path, { language: state.language }))}">
                <label>English source text<input name="sourceText" maxlength="200" required placeholder="e.g. Other Session"></label>
                <p>Enter the exact public UI text. Existing phrases are reused. Do not include student details, passwords or private messages.</p>
                <button class="trn-primary" type="submit" name="action" value="add-phrase">Add and open editor</button>
            </form></div></details>` : ''}
        <details class="phrase-editor" name="phrase-tools" data-phrase-bookmarks hidden><summary>Bookmarks</summary><div class="trn-menu"><ul></ul></div></details>
        ${state.language ? `<details class="phrase-editor" name="phrase-tools"><summary>CSV</summary><div class="trn-menu">
            <a class="trn-secondary" href="${e(phraseLibraryUrl(path, state, { export: 'csv' }))}">Export visible phrases</a>
            ${canPublish ? '' : `<form class="trn-form" method="POST" action="${e(phraseLibraryUrl(path, state))}" data-csv-import>
                <label>Choose CSV file<input type="file" accept=".csv,text/csv" data-csv-file></label>
                <label>CSV contents<textarea name="csv" rows="5" maxlength="9000" required></textarea></label>
                <button type="submit" class="trn-secondary" name="action" value="import-csv">Import drafts</button><p data-csv-status role="status"></p></form>`}</div></details>` : ''}
        ${canPublish ? '' : '<a class="trn-tool-link" href="/team/translator/drafts">Find and replace</a>'}
        </div>
        ${phrasePagination(path, library)}</div></div>
        <div class="phrase-workspace">${phraseQueue(path, library, canPublish, { compact: true })}${editor}</div></div>`;
    if (req.headers?.['x-phrase-view'] === '1') {
        res.set('Cache-Control', 'private, no-store');
        return res.send(body);
    }
    const controls = `<div class="pl-controls" data-mode-controls hidden>
        <div role="group" aria-label="Phrase source"><button type="button" data-list="library">Library</button><button type="button" data-list="missing">Missing</button></div>
        <button type="button" data-open-scratch>Scratchpad</button>
        <div role="group" aria-label="Editor mode">
            <button type="button" data-mode="simple" title="Editor only">Simple</button>
            <button type="button" data-mode="standard" title="List and editor">Standard</button>
            <button type="button" data-mode="advanced" title="List, editor and language helpers">Advanced</button>
        </div>
        ${helpButton}
    </div><noscript><a href="/team/translator/missing-phrases${canPublish ? '?workspace=reviewer' : ''}">Missing translations</a> · <a href="/team/translator/toolkit${canPublish ? '?workspace=reviewer' : ''}">Language toolkit</a></noscript><div data-phrase-feedback role="status" aria-live="polite"></div>`;
    const scratch = `<dialog class="pl-scratch" aria-labelledby="scratch-title">
        <header><h2 id="scratch-title">Scratchpad</h2>
        <button type="button" class="trn-secondary" data-load-source>Use current phrase</button>
        <button type="button" class="trn-secondary" data-use-scratch>Insert translation</button>
        <button type="button" class="trn-secondary" data-close-scratch>Close</button></header>
        <p>Text stays here while you switch phrases. Reloading clears it.</p>
        <p role="status" data-scratch-status></p>
    </dialog>`;
    return res.send(translatorShell({ title: 'Phrase library', user, active: 'phrases', body: controls + body + scratch + translatorHelp(canPublish), csrfToken, styles: ['/css/translator-phrases.css', '/css/translator-resources.css'], scripts: ['/js/translator-resources.js', '/js/translator-icons.js', '/js/translator-toolkit.js', '/js/translator-phrases.js', '/js/translator-input-tools.js', '/js/phrase-panels.js', '/js/phrase-navigation.js'] }));
}
