import { escapeHtml as e } from '../../../lib/html.js';
import { managementCan } from '../../../lib/management-auth.js';
import { managementHead, managementTopbar, managementEnd, managementPage } from '../../../lib/management-layout.js';

const HERE = '/team/management/lecturer-resources';
const idOf = value => /^\d{1,12}$/.test(String(value || '')) ? Number(value) : 0;

export default async function lecturerResourcesPage(req, res) {
    const { manager, store } = req.management;
    if (!manager || !managementCan(manager, 'management.lecturers.review')) {
        return res.status(403).send('Your account does not have permission to review Lecturer resources.');
    }
    const go = (message, error = false) => res.redirect(303, HERE + '?' + (error ? 'err' : 'ok') + '=' + encodeURIComponent(message));

    try {
        if (req.method === 'POST') {
            const body = req.body || {};
            const id = idOf(body.id);
            const decision = String(body.decision || '');
            const note = String(body.note || '').trim().slice(0, 500);
            if (!id || !['approve', 'reject'].includes(decision)) return go('Choose a valid Link Set review action.', true);
            if (decision === 'reject' && !note) return go('Add a short explanation when requesting changes.', true);
            const changed = await store.reviewLecturerLinkSet(id, decision === 'approve', manager.username, note);
            if (!changed) return go('This Link Set has already changed or is no longer awaiting review.', true);
            await store.recordSecurityEvent({
                eventType: 'lecturer_link_set_' + (decision === 'approve' ? 'approved' : 'changes_requested'),
                actor: manager.username, subject: String(id),
                detail: decision === 'approve'
                    ? 'Lecturer Link Set approved and published as one Resource entry.'
                    : 'Changes requested for a Lecturer Link Set.'
            });
            return go(decision === 'approve'
                ? 'Link Set approved. One Resource entry has been published.'
                : 'Changes requested. The Lecturer can update and resubmit the collection.');
        }

        const pending = await store.listPendingLecturerLinkSets();
        const reviewRows = await Promise.all(pending.slice(0, 50).map(row => store.getPendingLecturerLinkSetReview(row.id)));
        const sets = reviewRows.filter(Boolean);
        const notice = req.query?.ok
            ? '<p class="mw-inline-notice is-success" role="status">' + e(String(req.query.ok).slice(0, 240)) + '</p>'
            : req.query?.err ? '<p class="mw-inline-notice is-error" role="alert">' + e(String(req.query.err).slice(0, 240)) + '</p>' : '';

        const cards = sets.map(set => {
            const items = set.items.map((item, index) =>
                '<li><span class="lr-item-number">' + String(index + 1).padStart(2, '0') + '</span><span><strong>' + e(item.label) + '</strong>' +
                (item.description ? '<small>' + e(item.description) + '</small>' : '') +
                '</span><a href="' + e(item.url) + '" target="_blank" rel="noopener noreferrer">Open ↗</a></li>'
            ).join('');
            return `<article class="lr-review-card">
                <header class="lr-review-head"><div><span class="lr-kicker">LECTURER LINK SET · #${Number(set.id)}</span><h2>${e(set.title)}</h2><p>${e(set.description || 'No collection description provided.')}</p></div><span class="lr-state">Awaiting review</span></header>
                <div class="lr-review-meta"><span><small>Lecturer</small><strong>${e(set.lecturer_name)} · @${e(set.lecturer_username)}</strong></span><span><small>Department</small><strong>${e(set.department)}${set.degree_course ? ' · ' + e(set.degree_course) : ''}</strong></span><span><small>Subject</small><strong>${e(set.subject_title)}</strong></span><span><small>Resource category</small><strong>${e(set.category)}</strong></span><span><small>Study period</small><strong>${Number(set.semester) === 0 ? 'Pre-academic' : 'Period ' + Number(set.semester)}</strong></span><span><small>Batch</small><strong>${e(set.batch || 'All batches')}</strong></span></div>
                <section class="lr-link-preview"><div class="lr-section-title"><strong>Collection contents</strong><span>${set.items.length} links · ordered for students</span></div><ol>${items}</ol></section>
                <form method="POST" action="${HERE}" class="lr-review-actions"><input type="hidden" name="id" value="${Number(set.id)}"><label>Review note <span>Required when requesting changes</span><textarea name="note" rows="2" maxlength="500" placeholder="Explain what the Lecturer should correct, if needed"></textarea></label><div><button class="admin-button" type="submit" name="decision" value="approve">Approve &amp; publish one Resource</button><button class="admin-secondary-button" type="submit" name="decision" value="reject">Request changes</button></div></form>
            </article>`;
        }).join('');

        const body = `<header class="mgmt-page-head"><div><p class="mgmt-eyebrow">ACADEMIC RESOURCE GOVERNANCE</p><h1>Lecturer resources</h1><p>Review the collection as a whole. Approval publishes exactly one Resource entry that opens the Lecturer's ordered Link Set.</p></div><span class="lr-count">${sets.length} waiting</span></header>
            ${notice}
            <section class="lr-guidance"><strong>One collection · one Resource link</strong><p>Check the subject, academic scope and each destination below. Approving publishes one internal collection URL; it does not add every child URL separately to the Resources library.</p></section>
            ${cards || '<section class="mw-content-card lr-empty"><span>✓</span><h2>No Lecturer collections waiting</h2><p>New Link Sets will appear here after Lecturers submit them for review.</p></section>'}`;
        return res.send(`<!doctype html><html lang="en"><head>${managementHead('Lecturer resources')}<link href="/css/lecturer-review.css" rel="stylesheet"></head><body>${managementTopbar('lecturer-resources', manager, req.management.csrfToken)}${managementPage(body)}${managementEnd()}</body></html>`);
    } catch (error) {
        console.error('Lecturer resource review page failed:', error);
        return res.status(503).send('Lecturer resource review is temporarily unavailable.');
    }
}
