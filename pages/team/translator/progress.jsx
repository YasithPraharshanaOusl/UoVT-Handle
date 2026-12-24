import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';
import { decodeReviewFeedback } from '../../../lib/translator-review-feedback.js';

const colomboDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' });
const words = new Intl.Segmenter('si', { granularity: 'word' });

export default async function translatorProgress(req, res) {
    const { user, store } = req.translator;
    const now = new Date();
    const since = new Date(now.getTime() - 29 * 86400000);
    const start = new Date(colomboDate.format(since) + 'T00:00:00+05:30');
    const today = colomboDate.format(now);
    const [revisions, tasks] = await Promise.all([store.listTranslatorProgress(user.id, start), store.listTranslatorTasks(user.id)]);
    const days = new Map();
    const corrections = new Map();
    const countedDrafts = new Set();
    for (const revision of revisions) {
        const date = colomboDate.format(new Date(revision.created_at));
        if (!days.has(date)) days.set(date, { words: 0, approved: 0 });
        const daily = days.get(date);
        if (revision.state === 'published') daily.approved++;
        if (revision.state === 'draft' && !countedDrafts.has(`${date}:${revision.work_id}`)) {
            countedDrafts.add(`${date}:${revision.work_id}`);
            for (const segment of words.segment(revision.translation_text)) if (segment.isWordLike) daily.words++;
        }
        if (revision.state === 'changes_requested') {
            const { note } = decodeReviewFeedback(revision.review_note);
            if (note) corrections.set(note, (corrections.get(note) || 0) + 1);
        }
    }
    const deadlines = tasks.filter(task => task.due_date && task.batch_status === 'open' && Number(task.published_count) < Number(task.phrase_count));
    const topNotes = [...corrections].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const body = `<section class="trn-panel phrase-editor"><h2>Last 30 days</h2>
        <p data-daily-word-count="${days.get(today)?.words || 0}"><strong>${days.get(today)?.words || 0}</strong> words translated today</p>
        <table class="trn-progress-table"><thead><tr><th scope="col">Date</th><th scope="col">Words translated</th><th scope="col">Approvals</th></tr></thead>
        <tbody>${[...days].map(([date, daily]) => `<tr><th scope="row">${e(date)}</th><td>${daily.words}</td><td>${daily.approved}</td></tr>`).join('')
            || '<tr><td colspan="3">No translation activity in this period.</td></tr>'}</tbody></table></section>
        <section class="trn-panel phrase-editor"><h2>Reviewer corrections</h2>${topNotes.length ? `<ul>${topNotes.map(([note, count]) => `<li>${e(note)} (${count})</li>`).join('')}</ul>` : '<p>No corrections in this period.</p>'}</section>
        <section class="trn-panel phrase-editor"><h2>My activity</h2>
            ${revisions.length ? `<ul>${revisions.slice(0, 20).map(item => `<li>${e(colomboDate.format(new Date(item.created_at)))} · ${e(({ draft: 'Saved draft', submitted: 'Submitted for review', changes_requested: 'Reviewer requested changes', published: 'Published' })[item.state])} · ${e(item.source_text)}</li>`).join('')}</ul>` : '<p>No activity in this period.</p>'}</section>
        <section class="trn-panel"><h2>Deadlines</h2>${deadlines.length ? `<ul>${deadlines.map(task => `<li><a href="/team/translator/tasks/${Number(task.id)}">${e(task.title)}</a> · ${e(task.due_date instanceof Date ? task.due_date.toISOString().slice(0, 10) : task.due_date)}</li>`).join('')}</ul>` : '<p>No outstanding deadlines.</p>'}</section>`;
    return res.send(translatorShell({ title: 'My progress', user, active: 'progress', body }));
}
