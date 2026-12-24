import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

const statusOf = task => {
    if (task.batch_status === 'closed') return ['Closed', 'is-muted'];
    if (Number(task.returned_count || 0)) return ['Changes requested', 'is-warning'];
    if (Number(task.remaining_count || 0) === 0 && Number(task.submitted_count || 0)) return ['Under review', 'is-pending'];
    if (Number(task.published_count || 0) === Number(task.phrase_count || 0)) return ['Published', 'is-published'];
    return ['In progress', 'is-active'];
};

export default async function translatorTasks(req, res) {
    const { user, tasks = [], languages = [], correctionsOnly = false } = req.translator;
    const language = languages.some(item => item.code === req.query?.language) ? req.query.language : '';
    const query = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const status = correctionsOnly ? 'corrections' : ['open','closed','corrections','review'].includes(req.query?.status) ? req.query.status : '';
    const filtered = tasks.filter(task => (!correctionsOnly || task.batch_status === 'open') && (!language || task.language_code === language)
        && (!query || (task.title + ' ' + (task.instructions || '')).toLowerCase().includes(query.toLowerCase()))
        && (!status || (status === 'corrections' ? Number(task.returned_count || 0) > 0
            : status === 'review' ? Number(task.submitted_count || 0) > 0 : task.batch_status === status)));
    const rows = filtered.map(task => {
        const [label, tone] = statusOf(task);
        const total = Number(task.phrase_count || 0);
        const completed = Number(task.draft_count || 0) + Number(task.submitted_count || 0) + Number(task.published_count || 0);
        const percent = total ? Math.min(100, Math.round(completed / total * 100)) : 0;
        const due = task.due_date ? String(task.due_date instanceof Date ? task.due_date.toISOString() : task.due_date).slice(0, 10) : '';
        return `<article class="trn-task-card" data-task-id="${Number(task.id)}" data-task-due="${e(due)}" data-task-open="${task.batch_status === 'open' && Number(task.published_count) < total}">
            <div class="trn-task-card-top"><span class="trn-language-chip"><b>${e(task.language_code.toUpperCase())}</b>${e(task.language_name)}</span><span class="trn-status ${tone}">${label}</span></div>
            <h2>${e(task.title)}</h2><p>${e(task.instructions || 'No additional instructions were provided.')}</p>
            <div class="trn-task-meta"><span><small>Assigned phrases</small><strong>${Number(task.phrase_count)}</strong></span><span><small>Published</small><strong>${Number(task.published_count || 0)}</strong></span><span><small>Under review</small><strong>${Number(task.submitted_count || 0)}</strong></span><span><small>Due date</small><strong>${task.due_date ? e(new Date(task.due_date).toLocaleDateString('en-GB')) : 'Not set'}</strong></span></div>
            <span class="trn-task-progress-label">${completed} / ${total} translated or reviewed · ${percent}%</span><progress class="trn-task-progress" value="${Math.min(completed,total)}" max="${Math.max(1,total)}" aria-label="Task translation progress"></progress>
            <p data-deadline-reminder hidden></p><div class="trn-editor-actions"><a class="trn-secondary" href="/team/translator/tasks/${Number(task.id)}" data-open-task>${task.batch_status === 'closed' ? 'View history' : Number(task.returned_count || 0) ? 'Continue corrections' : 'Open task'} →</a>
            <button class="trn-secondary" type="button" data-pin-task hidden aria-pressed="false">Pin</button></div>
        </article>`;
    }).join('');
    const body = `<section class="trn-page-intro"><div><h2>${correctionsOnly ? 'Returned translations' : 'My translation tasks'}</h2><p>${correctionsOnly ? 'Check Reviewer feedback, update the flagged phrases and resubmit your work.' : 'Manage the translation batches assigned to your languages.'}</p></div><span class="trn-count">${filtered.length} of ${tasks.length} tasks</span></section>
        <form method="GET" action="${correctionsOnly ? '/team/translator/corrections' : '/team/translator/tasks'}" class="trn-task-filters">
            <label>Language<select name="language"><option value="">All assigned languages</option>${languages.map(item => `<option value="${e(item.code)}"${item.code === language ? ' selected' : ''}>${e(item.name)}</option>`).join('')}</select></label>
            ${correctionsOnly ? '' : `<label>Status<select name="status"><option value="">All statuses</option>${[['open','Open'],['corrections','Needs corrections'],['review','Under review'],['closed','Closed']].map(([value,label]) => `<option value="${value}"${value === status ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`}
            <label>Search tasks<input name="q" type="search" value="${e(query)}" maxlength="100" placeholder="Search title or instructions"></label>
            <button type="submit" class="trn-primary">Apply filters</button><a class="trn-secondary" href="${correctionsOnly ? '/team/translator/corrections' : '/team/translator/tasks'}">Clear</a>
        </form>${rows ? '<label class="trn-task-sort" hidden>Task order<select data-task-sort><option value="priority">Pinned and nearest deadline</option><option value="default">Workspace order</option></select></label>' : ''}
        <div class="trn-task-grid" data-task-grid>${rows || (correctionsOnly ? '<div class="trn-empty"><strong>No corrections waiting</strong><p>Returned work appears here while it is awaiting resubmission.</p></div>' : tasks.length ? '<div class="trn-empty"><strong>No matching tasks</strong><p>Change the language, status or search filters.</p></div>' : '<div class="trn-empty"><strong>No translation tasks yet</strong><p>Your Reviewer will assign phrases and deadlines here when work is ready.</p></div>')}</div>`;
    return res.send(translatorShell({ title: correctionsOnly ? 'Correction inbox' : 'Translation tasks', user, active: correctionsOnly ? 'corrections' : 'tasks', body, csrfToken: req.translator.csrfToken }));
}
