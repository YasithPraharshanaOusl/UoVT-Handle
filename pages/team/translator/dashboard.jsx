import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const dateLabel = value => value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo' }) : 'No deadline';

export default async function translatorDashboard(req, res) {
    const { user, languages = [], tasks = [] } = req.translator;
    const total = tasks.reduce((sum, row) => sum + Number(row.phrase_count || 0), 0);
    const published = tasks.reduce((sum, row) => sum + Number(row.published_count || 0), 0);
    const submitted = tasks.reduce((sum, row) => sum + Number(row.submitted_count || 0), 0);
    const returned = tasks.reduce((sum, row) => sum + Number(row.returned_count || 0), 0);
    const recent = tasks.slice(0, 5).map(task => {
        const label = task.batch_status === 'closed' ? 'Closed'
            : Number(task.returned_count || 0) ? 'Changes requested'
                : Number(task.submitted_count || 0) ? 'Under review' : 'In progress';
        const tone = label === 'Under review' ? 'is-pending' : label === 'Changes requested' ? 'is-warning' : label === 'Closed' ? 'is-muted' : 'is-active';
        return `<article class="trn-task-row"><span class="trn-task-icon">文</span><span class="trn-task-copy"><strong>${e(task.title)}</strong><small>${e(task.language_name)} · ${Number(task.phrase_count)} phrases · Due ${e(dateLabel(task.due_date))}</small></span><span class="trn-status ${tone}">${label}</span><a href="/team/translator/tasks/${Number(task.id)}">Open →</a></article>`;
    }).join('');
    const languageCards = languages.map(language => `<a class="trn-language-chip" href="/team/translator/tasks?language=${encodeURIComponent(language.code)}"><b>${e(language.code.toUpperCase())}</b>${e(language.name)} →</a>`).join('');
    const body = `
        <section class="trn-welcome"><div><h2>Good day, ${e(user.name)}</h2><p>Work through your assigned phrases, save your drafts and submit completed translations for review.</p></div><a class="trn-primary" href="/team/translator/tasks">View my tasks <span>→</span></a></section>
        <section class="trn-panel phrase-editor" data-translator-tour hidden><h2>Get started</h2><ol>
            <li><a href="/team/translator/phrases">Choose a phrase and save a draft</a>.</li>
            <li>Submit the saved draft to your Reviewer.</li>
            <li><a href="/team/translator/corrections">Check the correction inbox</a> for returned phrases.</li>
        </ol><a class="trn-secondary" href="/team/translator/help">Read the help guide</a> <button type="button" class="trn-secondary">Dismiss guide</button></section>
        <section class="trn-metrics">
            <article><span>Assigned phrases</span><strong>${total}</strong><small>Across your task batches</small></article>
            <article><span>Submitted for review</span><strong>${submitted}</strong><small>Waiting for Reviewer</small></article>
            <article><span>Published</span><strong>${published}</strong><small>Approved translations</small></article>
            <article><span>Returned for changes</span><strong>${returned}</strong><small><a href="/team/translator/corrections">Review corrections →</a></small></article>
        </section>
        <section class="trn-quick-tools" aria-label="Language workspace tools">
            <a class="trn-panel" href="/team/translator/missing-phrases"><span class="trn-tool-symbol" aria-hidden="true">◉</span><strong>Missing translations</strong><span>Discover source phrases and check translation status</span></a>
            <a class="trn-panel" href="/team/translator/toolkit"><span class="trn-tool-symbol" aria-hidden="true">Aa</span><strong>Language toolkit</strong><span>Scratch editor, terminology and quality checks</span></a>
            <a class="trn-panel" href="/team/translator/corrections"><span class="trn-tool-symbol" aria-hidden="true">↺</span><strong>Correction inbox</strong><span>${returned} phrase${returned === 1 ? '' : 's'} awaiting your update</span></a>
            <a class="trn-panel" href="/team/translator/tasks?status=review"><span class="trn-tool-symbol" aria-hidden="true">✓</span><strong>Review status</strong><span>${submitted} phrase${submitted === 1 ? '' : 's'} awaiting approval</span></a>
        </section>
        <div class="trn-dashboard-grid">
            <section class="trn-panel"><div class="trn-panel-heading"><div><h2>Recent tasks</h2><p>Pick up where you left off.</p></div><a href="/team/translator/tasks">All tasks →</a></div>
                <div class="trn-task-list">${recent || '<div class="trn-empty"><strong>No tasks assigned yet</strong><p>When Reviewer assigns translation work to your account, it will appear here.</p></div>'}</div>
            </section>
            <aside class="trn-panel"><div class="trn-panel-heading"><div><h2>Your languages</h2><p>Only assigned languages are available.</p></div></div>
                <div class="trn-language-list">${languageCards || '<span class="trn-muted">No language assignments yet. Contact Reviewer.</span>'}</div>
                <div class="trn-panel-note"><strong>Review process</strong><p>Saving a draft does not change the live website. Submitted work becomes public only after Reviewer approval.</p></div>
            </aside>
        </div>`;
    return res.send(translatorShell({ title: 'Language management dashboard', user, active: 'overview', body, csrfToken: req.translator.csrfToken }));
}
