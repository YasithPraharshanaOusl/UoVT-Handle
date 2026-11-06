// /team/support/handoffs — chats that support sent to an admin. Admins answer here, and the answer goes back into the student's chat.
//   POST /handoffs/5/answer   (admins only)
import { Page, Eyebrow, Flash, back, parseRest, e, agoText } from '../../../component/team-ui.js';

export default async function (req, res) {
    const { staff, support } = req.team;
    const { id, words } = parseRest(req.team.rest);

    if (req.method === 'POST' && words[0] === 'answer') {
        if (!req.team.allow(res, ['admin'])) return;
        const resolved = await support.resolveHandoff(id, String(req.body?.resolution ?? '').trim(), staff.name);
        if (!resolved) return back(res, '/team/support/handoffs', 'Already answered or not found.', 'error');
        if (resolved.conversation_id) {
            await support.addMessage(resolved.conversation_id, { senderType: 'staff', senderName: 'Admin', body: String(req.body.resolution).trim() });
            await support.setStatus(resolved.conversation_id, 'open');
        }
        return back(res, '/team/support/handoffs', 'Answer sent.');
    }

    const status = ['open', 'answered', 'all'].includes(req.query.s) ? req.query.s : 'open';
    const rows = await support.listHandoffs(status);
    const answerForm = row => `<form method="POST" action="/team/support/handoffs/${row.id}/answer" class="admin-form"><label>Your answer<textarea name="resolution" rows="3" maxlength="1000" required></textarea></label><button class="admin-button" type="submit">Answer and tell the student</button></form>`;
    const Item = row => `<article class="team-card"><h3>${e(row.title)} <span class="team-chip">${e(row.status)}</span></h3>
            <p><small>From ${e(row.created_by)} · ${agoText(row.created_at)}${row.conversation_id ? ` · <a href="/team/support/c/${row.conversation_id}">open chat</a>` : ''}</small></p>
            <p>${e(row.body)}</p>
            ${row.status === 'answered' ? `<p class="team-answer"><strong>Answer (${e(row.resolved_by || '')}):</strong> ${e(row.resolution || '')}</p>` : staff.role === 'admin' ? answerForm(row) : ''}</article>`;
    const body = `${Eyebrow('Support → Admin')}<h1>${staff.role === 'admin' ? 'Requests from support' : 'Support escalations'}</h1>${Flash(req)}
        <nav class="team-filters">${['open', 'answered', 'all'].map(s => `<a href="/team/support/handoffs?s=${s}"${s === status ? ' class="active"' : ''}>${s}</a>`).join('')}</nav>
        ${rows.length ? rows.map(Item).join('') : '<p class="team-empty">No requests.</p>'}`;
    res.send(Page({ title: 'Escalations', staff, active: 'handoffs', body }));
}
