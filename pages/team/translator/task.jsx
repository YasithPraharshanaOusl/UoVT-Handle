import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const locked = status => ['submitted', 'published'].includes(status);

export default async function translatorTask(req, res) {
    const { user, task, taskError = '', unsavedDraft } = req.translator;
    const phrases = task.phrases || [];
    const cards = phrases.map((phrase, index) => {
        const isLocked = locked(phrase.status) || task.batch_status === 'closed';
        const state = phrase.status === 'published' ? ['Published', 'is-published']
            : phrase.status === 'submitted' ? ['Under review', 'is-pending']
                : phrase.status === 'changes_requested' ? ['Changes requested', 'is-warning']
                    : phrase.status === 'in_progress' ? ['Draft saved', 'is-active'] : ['Not started', 'is-muted'];
        return `<article class="trn-phrase-card" id="phrase-${Number(phrase.id)}">
            <header class="trn-phrase-head"><span class="trn-phrase-number">PHRASE ${String(index + 1).padStart(2, '0')}</span><span class="trn-status ${state[1]}">${state[0]}</span></header>
            <div class="trn-source-block"><span>ENGLISH SOURCE</span><p>${e(phrase.source_text)}</p></div>
            ${phrase.published_text ? `<div class="trn-published-block"><span>CURRENTLY PUBLISHED</span><p>${e(phrase.published_text)}</p></div>` : '<div class="trn-published-block is-empty"><span>CURRENTLY PUBLISHED</span><p>No approved translation yet.</p></div>'}
            ${phrase.review_note ? `<div class="trn-review-note"><strong>Admin feedback</strong><p>${e(phrase.review_note)}</p></div>` : ''}
            <form method="POST" action="/team/translator/tasks/${Number(task.id)}" class="trn-form trn-editor-form">
                <input type="hidden" name="action" value="save"><input type="hidden" name="workId" value="${Number(phrase.id)}">
                <label>${e(task.language_name)} translation<textarea name="translation" maxlength="4000" rows="3" lang="${e(task.language_code)}" dir="auto" ${isLocked ? 'disabled' : ''} placeholder="Write your translation here…">${e(unsavedDraft?.workId === Number(phrase.id) && !isLocked ? unsavedDraft.translation : phrase.draft_text || '')}</textarea></label>
                <div class="trn-editor-footer"><small>Keep placeholders such as {term} and {period} unchanged.</small>${isLocked ? '<span class="trn-muted">This phrase is locked while it is under review or already published.</span>' : '<button class="trn-secondary" type="submit">Save draft</button>'}</div>
            </form>
        </article>`;
    }).join('');
    const canSubmit = task.batch_status === 'open' && phrases.length > 0 && phrases.some(item => ['assigned','in_progress','changes_requested'].includes(item.status));
    const submittedCount = phrases.filter(item => item.status === 'submitted').length;
    const publishedCount = phrases.filter(item => item.status === 'published').length;
    const body = `<section class="trn-page-intro"><div><p class="trn-eyebrow">${e(task.language_code.toUpperCase())} · TRANSLATION BATCH</p><h2>${e(task.title)}</h2><p>${e(task.instructions || 'Translate each English phrase into the assigned language. Save each draft before submitting.')}</p></div><a class="trn-secondary" href="/team/translator/tasks">← Back to tasks</a></section>
        ${taskError ? '<p class="trn-notice is-error" role="alert">' + e(taskError) + '</p>' : ''}
        ${req.query?.saved ? '<p class="trn-notice is-success" role="status">Draft saved.</p>' : ''}
        ${req.query?.submitted ? '<p class="trn-notice is-success" role="status">Your translations have been submitted for Admin review.</p>' : ''}
        <section class="trn-task-summary"><span><small>Target language</small><strong>${e(task.language_name)}</strong></span><span><small>Phrases</small><strong>${phrases.length}</strong></span><span><small>Under review</small><strong>${submittedCount}</strong></span><span><small>Published</small><strong>${publishedCount}</strong></span><span><small>Due date</small><strong>${task.due_date ? e(new Date(task.due_date).toLocaleDateString('en-GB')) : 'Not set'}</strong></span></section>
        ${task.batch_status === 'closed' ? '<p class="trn-notice is-info">This task batch is closed. You can view its history but cannot make further changes.</p>' : ''}
        <div class="trn-phrase-list">${cards || '<div class="trn-empty"><strong>No phrases in this task</strong></div>'}</div>
        ${canSubmit ? `<form method="POST" action="/team/translator/tasks/${Number(task.id)}" class="trn-submit-panel"><input type="hidden" name="action" value="submit"><div><strong>Ready for Admin review?</strong><p>Submit all remaining drafts in this batch. Every phrase must have a translation and all placeholders must match the source.</p></div><button class="trn-primary" type="submit">Submit task for review →</button></form>` : ''}
        <p class="trn-footnote">Your drafts are private. The public website changes only after an Admin approves each submitted phrase.</p>`;
    return res.send(translatorShell({ title: 'Translation task', user, active: 'tasks', body, csrfToken: req.translator.csrfToken }));
}
