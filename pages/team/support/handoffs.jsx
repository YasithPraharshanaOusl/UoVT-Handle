// /team/support/handoffs — internal conversations between support staff and admins.
//   POST /handoffs/5/reply   (support or admin)
//   POST /handoffs/5/answer  (admins only; also sends the final answer to the student)
import { Page, Eyebrow, Flash, back, parseRest, e, agoText } from '../../../component/team-ui.js';
import { can } from '../../../lib/permissions.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    const { id, words } = parseRest(req.team.rest);

    if (req.method === 'POST' && words[0] === 'answer') {
        if (!req.team.allow(res, 'support.handoffs.review')) return;
        const answer = String(req.body?.resolution ?? '').trim();
        if (!answer || answer.length > 1000) return back(res, `/team/support/handoffs/${id}`, 'Write an answer of up to 1,000 characters.', 'error');
        const resolved = await support.resolveHandoff(id, answer, staff.name);
        if (!resolved) return back(res, '/team/support/handoffs', 'Already answered or not found.', 'error');
        if (resolved.conversation_id) {
            const linkedConversation = typeof support.getConversation === 'function'
                ? await support.getConversation(resolved.conversation_id) : null;
            await support.addMessage(resolved.conversation_id, { senderType: 'staff', senderName: staff.name, body: answer });
            // Do not reopen a chat the student or team already closed while the admin was preparing the answer.
            if (linkedConversation?.status !== 'closed') {
                await support.setStatus(resolved.conversation_id, 'waiting_student', { firstResponse: true });
            }
            if (typeof support.answerStudentHandoffForConversation === 'function') {
                await support.answerStudentHandoffForConversation(resolved.conversation_id, answer, staff.name);
            }
            if (typeof support.resetUnmatched === 'function') await support.resetUnmatched(resolved.conversation_id);
        }
        return back(res, '/team/support/handoffs', 'Answer sent.');
    }

    if (req.method === 'POST' && words[0] === 'close') {
        if (!req.team.allow(res, 'support.handoffs.close')) return;
        const row = await support.getHandoff(id);
        if (!row || row.kind !== 'student_to_support' || row.status !== 'open') {
            return back(res, '/team/support/handoffs', 'This student request is already closed or could not be found.', 'error');
        }
        const closed = await support.closeHandoff(id, 'Closed by the support team.', staff.name);
        if (!closed) return back(res, '/team/support/handoffs', 'This request was already closed.', 'error');
        if (row.conversation_id) {
            const conversation = await support.getConversation(row.conversation_id);
            if (conversation && conversation.status !== 'closed') {
                await support.addMessage(row.conversation_id, { senderType: 'system', senderName: staff.name, body: 'The support request was closed by the support team.' });
                await support.setStatus(row.conversation_id, 'closed');
            }
        }
        return back(res, '/team/support/handoffs', 'Student support request closed.');
    }

    if (req.method === 'POST' && words[0] === 'reply') {
        const body = String(req.body?.body ?? '').trim();
        if (!body || body.length > 1000) return back(res, `/team/support/handoffs/${id}`, 'Write a message of up to 1,000 characters.', 'error');
        if (!await support.addHandoffMessage(id, { sender: staff.name, role: staff.role, body })) {
            return back(res, '/team/support/handoffs', 'This request is already answered or could not be found.', 'error');
        }
        return back(res, `/team/support/handoffs/${id}`, 'Message sent.');
    }

    const status = ['open', 'answered', 'all'].includes(req.query.s) ? req.query.s : 'open';
    // One request is read by its number, however old; the list shows the newest 100.
    const rows = id ? [await support.getHandoff(id)].filter(row => row && row.id === id) : await support.listHandoffs(status);
    const isDetail = Boolean(id);
    const replyForm = row => {
        const label = row.kind === 'student_to_support'
            ? `Internal note for ${staff.role === 'admin' ? 'the support team' : 'the administrator'}`
            : `Reply to ${staff.role === 'admin' ? 'support' : 'admin'}`;
        const button = row.kind === 'student_to_support' ? 'Add internal note' : 'Send message';
        return `<form method="POST" action="/team/support/handoffs/${row.id}/reply" class="admin-form">
            <label>${label}<textarea name="body" rows="3" maxlength="1000" required></textarea></label>
            <button class="admin-button" type="submit">${button}</button></form>`;
    };
    const answerForm = row => `<form method="POST" action="/team/support/handoffs/${row.id}/answer" class="admin-form">
        <label>${row.kind === 'student_to_support' ? 'Answer to the student' : 'Final answer to the student'}<textarea name="resolution" rows="3" maxlength="1000" required></textarea></label>
        <button class="admin-button" type="submit">${row.kind === 'student_to_support' ? 'Send answer and mark answered' : 'Send final answer and close request'}</button></form>`;
    const Item = row => `<article class="team-card"><h3>${e(row.title)} <span class="team-chip">${e(row.status)}</span></h3>
            <p><small>${row.kind === 'student_to_support' ? 'Student request' : `From ${e(row.created_by)}`} · <time class="team-local-time" datetime="${e(new Date(row.created_at).toISOString())}" data-at="${e(new Date(row.created_at).toISOString())}" title="Shown in your local timezone">${e(new Date(row.created_at).toISOString())}</time> (${agoText(row.created_at)})${row.conversation_id ? ` · <a href="/team/support/c/${row.conversation_id}">open chat</a>` : ''}</small></p>
            ${row.kind === 'student_to_support' ? `<dl class="team-ticket-details">
                <div><dt>Student</dt><dd>${row.student_username ? e(row.student_username) : 'Guest'}</dd></div>
                <div><dt>Contact e-mail</dt><dd>${e(row.contact_email || 'Not provided')}</dd></div>
                <div><dt>Category</dt><dd>${e(row.category || 'other')}</dd></div>
                <div><dt>Escalation reason</dt><dd>${e(row.escalation_reason || row.body)}</dd></div>
            </dl>` : ''}
            ${isDetail ? `<div class="team-handoff-thread" aria-label="Conversation between support and admin">
                ${(row.messages || [{ sender: row.created_by, role: 'support', body: row.body, created_at: row.created_at }]).map(message =>
                    `<div class="team-handoff-message is-${message.role === 'admin' ? 'admin' : message.role === 'student' ? 'student' : 'support'}">
                        <p><strong>${e(message.sender || (message.role === 'admin' ? 'Admin' : message.role === 'student' ? 'Student' : 'Support'))}</strong>
                            <span class="team-chip">${message.role === 'admin' ? 'Admin' : message.role === 'student' ? 'Student' : 'Support'}</span>
                            <small>${agoText(message.created_at)}</small></p>
                        <p>${e(message.body)}</p>
                    </div>`).join('')}
            </div>` : `<p>${e(row.body)}</p><p><a class="admin-button secondary" href="/team/support/handoffs/${row.id}">Open conversation</a></p>`}
            ${row.status === 'open' ? replyForm(row) : ''}
            ${row.status === 'open' && row.kind === 'student_to_support' && can(staff.role, 'support.handoffs.close') ? `<form method="POST" action="/team/support/handoffs/${row.id}/close" data-confirm="Close this student request? The linked chat will also be closed."><button class="admin-button secondary" type="submit">Close student request</button></form>` : ''}
            ${row.status === 'open' && can(staff.role, 'support.handoffs.review') && row.conversation_id ? answerForm(row) : ''}
            ${row.status === 'answered' && row.resolution ? `<p class="team-answer"><strong>Student answer sent (${e(row.resolved_by || '')}):</strong> ${e(row.resolution)}</p>` : ''}
        </article>`;
    const body = `${Eyebrow('Support ↔ Admin')}<h1>${isDetail ? 'Support and admin conversation' : staff.role === 'admin' ? 'Student and support escalations' : 'Support escalations'}</h1>${Flash(req)}
        ${isDetail ? '<p><a href="/team/support/handoffs">← Back to conversations</a></p>' : `<nav class="team-filters">${['open', 'answered', 'all'].map(s => `<a href="/team/support/handoffs?s=${s}"${s === status ? ' class="active"' : ''}>${s}</a>`).join('')}</nav>`}
        ${rows.length ? rows.map(Item).join('') : '<p class="team-empty">No conversation found.</p>'}`;
    res.send(Page({ title: 'Escalations', staff, active: 'handoffs', body }));
}
