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
    const { user, tasks = [] } = req.translator;
    const rows = tasks.map(task => {
        const [label, tone] = statusOf(task);
        const canOpen = task.batch_status !== 'closed' || Number(task.returned_count || 0);
        return `<article class="trn-task-card">
            <div class="trn-task-card-top"><span class="trn-language-chip"><b>${e(task.language_code.toUpperCase())}</b>${e(task.language_name)}</span><span class="trn-status ${tone}">${label}</span></div>
            <h2>${e(task.title)}</h2><p>${e(task.instructions || 'No additional instructions were provided.')}</p>
            <div class="trn-task-meta"><span><small>Assigned phrases</small><strong>${Number(task.phrase_count)}</strong></span><span><small>Published</small><strong>${Number(task.published_count || 0)}</strong></span><span><small>Under review</small><strong>${Number(task.submitted_count || 0)}</strong></span><span><small>Due date</small><strong>${task.due_date ? e(new Date(task.due_date).toLocaleDateString('en-GB')) : 'Not set'}</strong></span></div>
            <div class="trn-progress"><span style="width:${Math.min(100, Math.round((Number(task.published_count || 0) / Math.max(1, Number(task.phrase_count || 0))) * 100))}%"></span></div>
            <a class="trn-secondary${canOpen ? '' : ' is-disabled'}" href="${canOpen ? '/translator/tasks/' + Number(task.id) : '#'}"${canOpen ? '' : ' aria-disabled="true"'}>${Number(task.returned_count || 0) ? 'Continue corrections' : 'Open task'} →</a>
        </article>`;
    }).join('');
    const body = `<section class="trn-page-intro"><div><p class="trn-eyebrow">ASSIGNED TO YOU</p><h2>My tasks</h2><p>These translation batches are assigned to your account and language permissions.</p></div><span class="trn-count">${tasks.length} task batches</span></section>
        <div class="trn-task-grid">${rows || '<div class="trn-empty"><strong>No translation tasks yet</strong><p>Admin will assign phrases and deadlines here when work is ready.</p></div>'}</div>`;
    return res.send(translatorShell({ title: 'My tasks', user, active: 'tasks', body, csrfToken: req.translator.csrfToken }));
}
