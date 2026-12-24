import { escapeHtml as e } from '../../../lib/html.js';
import { lecturerShell } from '../../../lib/lecturer-layout.js';

const STATUS = {
    draft: ['Draft', 'is-muted'],
    pending: ['Under review', 'is-pending'],
    published: ['Published', 'is-published'],
    changes_requested: ['Changes requested', 'is-warning'],
    archived: ['Archived', 'is-muted']
};

export default async function lecturerDashboard(req, res) {
    const { user, assignments = [], sets = [] } = req.lecturer;
    const published = sets.filter(row => row.status === 'published').length;
    const pending = sets.filter(row => row.status === 'pending').length;
    const drafts = sets.filter(row => ['draft', 'changes_requested'].includes(row.status)).length;
    const recent = sets.slice(0, 5).map(row => {
        const [label, tone] = STATUS[row.status] || STATUS.draft;
        return `<article class="lec-set-row"><span class="lec-set-icon">▤</span><span class="lec-set-copy"><strong>${e(row.title || 'Untitled Link Set')}</strong><small>${e(row.subject_title || 'Subject not set')} · ${e(row.category || '')}</small></span><span class="lec-status ${tone}">${label}</span><a href="/team/lecturer/link-sets/${Number(row.id)}/edit" aria-label="Edit ${e(row.title || 'Link Set')}">Open →</a></article>`;
    }).join('') || '<div class="lec-empty"><strong>Your teaching library starts here.</strong><p>Create your first Link Set to organise videos, notes, slides and references under one Resource link.</p><a class="lec-primary-button" href="/team/lecturer/link-sets/new">Create a Link Set →</a></div>';
    const assignmentRows = assignments.map(row => `<div class="lec-assignment"><span class="lec-assignment-mark">${e(String(row.department || 'A').slice(0, 1).toUpperCase())}</span><span><strong>${e(row.degree_course || row.department)}</strong><small>${e([row.department, row.faculty, row.university].filter(Boolean).join(' · '))}</small></span></div>`).join('');
    const body = `
        <section class="lec-welcome">
            <div><p class="lec-eyebrow">YOUR ACADEMIC SPACE</p><h2>Good day, ${e(user.name)}</h2><p>Organise teaching materials and share them with students through one clear Resource link.</p></div>
            <a class="lec-primary-button" href="/team/lecturer/link-sets/new">＋ Create Link Set</a>
        </section>
        <section class="lec-metrics">
            <article><span>Published collections</span><strong>${published}</strong><small>Available in Resources</small></article>
            <article><span>Under review</span><strong>${pending}</strong><small>Waiting for a reviewer</small></article>
            <article><span>Drafts &amp; updates</span><strong>${drafts}</strong><small>Ready for you to continue</small></article>
        </section>
        <div class="lec-dashboard-grid">
            <section class="lec-panel"><div class="lec-panel-heading"><div><h2>Recent Link Sets</h2><p>Your latest teaching collections and review updates.</p></div><a href="/team/lecturer/link-sets">View all →</a></div><div class="lec-set-list">${recent}</div></section>
            <section class="lec-panel"><div class="lec-panel-heading"><div><h2>Academic assignments</h2><p>Access granted by your Admin.</p></div></div><div class="lec-assignment-list">${assignmentRows || '<p class="lec-muted">No active academic assignment. Contact Admin.</p>'}</div><div class="lec-panel-note"><strong>Scope protection</strong><p>Link Sets can only be submitted to the department or degree course assigned to your account.</p></div></section>
        </div>
        <section class="lec-next-steps"><div><p class="lec-eyebrow">YOUR WORKSPACE TOOLKIT</p><h2>More academic tools are planned</h2><p>Start with Link Sets. Additional teaching tools can be connected to the same course and student scope as they are introduced.</p></div><div class="lec-tool-grid"><span><b>◷</b> Lecture schedule</span><span><b>▣</b> Assignments</span><span><b>✓</b> Student submissions</span><span><b>✎</b> Course announcements</span></div></section>`;
    return res.send(lecturerShell({ title: 'Overview', user, active: 'overview', body, csrfToken: req.lecturer.csrfToken }));
}
