import { escapeHtml as e } from '../../../lib/html.js';
import { lecturerShell } from '../../../lib/lecturer-layout.js';

export default async function lecturerLinkSetEditor(req, res) {
    const { user, assignments = [], categories = [], linkSet = null } = req.lecturer;
    const values = req.lecturer.editorValues || {};
    const current = linkSet || {};
    const read = (key, fallback = '') => values[key] !== undefined ? String(values[key] ?? '') : String(current[key] ?? fallback ?? '');
    const itemText = req.lecturer.editorItemsText ?? '';
    const locked = current.status === 'pending' || current.status === 'archived';
    const selectedAssignment = read('assignmentId', current.assignment_id || assignments[0]?.id || '');
    const categoryOptions = categories.map(category => `<option value="${e(category.slug)}"${read('category', current.category || categories[0]?.slug) === category.slug ? ' selected' : ''}>${e(category.label)}</option>`).join('');
    const assignmentOptions = assignments.map(row => {
        const label = [row.degree_course || row.department, row.degree_course ? row.department : '', row.faculty].filter(Boolean).join(' · ');
        return `<option value="${Number(row.id)}"${String(selectedAssignment) === String(row.id) ? ' selected' : ''}>${e(label)}</option>`;
    }).join('');
    const notice = req.query?.saved ? '<p class="lec-notice is-success" role="status">Draft saved successfully.</p>'
        : req.query?.submitted ? '<p class="lec-notice is-success" role="status">Link Set submitted for review.</p>'
        : req.lecturer.editorError ? `<p class="lec-notice is-error" role="alert">${e(req.lecturer.editorError)}</p>` : '';
    const status = current.revision_status || 'draft';
    const statusLabel = ({ draft: 'Draft', pending: 'Under review', published: 'Published', changes_requested: 'Changes requested', archived: 'Archived' })[status] || status;
    const form = `
        ${notice}
        ${locked ? `<div class="lec-notice is-info">This Link Set is ${e(statusLabel)} and cannot be edited at the moment.</div>` : ''}
        ${current.review_note ? `<div class="lec-review-note"><strong>Reviewer feedback</strong><p>${e(current.review_note)}</p></div>` : ''}
        <form method="POST" action="/team/lecturer/link-sets/${current.id ? Number(current.id) + '/edit' : 'new'}" class="lec-form lec-editor-form">
            ${current.id ? `<input type="hidden" name="setId" value="${Number(current.id)}">` : ''}
            <div class="lec-form-section"><h2>Build your teaching collection</h2><p>Students will see one Resource entry. Opening it will show every link below, in the same order.</p>
                <div class="lec-form-grid"><label>Link Set title<input name="title" value="${e(read('title'))}" maxlength="160" placeholder="e.g. Programming Fundamentals — Lecture Materials" required${locked ? ' readonly' : ''}></label>
                <label>Subject / course<input name="subjectTitle" value="${e(read('subjectTitle', current.subject_title))}" maxlength="160" placeholder="e.g. Programming Fundamentals" required${locked ? ' readonly' : ''}></label>
                <label>Academic assignment<select name="assignmentId" required ${locked ? 'disabled' : ''}>${assignmentOptions}</select></label>
                <label>Resource category<select name="category" required ${locked ? 'disabled' : ''}>${categoryOptions}</select></label>
                <label>Semester / study period<input name="semester" type="number" min="0" max="25" step="1" value="${e(read('semester', current.semester ?? 1))}" required${locked ? ' readonly' : ''}></label>
                <label>Batch <span class="lec-optional">(optional)</span><input name="batch" value="${e(read('batch', current.batch))}" maxlength="20" placeholder="e.g. 2024 intake"${locked ? ' readonly' : ''}></label></div>
                <label>Short description<textarea name="description" rows="3" maxlength="1000" placeholder="Explain what students will find in this collection."${locked ? ' disabled' : ''}>${e(read('description'))}</textarea></label>
            </div>
            <div class="lec-form-section"><h2>Links in this collection</h2><p>Add a title and HTTPS address for each link. The order here is the order students will see.</p>
                <div class="lec-link-rows" hidden></div><label class="lec-raw-links">Link list (one per line: title | HTTPS address)<textarea name="links" rows="10" maxlength="100000" placeholder="Lecture 01 — Introduction | https://example.com/lecture-01&#10;Lecture notes — PDF | https://example.com/notes.pdf&#10;Practical examples | https://example.com/practical" required ${locked ? 'disabled' : ''}>${e(itemText)}</textarea><small class="lec-field-help">HTTPS links only · Up to 50 links · Each link needs a clear title.</small></label>
            </div>
            <div class="lec-form-footer"><a class="lec-secondary-button" href="/team/lecturer/link-sets">${locked ? 'Back to Link Sets' : 'Cancel'}</a>${locked ? '' : `<button class="lec-secondary-button" type="submit" name="action" value="save">Save draft</button><button class="lec-primary-button" type="submit" name="action" value="submit">${status === 'published' ? 'Submit update for review' : 'Submit for Resource review'} →</button>`}</div>
        </form>${locked ? '' : '<script type="module" src="/js/lecturer-link-rows.js"></script>'}`;
    const body = `<section class="lec-page-intro"><div><p>Organise learning links once and publish them through one Resource URL.</p></div>${current.status ? `<span class="lec-status is-${e(status === 'published' ? 'published' : status === 'pending' ? 'pending' : status === 'changes_requested' ? 'warning' : 'muted')}">${e(statusLabel)}</span>` : ''}</section>${form}`;
    return res.send(lecturerShell({ title: locked ? 'Link Set details' : current.id ? 'Edit Link Set' : 'New Link Set', user, active: 'link-sets', body, csrfToken: req.lecturer.csrfToken }));
}
