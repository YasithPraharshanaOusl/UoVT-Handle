import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { decodeReviewFeedback } from '../../../lib/translator-review-feedback.js';

const editable = status => ['assigned', 'in_progress', 'changes_requested'].includes(status);
const states = {
    assigned: ['Not started','is-muted'], in_progress: ['Draft saved','is-active'],
    changes_requested: ['Changes requested','is-warning'], submitted: ['Under review','is-pending'],
    published: ['Published','is-published']
};
const tokenList = source => [...new Set(String(source || '').match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || [])];
const dateLabel = value => value ? new Date(value).toLocaleDateString('en-GB', { timeZone:'Asia/Colombo' }) : 'Not set';

export default async function translatorTask(req, res) {
    const { user, task, taskError = '', unsavedDraft, conflict = false } = req.translator;
    const phrases = task.phrases || [];
    const isOpen = task.batch_status === 'open';
    const publishedCount = phrases.filter(item => item.status === 'published').length;
    const submittedCount = phrases.filter(item => item.status === 'submitted').length;
    const draftCount = phrases.filter(item => editable(item.status) && String(item.draft_text || '').trim()).length;
    const remaining = phrases.filter(item => editable(item.status) && !String(item.draft_text || '').trim()).length;
    const corrections = phrases.filter(item => item.status === 'changes_requested').length;
    const done = draftCount + submittedCount + publishedCount;
    const percent = phrases.length ? Math.round(100 * done / phrases.length) : 0;
    const canSubmit = isOpen && phrases.some(item => editable(item.status));
    const languageOptions = (user.languages || []).map(item => `<option value="${e(item.code)}"${item.code === task.language_code ? ' selected' : ''}>${e(item.name)}</option>`).join('');
    const initial = Number(unsavedDraft?.workId || phrases.find(item => item.status === 'changes_requested')?.id || phrases.find(item => editable(item.status))?.id || phrases[0]?.id || 0);
    const queue = phrases.map((phrase, index) => {
        const [label, tone] = states[phrase.status] || ['Unavailable','is-muted'];
        return `<li data-queue-row data-status="${e(phrase.status)}"><a href="#phrase-${Number(phrase.id)}" data-phrase-link="${Number(phrase.id)}"><span class="trn-queue-index">${index + 1}</span><span class="trn-queue-copy"><span>${e(phrase.source_text)}</span><small class="trn-status ${tone}">${label}</small></span></a></li>`;
    }).join('');
    const cards = phrases.map((phrase, index) => {
        const id = Number(phrase.id), isLocked = !editable(phrase.status) || !isOpen;
        const [label, tone] = states[phrase.status] || ['Unavailable','is-muted'];
        const hasUnsaved = Number(unsavedDraft?.workId) === id;
        const draft = hasUnsaved && !isLocked ? unsavedDraft.translation : phrase.draft_text || '';
        const next = phrases.slice(index + 1).find(item => editable(item.status));
        const previous = phrases[index - 1], following = phrases[index + 1];
        const tokens = tokenList(phrase.source_text);
        const feedback = decodeReviewFeedback(phrase.review_note);
        return `<article class="trn-phrase-card trn-studio-card" id="phrase-${id}" data-phrase-card data-phrase-id="${id}" data-status="${e(phrase.status)}" data-initial-dirty="${hasUnsaved && !isLocked ? 'true' : 'false'}">
            <header class="trn-studio-card-head"><div><small class="trn-phrase-number">Phrase ${index + 1} of ${phrases.length}</small><span class="trn-status ${tone}">${label}</span></div><nav class="trn-phrase-nav" aria-label="Phrase navigation">${previous ? `<a class="trn-secondary" href="#phrase-${Number(previous.id)}" data-phrase-link="${Number(previous.id)}">← Previous</a>` : ''}${following ? `<a class="trn-secondary" href="#phrase-${Number(following.id)}" data-phrase-link="${Number(following.id)}">Next →</a>` : ''}</nav></header>
            ${feedback.note ? `<div class="trn-review-note"><strong>Reviewer correction request</strong>${feedback.excerpt ? `<p>Flagged excerpt from your submitted translation:</p><blockquote dir="auto"><mark>${e(feedback.excerpt)}</mark></blockquote>` : ''}<p>${e(feedback.note)}</p><small>Update the draft below, then resubmit it for review.</small></div>` : ''}
            ${hasUnsaved && conflict ? `<div class="trn-conflict"><strong>Saved version on the server</strong><p dir="auto">${e(phrase.draft_text || 'No draft saved.')}</p><strong>Your unsaved version</strong><p dir="auto">${e(unsavedDraft.translation)}</p><p>Compare both versions before retrying. Locked phrases cannot be changed.</p></div>` : ''}
            <form method="POST" action="/team/translator/tasks/${Number(task.id)}" class="trn-form trn-editor-form" data-draft-form>
                <input type="hidden" name="action" value="save"><input type="hidden" name="workId" value="${id}"><input type="hidden" name="revision" value="${Number(phrase.revision_no || 0)}">
                <div class="trn-editor-columns">
                    <section class="trn-source-editor"><header><span class="trn-column-label">Source · English</span>${!isLocked ? '<button type="button" class="trn-tool-button" data-copy-source hidden>Copy source</button>' : ''}</header>
                    <div class="trn-source-text" lang="en" dir="auto" data-source>${e(phrase.source_text)}</div>
                    ${phrase.published_text ? `<div class="trn-published-reference"><strong>Currently published</strong><p lang="${e(task.language_code)}" dir="auto" data-published>${e(phrase.published_text)}</p>${!isLocked ? '<button type="button" class="trn-tool-button" data-use-published hidden>Use as draft</button>' : ''}</div>` : '<p class="trn-unpublished">No published translation for this phrase.</p>'}</section>
                    <section class="trn-target-editor"><label for="target-${id}" class="trn-column-label">Target · ${e(task.language_name)}</label>
                    <textarea id="target-${id}" data-target ${hasUnsaved ? `data-server-draft="${e(phrase.draft_text || '')}"` : ''} name="translation" maxlength="4000" rows="7" lang="${e(task.language_code)}" dir="auto" ${isLocked ? 'readonly' : ''} placeholder="Write your translation here…">${e(draft)}</textarea>
                    ${!isLocked && tokens.length ? `<div class="trn-token-row"><span>Required placeholders</span>${tokens.map(token => `<button type="button" class="trn-token" data-insert-token="${e(token)}" hidden>${e(token)}</button>`).join('')}</div>` : ''}
                    <div class="trn-quality"><span data-quality role="status">${isLocked ? 'Read-only' : 'Preserve all source placeholders.'}</span><span data-character-count>${String(draft).length}/4000</span></div></section>
                </div>
                ${isLocked ? '<p class="trn-muted">This phrase cannot be edited in its current state.</p>' : `<div class="trn-editor-actions"><span data-dirty-state>${hasUnsaved ? 'Unsaved text' : 'Save before moving to another phrase.'}</span><button class="trn-secondary" type="submit">Save draft</button>${next ? `<button class="trn-primary" type="submit" name="nextPhrase" value="${Number(next.id)}">Save & next →</button>` : ''}</div>`}
            </form>
        </article>`;
    }).join('');
    const body = `<section class="trn-page-intro"><div><div class="trn-studio-context"><span class="trn-language-chip"><b>${e(task.language_code.toUpperCase())}</b>${e(task.language_name)}</span><span>Due ${e(dateLabel(task.due_date))}</span></div><h2>${e(task.title)}</h2><p>${e(task.instructions || 'Translate the English source into your assigned language.')}</p></div><div class="trn-studio-header-actions"><a class="trn-secondary" href="/team/translator/tasks?language=${encodeURIComponent(task.language_code)}">← Tasks</a>${languageOptions ? `<form method="GET" action="/team/translator/tasks" class="trn-switch-language"><label>Switch language<select name="language">${languageOptions}</select></label><button type="submit" class="trn-secondary">View tasks →</button></form>` : ''}</div></section>
        ${taskError ? '<p class="trn-notice is-error" role="alert">' + e(taskError) + '</p>' : ''}
        ${req.query?.saved ? '<p class="trn-notice is-success" role="status">Draft saved.</p>' : ''}
        ${req.query?.submitted ? '<p class="trn-notice is-success" role="status">Your translations have been submitted for Reviewer review.</p>' : ''}
        <section class="trn-studio-progress"><div><strong>${done} of ${phrases.length} translated or reviewed</strong><span>${percent}%</span></div><progress max="${Math.max(1, phrases.length)}" value="${done}" aria-label="Translation progress"></progress><div class="trn-studio-stats"><span>${remaining} missing</span><span>${draftCount} drafts</span><span>${corrections} corrections</span><span>${submittedCount} in review</span><span>${publishedCount} published</span></div></section>
        ${!isOpen ? '<p class="trn-notice is-info">This batch is closed. Editing is unavailable.</p>' : ''}
        <div class="trn-studio-layout" data-studio data-initial-phrase="${initial}" data-language="${e(task.language_code)}" data-task-id="${Number(task.id)}">
            <section class="trn-studio-queue" aria-label="Phrase queue"><header><h3>Phrase queue</h3><span data-queue-count>${phrases.length} phrases</span></header>
                <div class="trn-queue-filters" data-enhanced hidden><label>Search phrases<input type="search" data-phrase-search placeholder="Find text"></label><label>Status<select data-phrase-filter><option value="all">All phrases</option><option value="assigned">Not started</option><option value="in_progress">Drafts</option><option value="changes_requested">Corrections</option><option value="submitted">Under review</option><option value="published">Published</option></select></label></div>
                <ol class="trn-queue-list">${queue}</ol><p data-queue-empty hidden>No matching phrases.</p>
            </section>
            <div class="trn-studio-content"><div class="trn-phrase-list">${cards || '<p class="trn-empty">No phrases in this task.</p>'}</div>
            ${phrases.length ? `<section class="trn-memory-panel" data-memory hidden><div class="trn-memory-head"><div><h3>Translation memory & terminology</h3><p>Search published website translations in ${e(task.language_name)}. Glossary mode finds short approved terms and phrases.</p></div></div>
                <form data-memory-form class="trn-memory-form"><label>Lookup type<select name="kind"><option value="memory">Translation memory</option><option value="glossary">Glossary / terms</option></select></label><label>Search in English or ${e(task.language_name)}<input name="q" type="search" minlength="2" maxlength="120" required placeholder="e.g. study materials"></label><button type="submit" class="trn-primary">Find matches</button><button type="button" class="trn-secondary" data-use-search-source>Use source</button></form>
                <p data-memory-status role="status">Search when you need a reference.</p><div data-memory-results class="trn-memory-results"></div>
            </section>` : ''}</div>
        </div>
        ${canSubmit ? `<form method="POST" action="/team/translator/tasks/${Number(task.id)}" class="trn-submit-panel" data-submit-batch><input type="hidden" name="action" value="submit"><div><strong>Submit for review</strong><p>${remaining ? `Save translations for the remaining ${remaining} incomplete phrase(s) first.` : 'Submit all saved editable drafts. Published content changes only after approval.'}</p></div><button class="trn-primary" type="submit" ${remaining ? 'disabled' : ''}>Submit batch →</button></form>` : ''}`;
    return res.send(translatorShell({ title:'Translation studio', user, active:'tasks', body, csrfToken:req.translator.csrfToken, scripts:['/js/translator-studio.js'] }));
}
