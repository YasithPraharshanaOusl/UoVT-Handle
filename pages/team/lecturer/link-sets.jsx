import { escapeHtml as e } from '../../../lib/html.js';
import { lecturerShell } from '../../../lib/lecturer-layout.js';

const STATUS = {
    draft: ['Draft', 'is-muted'],
    pending: ['Under review', 'is-pending'],
    published: ['Published', 'is-published'],
    changes_requested: ['Changes requested', 'is-warning'],
    archived: ['Archived', 'is-muted']
};

export default async function lecturerLinkSets(req, res) {
    const { user, sets = [] } = req.lecturer;
    const rows = sets.map(row => {
        const [label, tone] = STATUS[row.status] || STATUS.draft;
        const editable = ['draft', 'changes_requested', 'published'].includes(row.status);
        const link = row.status === 'published' ? `<a class="lec-secondary-button" href="/team/lecturer/sets/${e(row.public_id)}" target="_blank" rel="noopener">Open student view ↗</a>` : '';
        return `<article class="lec-set-card"><div class="lec-set-card-top"><span class="lec-set-icon">▤</span><span class="lec-status ${tone}">${label}</span></div><h2>${e(row.title || 'Untitled Link Set')}</h2><p>${e(row.description || row.subject_title || 'No description added.')}</p><div class="lec-set-meta"><span>${e(row.subject_title || 'Subject not set')}</span><span>${e(row.category || '')}</span><span>Period ${Number(row.semester)}</span></div>${row.review_note ? `<p class="lec-review-note"><strong>Reviewer note:</strong> ${e(row.review_note)}</p>` : ''}<div class="lec-set-actions">${editable ? `<a class="lec-primary-button" href="/team/lecturer/link-sets/${Number(row.id)}/edit">${row.status === 'published' ? 'Create update' : 'Edit Link Set'} →</a>` : ''}${link}</div></article>`;
    }).join('');
    const body = `
        <section class="lec-page-intro"><div><p class="lec-eyebrow">TEACHING MATERIALS</p><h2>My Link Sets</h2><p>Collect related lecture recordings, notes, slides and references into one student-friendly page.</p></div><a class="lec-primary-button" href="/team/lecturer/link-sets/new">＋ New Link Set</a></section>
        <div class="lec-set-grid">${rows || '<div class="lec-empty"><strong>No Link Sets yet</strong><p>Create a collection, add the links in the order students should follow, then submit it as one Resource for review.</p><a class="lec-primary-button" href="/team/lecturer/link-sets/new">Create your first Link Set →</a></div>'}</div>`;
    return res.send(lecturerShell({ title: 'My Link Sets', user, active: 'link-sets', body, csrfToken: req.lecturer.csrfToken }));
}
