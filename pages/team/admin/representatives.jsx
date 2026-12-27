import { escapeHtml } from '../../../lib/html.js';
import { batchLabel } from '../../../lib/resource-batch.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { periodLabel } from '../../../lib/library-period.js';
import { LINK_TYPE_LABELS, guessLinkType } from '../../../lib/representative-form.js';
import { resolvePersonState, validateEraseConfirmation } from '../../../lib/people-state.js';

function initials(name) {
    return String(name || 'R')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => part[0] || '')
        .join('')
        .toUpperCase();
}

export default async function representativeManagementPage(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.representatives.manage')) return res.redirect(302, '/team/admin/login');
        await store.initialize();
        if (req.method === 'POST') {
            const actor = (await adminUsername(store)) || 'admin';
            const b = req.body || {};
            const repAction = typeof b.action === 'string' ? b.action : '';
            const repUser = typeof b.username === 'string' ? b.username.trim() : '';
            const go = (msg, type = 'success') => res.redirect(303, `/team/admin/representatives?${type === 'error' ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
            if (!repUser) return go('Choose a valid representative.', 'error');
            if (repAction === 'erase' && store.eraseRepresentative) {
                if (!validateEraseConfirmation(b.confirmErase, repUser)) return go('Type ERASE to permanently remove representative history.', 'error');
                if (await store.eraseRepresentative(repUser)) {
                    await store.recordSecurityEvent({ eventType: 'representative_erased', severity: 'warning', actor, subject: repUser, detail: `Admin permanently erased representative ${repUser}.` });
                    return go(`${repUser} representative access and history erased.`);
                }
                return go('Representative not found.', 'error');
            }
            if (['block', 'unblock', 'remove', 'reset'].includes(repAction) && store.setRepresentativeState) {
                const days = b.blockFor === 'permanent' ? null : (/^\d{1,4}$/.test(String(b.blockFor || '')) ? Number(b.blockFor) : 7);
                if (await store.setRepresentativeState(repUser, { action: repAction, days, reason: b.reason }, actor)) {
                    await store.recordSecurityEvent({ eventType: `representative_${repAction}`, actor, subject: repUser, detail: `Admin ${repAction} representative ${repUser}.` });
                    return go(`Representative ${repUser}: ${repAction} saved.`);
                }
                return go('Representative could not be updated.', 'error');
            }
            return go('That action is not known.', 'error');
        }
        const okMsg = typeof req.query?.ok === 'string' ? req.query.ok.slice(0, 200) : '';
        const errMsg = typeof req.query?.err === 'string' ? req.query.err.slice(0, 200) : '';
        const [requests, submissions, categories, history] = await Promise.all([
            store.getAdminRepresentativeRequests(),
            store.listAdminRepresentativeSubmissions(),
            // Hidden categories too, so a link sent for one still shows its name here.
            typeof store.getResourceCategories === 'function' ? store.getResourceCategories({ includeInactive: true }) : [],
            typeof store.listAdminRepresentativeHistory === 'function' ? store.listAdminRepresentativeHistory().catch(() => null) : null
        ]);
        const categoryName = slug => categories.find(category => category.slug === slug)?.label || slug || 'Lecture videos';
        // The audience the representative asked for, in words, so the admin sees exactly what approving will do.
        const audienceText = submission => {
            const own = submission.degree_course ? `${submission.department} · ${submission.degree_course}` : submission.department;
            if (submission.audience_mode === 'public') return 'All students, from every university';
            if (submission.audience_mode === 'courses' && (submission.audience_course_names || []).length) return `Degree courses: ${submission.audience_course_names.join(', ')}`;
            return `Only ${own}`;
        };
        const pendingRequests = requests.filter(request => request.status === 'pending').length;
        const approvedRequests = requests.filter(request => request.status === 'approved').length;
        const coverage = new Map();
        for (const row of requests) {
            if (row.status !== 'approved' || !resolvePersonState(row).active || row.department_id == null) continue;
            const entry = coverage.get(row.department_id) || { name: [row.assigned_university, row.assigned_faculty, row.assigned_department].filter(Boolean).join(' · '), count: 0 };
            entry.count++;
            coverage.set(row.department_id, entry);
        }
        const pendingLinks = requests.reduce((sum, row) => sum + (Number(row.pending_submissions) || 0), 0);
        const historyRows = history === null ? '<p>Submission history unavailable.</p>' : history.length ? '<ul class="p3-readable-list">' + history.map(row => '<li><strong>' + escapeHtml(row.title) + '</strong><span>' + escapeHtml(row.username) + ' · ' + escapeHtml(row.status) + ' · submitted ' + escapeHtml(String(row.created_at ? new Date(row.created_at).toLocaleDateString("en-GB", {timeZone:"Asia/Colombo"}) : "Unknown")) + '</span></li>').join('') + '</ul>' : '<p>No reviewed submissions yet.</p>';

        const renderRequest = (request, index) => {
            const name = request.display_name || request.username;
            const isPending = request.status === 'pending';
            const repState = resolvePersonState(request);
            const isBlockedOrRemoved = repState.state === 'blocked_until' || repState.state === 'blocked_permanent' || repState.state === 'removed';
            const statusClass = isBlockedOrRemoved ? 'is-rejected' : request.status === 'approved' ? 'is-approved' : request.status === 'rejected' ? 'is-rejected' : 'is-pending';
            const statusLabel = isBlockedOrRemoved ? repState.label : request.status === 'approved' ? 'Access granted' : request.status === 'rejected' ? 'Declined' : 'Needs your review';
            const drawerId = 'rep-state-' + index;
            const stateControls = !isPending ? `<button type="button" class="admin-secondary-button" data-drawer-open="${drawerId}">Manage access</button><div class="am-drawer-backdrop" data-drawer-backdrop="${drawerId}" hidden></div><div class="am-drawer" id="${drawerId}" role="dialog" aria-modal="true" aria-label="Representative state controls" hidden><header class="am-drawer-head"><h2>${escapeHtml(name)}</h2><button type="button" class="admin-secondary-button" data-drawer-close>Close</button></header>
                <div class="am-drawer-body">
                    ${isBlockedOrRemoved
                        ? `<form method="POST" action="/team/admin/representatives"><input type="hidden" name="action" value="reset"><input type="hidden" name="username" value="${escapeHtml(request.username)}"><button class="admin-button" type="submit">Unblock / reset &amp; restore</button></form>`
                        : `<form method="POST" action="/team/admin/representatives" class="admin-inline-form">
                                <input type="hidden" name="action" value="block"><input type="hidden" name="username" value="${escapeHtml(request.username)}">
                                <select name="blockFor" aria-label="Block length"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanently</option></select>
                                <input name="reason" maxlength="200" placeholder="Reason (optional)" aria-label="Reason">
                                <button class="admin-secondary-button" type="submit">Block</button>
                           </form>
                           <form method="POST" action="/team/admin/representatives"><input type="hidden" name="action" value="remove"><input type="hidden" name="username" value="${escapeHtml(request.username)}"><button class="admin-secondary-button" type="submit" data-confirm="Remove representative access? Data will be retained.">Remove (keep data)</button></form>`}
                    <form method="POST" action="/team/admin/representatives" class="admin-inline-form">
                        <input type="hidden" name="action" value="erase"><input type="hidden" name="username" value="${escapeHtml(request.username)}">
                        <label>Type ERASE to delete forever <input name="confirmErase" placeholder="ERASE" required></label>
                        <button class="admin-danger-button" type="submit">Erase representative</button>
                    </form>
                </div><footer class="am-drawer-foot"><button type="button" class="admin-secondary-button" data-drawer-close>Close</button></footer></div>` : '';
            return `<article class="rep-admin-request-card ${isPending ? 'is-awaiting' : ''}">
                <div class="rep-admin-request-top">
                    <span class="rep-admin-avatar" aria-hidden="true">${escapeHtml(initials(name))}</span>
                    <div class="rep-admin-request-person"><h3>${escapeHtml(name)}</h3><p>@${escapeHtml(request.username)}${request.university_email ? ` · ${escapeHtml(request.university_email)}` : ''}</p></div>
                    <span class="rep-admin-status ${statusClass}">${escapeHtml(statusLabel)}</span>
                </div>
                <div class="rep-admin-request-details">
                    <div><span>${request.assigned_degree_course ? 'Department · degree course' : 'Department'}</span><strong>${escapeHtml(request.assigned_department || 'Not specified')}${request.assigned_degree_course ? ` · ${escapeHtml(request.assigned_degree_course)}` : ''}</strong><small>${escapeHtml(request.assigned_faculty || '')}${request.assigned_faculty && request.assigned_university ? ' · ' : ''}${escapeHtml(request.assigned_university || '')}</small></div>
                    <div><span>${request.assigned_degree_course ? 'Students in degree course' : 'Students in department'}</span><strong>${Number(request.student_count || 0).toLocaleString()}</strong><small>Student accounts in this ${request.assigned_degree_course ? 'degree course' : 'department'}</small></div>
                </div>
                ${isPending ? `<div class="rep-admin-request-actions"><p>Granting access lets this student share lecture videos and message the admin team.</p><div><button class="admin-button rep-admin-grant" type="button" data-request-decision="approve" data-username="${escapeHtml(request.username)}">Grant representative access</button><button class="admin-danger-button" type="button" data-request-decision="reject" data-username="${escapeHtml(request.username)}">Decline request</button></div></div>` : ''}
                ${stateControls}
            </article>`;
        };
        const pendingCards = [], reviewedCards = [];
        requests.forEach((request, index) => (request.status === 'pending' ? pendingCards : reviewedCards).push(renderRequest(request, index)));
        const requestCards = `<section class="rep-admin-group"><h3>Awaiting review (${pendingCards.length})</h3>${pendingCards.join('') || '<p>No pending requests.</p>'}</section><section class="rep-admin-group"><h3>Reviewed representatives (${reviewedCards.length})</h3>${reviewedCards.join('') || '<p>No reviewed requests.</p>'}</section>`;

        const submissionCards = submissions.length ? submissions.map(submission => {
            const id = Number(submission.id);
            const asked = submission.audience_mode === 'public' || (submission.audience_mode === 'courses' && (submission.audience_course_names || []).length);
            const ownScope = submission.degree_course ? `${submission.department} · ${submission.degree_course}` : submission.department;
            return `<article class="rep-admin-video-card">
            <div class="rep-admin-video-main">
                <span class="rep-admin-video-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6 10 6-10 6z"/><rect x="3" y="3" width="18" height="18" rx="5"/></svg></span>
                <div><h3>${escapeHtml(submission.course)}</h3><p>${escapeHtml(categoryName(submission.category))} <span>·</span> ${escapeHtml(periodLabel(submission.semester))} <span>·</span>${submission.batch ? ` ${escapeHtml(batchLabel(submission.batch))} <span>·</span>` : ''} ${escapeHtml(LINK_TYPE_LABELS[submission.link_type || guessLinkType(submission.link_url)])}</p></div>
            </div>
            <div class="rep-admin-video-meta"><span>Submitted by</span><strong>${escapeHtml(submission.representative_name)}</strong><small>${escapeHtml(submission.department)}${submission.degree_course ? ` · ${escapeHtml(submission.degree_course)}` : ''}</small></div>
            <div class="rep-admin-video-meta"><span>Button label</span><strong>${escapeHtml(submission.title)}</strong><small>Who should see it: ${escapeHtml(audienceText(submission))}</small></div>
            <div class="rep-admin-video-link"><a href="${escapeHtml(submission.link_url)}" target="_blank" rel="noopener noreferrer">Open the link <span aria-hidden="true">↗</span></a>${submission.note ? `<p>${escapeHtml(submission.note)}</p>` : ''}</div>
            ${asked ? `<label class="rep-admin-review-note" for="rep-audience-${id}">Publish for <span>Audience</span><select id="rep-audience-${id}" data-review-audience="${id}"><option value="requested">As requested: ${escapeHtml(audienceText(submission))}</option><option value="own">Only ${escapeHtml(ownScope)}</option></select></label>` : ''}
            <label class="rep-admin-review-note" for="rep-note-${id}">Note to representative <span>Optional</span><input id="rep-note-${id}" maxlength="500" data-review-note="${id}" placeholder="Add feedback if changes are needed"></label>
            <div class="rep-admin-video-actions"><button class="admin-button" type="button" data-submission-decision="approve" data-id="${id}">Approve &amp; publish</button><button class="admin-danger-button" type="button" data-submission-decision="reject" data-id="${id}">Request changes</button></div>
        </article>`;
        }).join('') : `<div class="rep-admin-empty"><span aria-hidden="true">✓</span><div><strong>All caught up on links</strong><p>New learning resources will appear here when representatives submit them.</p></div></div>`;

        return res.send(`<!DOCTYPE html><html lang="en"><head>${adminHead('Department representatives')}</head><body>${adminTopbar('representatives')}
            <main id="admin-main" tabindex="-1" class="admin-container admin-representatives-page">
                <header class="rep-admin-hero">
                    <div class="rep-admin-hero-copy"><span class="rep-admin-eyebrow">STUDENT COMMUNITY</span><h1>Department representatives</h1><p>Approve trusted student leads, review lecture videos, and keep in touch with each department.</p></div>
                    <a class="rep-admin-dashboard-link" href="/team/admin/dashboard">Back to dashboard <span aria-hidden="true">→</span></a>
                    <div class="rep-admin-hero-art" aria-hidden="true"><svg viewBox="0 0 160 130"><path d="M37 99c-7-31 6-60 39-66 28-5 50 14 48 43-2 26-21 42-49 42-18 0-33-6-38-19Z"/><path d="M48 91c15-23 32-35 55-43M71 77l-1-18m14 7 15 1m-28 25-16 3"/><circle cx="124" cy="31" r="13"/><path d="M124 23v16m-8-8h16M31 38v14m-7-7h14"/></svg></div>
                </header>
                <div class="rep-admin-metrics" aria-label="Representative management totals">
                    <a href="#representative-requests" class="rep-admin-metric"><span class="rep-admin-metric-icon request" aria-hidden="true">↗</span><span><small>Waiting for approval</small><strong>${pendingRequests.toLocaleString()}</strong></span></a>
                    <a href="#representative-requests" class="rep-admin-metric"><span class="rep-admin-metric-icon approved" aria-hidden="true">✓</span><span><small>Access granted</small><strong>${approvedRequests.toLocaleString()}</strong></span></a>
                    <a href="#representative-submissions" class="rep-admin-metric"><span class="rep-admin-metric-icon videos" aria-hidden="true">▶</span><span><small>Links to review</small><strong>${submissions.length.toLocaleString()}</strong></span></a>
                    <a href="/team/admin/chat" class="rep-admin-metric"><span class="rep-admin-metric-icon messages" aria-hidden="true">✉</span><span><small>Team Chat</small><strong>Open</strong></span></a>
                </div>
                <nav class="rep-admin-section-nav" role="tablist" aria-label="Representative management sections">
                    <a id="rep-tab-requests" role="tab" aria-controls="representative-requests" aria-selected="true" tabindex="0" data-rep-admin-tab href="#representative-requests">Access &amp; permissions <b>${pendingRequests.toLocaleString()}</b></a>
                    <a id="rep-tab-submissions" role="tab" aria-controls="representative-submissions" aria-selected="false" tabindex="-1" data-rep-admin-tab href="#representative-submissions">Lecture videos <b>${submissions.length.toLocaleString()}</b></a>
                </nav>
                <div class="admin-alert rep-admin-notice" data-admin-rep-notice role="status" aria-live="polite" hidden></div>
                ${okMsg ? `<div class="admin-alert success" role="status">${escapeHtml(okMsg)}</div>` : ''}${errMsg ? `<div class="admin-alert error" role="alert">${escapeHtml(errMsg)}</div>` : ''}
                <section class="admin-settings-section rep-admin-section" id="representative-requests" role="tabpanel" aria-labelledby="rep-tab-requests" tabindex="0">
                    <div class="rep-admin-section-heading"><div><span class="rep-admin-eyebrow">REVIEW STUDENT APPLICATIONS</span><h2>Access &amp; permissions</h2><p>Check department details before granting representative access.</p></div><span class="rep-admin-section-count">${pendingRequests} awaiting review</span></div>
                    <details class="admin-fold"><summary>Department coverage · ${coverage.size} departments with active approved representatives</summary><ul class="p3-readable-list">${[...coverage.values()].map(row => `<li>${escapeHtml(row.name)} <strong>${row.count} active</strong></li>`).join('') || '<li>No active appointments.</li>'}</ul><p>Counts include assigned departments only; not a coverage percentage.</p></details>
                    <div class="rep-admin-request-list">${requestCards}</div>
                </section>
                <section class="admin-settings-section rep-admin-section" id="representative-submissions" role="tabpanel" aria-labelledby="rep-tab-submissions" tabindex="0" hidden>
                    <div class="rep-admin-section-heading"><div><span class="rep-admin-eyebrow">PUBLISH DEPARTMENT RESOURCES</span><h2>Lecture videos</h2><p>Approve a link to publish it to the department learning library, or request changes with a note.</p></div><span class="rep-admin-section-count">${submissions.length} to review</span></div>
                    <p class="admin-helper-text">${pendingLinks} pending submissions across representative requests; up to 200 shown in the review queue.</p><details class="admin-fold"><summary>Reviewed submission history · latest 50 by submission date</summary>${historyRows}</details>
                    <div class="rep-admin-video-list">${submissionCards}</div>
                </section>
            </main><script src="/js/representatives-admin.js" defer></script></body></html>`);
    } catch (error) {
        console.error('Admin representative page failed:', error);
        if (!res.headersSent) return res.status(503).send(adminErrorPage({ active: 'representatives', requestId: req.id, message: 'Representative management is temporarily unavailable.' }));
    }
}
