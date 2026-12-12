// /team/admin/handoffs: CTL-07 — Student and support escalations answered inside the admin panel.
// The admin never leaves the admin panel or opens the support workspace UI.
//   POST action=reply  (id, body)       -> internal note between admin and support
//   POST action=answer (id, resolution) -> final answer to the student + marks request answered
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { agoText } from '../../../lib/relative-time.js';

const HERE = '/team/admin/handoffs';
const STATUSES = ['open', 'answered', 'all'];
const validId = raw => (/^\d{1,12}$/.test(String(raw || '')) ? Number(raw) : 0);

const DONE = Object.freeze({
    reply: 'Internal message sent to the support team.',
    answer: 'Answer sent to the student and request marked answered.'
});
const ERROR = Object.freeze({
    body: 'Write a message of 1 to 1,000 characters.',
    missing: 'That support request is already answered or could not be found.',
    action: 'That action is not known.'
});

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'support.handoffs.review')) return res.redirect(302, '/team/admin/login');
    const support = req.app.locals.supportStore;
    if (!support) {
        return res.status(503).send(adminErrorPage({
            active: 'support',
            requestId: req.id,
            message: 'Support requests are not connected on this site.'
        }));
    }
    try {
        await store.initialize();
        const actor = (await adminUsername(store)) || 'admin';
        if (req.method === 'POST') {
            const action = typeof req.body?.action === 'string' ? req.body.action : '';
            const id = validId(req.body?.id);
            if (!id) return res.redirect(303, `${HERE}?error=missing`);
            if (action === 'reply') {
                const body = String(req.body?.body ?? '').trim();
                if (!body || body.length > 1000) return res.redirect(303, `${HERE}?id=${id}&error=body`);
                if (!await support.addHandoffMessage(id, { sender: actor, role: 'admin', body })) {
                    return res.redirect(303, `${HERE}?error=missing`);
                }
                await store.recordSecurityEvent({ eventType: 'admin_handoff_reply', actor, detail: `Admin replied on escalation #${id}.` });
                return res.redirect(303, `${HERE}?id=${id}&done=reply`);
            }
            if (action === 'answer') {
                const resolution = String(req.body?.resolution ?? '').trim();
                if (!resolution || resolution.length > 1000) return res.redirect(303, `${HERE}?id=${id}&error=body`);
                const resolved = await support.resolveHandoff(id, resolution, actor);
                if (!resolved) return res.redirect(303, `${HERE}?error=missing`);
                if (resolved.conversation_id) {
                    await support.addMessage(resolved.conversation_id, { senderType: 'staff', senderName: actor, body: resolution });
                    await support.setStatus(resolved.conversation_id, 'open');
                }
                await store.recordSecurityEvent({ eventType: 'admin_handoff_answered', actor, detail: `Admin answered escalation #${id}.` });
                return res.redirect(303, `${HERE}?done=answer`);
            }
            return res.redirect(303, `${HERE}?error=action`);
        }

        const status = STATUSES.includes(String(req.query?.s || '')) ? String(req.query.s) : 'open';
        const openId = validId(req.query?.id);
        const listed = await support.listHandoffs(openId ? 'all' : status);
        const rows = openId ? listed.filter(row => row.id === openId) : listed;
        const selected = openId ? rows[0] || null : null;
        const chatMessages = selected?.conversation_id && support.listMessages
            ? await support.listMessages(selected.conversation_id).catch(() => [])
            : [];

        const doneMsg = Object.hasOwn(DONE, String(req.query?.done)) ? DONE[req.query.done] : '';
        const errMsg = Object.hasOwn(ERROR, String(req.query?.error)) ? ERROR[req.query.error] : '';

        const filters = `<nav class="admin-filter-pills" aria-label="Filter support requests">${STATUSES.map(item =>
            `<a class="admin-filter-pill${item === status ? ' is-active' : ''}" href="${HERE}?s=${item}">${item === 'open' ? 'Open' : item === 'answered' ? 'Answered' : 'All'}</a>`
        ).join('')}</nav>`;

        const renderRow = row => {
            const isDetail = Boolean(openId);
            const meta = row.kind === 'student_to_support'
                ? 'Student escalation'
                : `From ${e(row.created_by || 'support')}`;
            const studentDetails = row.kind === 'student_to_support'
                ? `<p class="admin-helper-text">Student: <strong>${e(row.student_username || 'Guest')}</strong> · Category: ${e(row.category || 'other')}${row.contact_email ? ` · Contact: ${e(row.contact_email)}` : ''}</p>`
                : '';
            const thread = isDetail
                ? `<div class="admin-handoff-thread" aria-label="Escalation messages">${(row.messages || [{ sender: row.created_by, role: 'support', body: row.body, created_at: row.created_at }]).map(msg =>
                    `<div class="admin-management-card">
                        <p><strong>${e(msg.sender || (msg.role === 'admin' ? 'Admin' : msg.role === 'student' ? 'Student' : 'Support'))}</strong> <span class="admin-status is-neutral">${e(msg.role || 'support')}</span> <small>${agoText(msg.created_at)}</small></p>
                        <p>${e(msg.body)}</p>
                    </div>`).join('')}</div>`
                : `<p>${e(row.body)}</p><p><a class="admin-secondary-button" href="${HERE}?id=${row.id}">Open conversation</a></p>`;

            const chatExcerpt = isDetail && chatMessages.length
                ? `<details class="admin-fold"><summary>Student chat messages (${chatMessages.length})</summary><div class="admin-fold-body">
                    ${chatMessages.slice(-20).map(msg => `<p><strong>${e(msg.sender_name || msg.sender_type)}:</strong> ${e(msg.body)}</p>`).join('')}
                   </div></details>`
                : '';

            const replyForm = row.status === 'open'
                ? `<form method="POST" action="${HERE}" class="admin-form">
                    <input type="hidden" name="action" value="reply"><input type="hidden" name="id" value="${row.id}">
                    <label>${row.kind === 'student_to_support' ? 'Internal note for the support team' : 'Reply to support'}
                        <textarea name="body" rows="3" maxlength="1000" required></textarea>
                    </label>
                    <button class="admin-secondary-button" type="submit">${row.kind === 'student_to_support' ? 'Add internal note' : 'Send internal message'}</button>
                   </form>`
                : '';

            const answerForm = row.status === 'open' && row.conversation_id
                ? `<form method="POST" action="${HERE}" class="admin-form">
                    <input type="hidden" name="action" value="answer"><input type="hidden" name="id" value="${row.id}">
                    <label>${row.kind === 'student_to_support' ? 'Final answer to the student' : 'Send final answer to the student and close'}
                        <textarea name="resolution" rows="3" maxlength="1000" required></textarea>
                    </label>
                    <button class="admin-button" type="submit">Send final answer and close request</button>
                   </form>`
                : '';

            return `<article class="admin-management-card">
                <div class="admin-section-heading">
                    <h2>${e(row.title)}</h2>
                    <span class="admin-status ${row.status === 'open' ? 'is-warning' : 'is-active'}">${e(row.status)}</span>
                </div>
                <p class="admin-helper-text">${meta} · ${agoText(row.created_at)}</p>
                ${studentDetails}
                ${thread}
                ${chatExcerpt}
                ${replyForm}
                ${answerForm}
                ${row.status === 'answered' && row.resolution ? `<div class="admin-alert success"><strong>Answer sent (${e(row.resolved_by || 'admin')}):</strong> ${e(row.resolution)}</div>` : ''}
            </article>`;
        };

        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support requests')}</head><body>${adminTopbar('support')}
    <main id="admin-main" tabindex="-1" class="admin-container"><h1>Support requests</h1>
    <p class="admin-page-intro">Review escalations from students and the support team and answer directly from the admin panel.</p>
    ${doneMsg ? `<div class="admin-alert success" role="status">${e(doneMsg)}</div>` : ''}${errMsg ? `<div class="admin-alert error" role="alert">${e(errMsg)}</div>` : ''}
    ${openId ? `<p><a href="${HERE}">&larr; Back to all support requests</a></p>` : filters}
    ${rows.length ? rows.map(renderRow).join('') : '<section class="admin-management-card"><p class="admin-helper-text">No support requests match this filter.</p></section>'}
    </main></body></html>`);
    } catch (error) {
        console.error('Admin handoffs error:', error);
        return res.status(500).send(adminErrorPage({ active: 'support', requestId: req.id, message: 'Support requests could not be loaded right now.' }));
    }
}
