// /team/support/c/<id>  — one chat.
//   GET  /c/12            the page
//   GET  /c/12/poll       new messages as JSON (used by pages/js/team-chat.js)
//   POST /c/12/reply | assign | close | reopen | escalate
import { Page, Eyebrow, Flash, StatusChip, Bubble, back, parseRest, toInt, e, STATUS_LABEL } from '../../../component/team-ui.js';

export default async function (req, res) {
    const { staff, support, store } = req.team;
    const { id, words } = parseRest(req.team.rest);
    const action = words[0] || '';
    const here = `/team/support/c/${id}`;
    const conversation = id ? await support.getConversation(id) : null;

    if (req.method === 'GET' && action === 'poll') {
        if (!conversation) return res.status(404).json({ error: 'not found' });
        const messages = await support.listMessages(id, { after: toInt(req.query.after) || 0, includeInternal: true });
        return res.json({ html: messages.map(Bubble).join(''), last: messages.length ? Number(messages[messages.length - 1].id) : null, status: conversation.status, label: STATUS_LABEL[conversation.status] });
    }

    if (req.method === 'POST') {
        if (action === 'reply') {
            if (!conversation || conversation.status === 'closed') return back(res, '/team/support', 'That conversation is closed.', 'error');
            const internal = req.body?.internal === '1';
            const message = await support.addMessage(id, { senderType: internal ? 'system' : 'staff', senderName: staff.name, body: req.body?.body, isInternal: internal });
            if (!message) return back(res, here, 'Write a message (max 1,000 characters).', 'error');
            if (!internal) await support.setStatus(id, 'waiting_student', { assignTo: conversation.assigned_staff || staff.name, firstResponse: true });
            else if (!conversation.assigned_staff) await support.assign(id, staff.name);
            if (req.get('x-requested-with') === 'fetch') return res.json({ ok: true });
            return back(res, here, internal ? 'Note saved.' : 'Reply sent.');
        }
        if (action === 'assign') {
            if (!conversation) return back(res, '/team/support', 'Not found.', 'error');
            await support.assign(id, staff.name);
            if (conversation.status === 'waiting_staff') await support.setStatus(id, 'open', { firstResponse: false });
            return back(res, here, 'You took this chat.');
        }
        if (action === 'close') {
            await support.addMessage(id, { senderType: 'system', body: 'This conversation was closed by the support team. You can start a new one any time.' });
            await support.setStatus(id, 'closed');
            return back(res, '/team/support', 'Conversation closed.');
        }
        if (action === 'reopen') {
            await support.setStatus(id, 'open');
            return back(res, here, 'Reopened.');
        }
        if (action === 'escalate') {
            const note = String(req.body?.note ?? '').trim();
            if (!conversation || !note) return back(res, here, 'Write a note for the admin.', 'error');
            await support.createHandoff({ conversationId: id, title: conversation.subject || 'Support escalation', body: note, createdBy: staff.name });
            await support.setStatus(id, 'escalated');
            await support.addMessage(id, { senderType: 'system', body: 'The support team passed your request to an admin. We will reply here as soon as there is an answer.' });
            await store.createNotification({ audience: 'admin', kind: 'support_escalation', severity: 'info', title: 'Support sent you a request', message: `${staff.name}: ${note.slice(0, 160)}`, dedupeKey: `handoff-${id}-${Date.now()}` }).catch(() => {});
            return back(res, '/team/support', 'Sent to the admin.');
        }
        return res.status(404).send('Unknown action.');
    }

    // ----- the page -----
    if (!conversation) {
        return res.status(404).send(Page({ title: 'Not found', staff, body: '<h1>Conversation not found</h1><p>It may have been removed after the retention period.</p>' }));
    }
    const [messages, canned] = await Promise.all([support.listMessages(id, { includeInternal: true, limit: 200 }), support.listCanned()]);
    const mine = conversation.assigned_staff === staff.name;
    const open = conversation.status !== 'closed';
    const body = `<p class="admin-eyebrow"><a href="/team/support">← Inbox</a></p>
        <h1>${e(conversation.subject || 'Conversation')}</h1>${Flash(req)}
        <p class="team-meta">${StatusChip(conversation.status, 'statusChip')}
          ${conversation.student_username ? 'Student <strong>' + e(conversation.student_username) + '</strong>' : 'Guest · ' + e(conversation.contact_email || 'no e-mail')}
          · topic ${e(conversation.category)} · assigned ${e(conversation.assigned_staff || 'nobody')}</p>
        <div class="team-thread" id="thread" data-id="${id}" data-last="${messages.length ? messages[messages.length - 1].id : 0}">${messages.map(Bubble).join('')}</div>
        <p class="team-empty" id="closedNote"${open ? ' hidden' : ''}>This conversation is closed.</p>
        ${open ? `
        <form class="team-reply admin-form" id="replyForm" method="POST" action="${here}/reply">
            ${canned.length ? `<label>Quick reply<select id="cannedPick"><option value="">Choose a saved reply…</option>${canned.map(c => `<option value="${e(c.body)}">${e(c.title)}</option>`).join('')}</select></label>` : ''}
            <label>Message<textarea name="body" id="replyBody" rows="4" maxlength="1000" required></textarea><small class="team-counter" id="replyCount" aria-live="off">0 / 1000 · Ctrl+Enter to send</small></label>
            <div class="team-actions">
                <button class="admin-button" type="submit">Send to student</button>
                <button class="admin-button secondary" type="submit" name="internal" value="1" title="Only staff can see this note">Save internal note</button>
            </div>
            <p class="team-hint">“Send to student” shows the message in the student's chat. “Save internal note” is visible to staff only.</p></form>` : ''}
        <div class="team-actions">
            ${mine ? '' : `<form method="POST" action="${here}/assign"><button class="admin-button secondary" type="submit">Take this chat</button></form>`}
            ${open ? `<form method="POST" action="${here}/close" data-confirm="Close this conversation? The student will see that it was closed."><button class="admin-button secondary" type="submit">Close</button></form>` : `<form method="POST" action="${here}/reopen"><button class="admin-button secondary" type="submit">Reopen</button></form>`}
        </div>
        ${open && staff.role !== 'admin' ? `<details class="team-escalate"><summary>Send to admin</summary><form method="POST" action="${here}/escalate" class="admin-form">
            <label>What does the admin need to do?<textarea name="note" rows="3" maxlength="800" required></textarea></label><button class="admin-button" type="submit">Send to admin</button></form></details>` : ''}
        <script src="/js/team-chat.js" defer></script>`;
    res.send(Page({ title: 'Conversation', staff, active: 'inbox', body }));
}
