// /team/support/c/<id>  — one chat.
//   GET  /c/12            the page
//   GET  /c/12/poll       new messages as JSON (used by pages/js/team-chat.js)
//   POST /c/12/reply | assign | close | reopen | escalate
import { Page, Eyebrow, Flash, StatusChip, Bubble, back, parseRest, toInt, e, STATUS_LABEL } from '../../../component/team-ui.js';
import { can } from '../../../lib/permissions.js';

// "Is replying" soft lock: a colleague's public reply in the last 30 seconds. Uses the message time already stored (no database change).
const REPLY_LOCK_MS = 30 * 1000;
export function recentColleagueReply(messages, staffName, now = Date.now()) {
    for (let i = (messages || []).length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.sender_type !== 'staff' || m.is_internal) continue;
        const age = now - new Date(m.created_at).getTime();
        if (m.sender_name && m.sender_name !== staffName && age >= 0 && age < REPLY_LOCK_MS) return { name: m.sender_name, seconds: Math.max(1, Math.round(age / 1000)) };
        return null; // the newest public staff reply is the one that counts
    }
    return null;
}

export default async function (req, res) {
    const { staff, support, store } = req.team;
    const { id, words } = parseRest(req.team.rest);
    const action = words[0] || '';
    const here = `/team/support/c/${id}`;
    const assignmentKey = staff.id ? 'staff:' + staff.id : (can(staff.role, 'admin.dashboard.use') ? 'admin:' + (staff.username || staff.name) : staff.name);
    const staffRows = typeof support.listStaff === 'function' ? await support.listStaff().catch(() => []) : [];
    const assignmentName = owner => {
        if (!owner) return 'nobody';
        if (String(owner).startsWith('staff:')) {
            const member = staffRows.find(row => String(row.id) === String(owner).slice(6));
            return member?.display_name || member?.username || ('Staff #' + String(owner).slice(6));
        }
        if (String(owner).startsWith('admin:')) return 'Admin (' + String(owner).slice(6) + ')';
        const legacyMember = staffRows.find(row => row.username === owner);
        return legacyMember?.display_name || String(owner); // legacy display-name and username assignments remain readable
    };
    // The queries a page view needs do not depend on each other, so they run together (the page waits for the slowest one, not the sum).
    // A conversation that does not exist gets an empty message list, and the 404 below is the same as before.
    const isPage = req.method === 'GET' && action === '';
    const isPoll = req.method === 'GET' && action === 'poll';
    const [conversation, early] = await Promise.all([
        id ? support.getConversation(id) : null,
        !id ? null
            : isPage ? Promise.all([support.listMessages(id, { includeInternal: true, limit: 500, latest: true }), support.listCanned()])
            : isPoll ? support.listMessages(id, { after: toInt(req.query.after) || 0, includeInternal: true })
            : null
    ]);

    if (isPoll) {
        if (!conversation) return res.status(404).json({ error: 'not found' });
        const messages = early;
        return res.json({ html: messages.map(Bubble).join(''), last: messages.length ? Number(messages[messages.length - 1].id) : null, status: conversation.status, label: STATUS_LABEL[conversation.status] });
    }

    if (req.method === 'POST') {
        // A reply sent by the page script (X-Requested-With: fetch) gets the problem back as JSON. A redirect would be followed by the browser as
        // "200 OK", the script would clear the box and the message would be lost without a word.
        const viaScript = req.get?.('x-requested-with') === 'fetch';
        const refuse = (message, code = 400) => (viaScript ? res.status(code).json({ error: message }) : back(res, here, message, 'error'));
        if (action === 'reply') {
            if (!conversation || conversation.status === 'closed') return viaScript ? refuse('This conversation is closed. Your message was not sent. Reopen it to reply.', 410) : back(res, '/team/support', 'That conversation was closed.', 'error');
            const internal = req.body?.internal === '1';
            if (!internal && req.body?.force !== '1' && typeof support.listMessages === 'function') {
                const lock = recentColleagueReply(await support.listMessages(id, { includeInternal: false, limit: 200, latest: true }), staff.name);
                if (lock) {
                    const text = `${lock.name} replied ${lock.seconds} s ago. Read their message first, then tick “Send anyway” and send again.`;
                    if (viaScript) return res.status(409).json({ error: text, locked: true });
                    return back(res, here, text, 'error');
                }
            }
            const message = await support.addMessage(id, { senderType: internal ? 'system' : 'staff', senderName: staff.name, body: req.body?.body, isInternal: internal });
            if (!message) return refuse('Write a message (max 1,000 characters).');
            if (!internal) await support.setStatus(id, 'waiting_student', { assignTo: !conversation.assigned_staff || conversation.assigned_staff === staff.name || conversation.assigned_staff === staff.username ? assignmentKey : conversation.assigned_staff, firstResponse: true });
            if (!internal && typeof support.answerStudentHandoffForConversation === 'function') {
                await support.answerStudentHandoffForConversation(id, String(message.body ?? req.body?.body ?? '').trim().slice(0, 1000), staff.name);
            }
            if (!internal && !conversation.student_username && conversation.contact_email) {
                const mail = req.app?.locals?.mailService;
                if (typeof mail?.sendSupportReply === 'function') {
                    await mail.sendSupportReply(conversation.contact_email, conversation.subject || 'Your support request', message.body).catch(error => {
                        req.app?.locals?.runtimeMonitor?.recordError(error, { path: req.path, kind: 'guest-support-reply-email' });
                    });
                }
            }
            // Internal notes are private staff annotations; they must not claim an unassigned chat.
            if (viaScript) return res.json({ ok: true });
            return back(res, here, internal ? 'Note saved.' : 'Reply sent.');
        }
        if (action === 'unassign') {
            if (!conversation || conversation.status === 'closed') return back(res, here, 'This conversation cannot be unassigned.', 'error');
            const owner = conversation.assigned_staff;
            const ownedByMe = owner === assignmentKey || owner === staff.name || owner === staff.username;
            if (!ownedByMe) return back(res, here, 'You can only release a conversation assigned to your account.', 'error');
            const released = await support.assign(id, null);
            if (!released) return back(res, here, 'The conversation could not be released. Refresh and try again.', 'error');
            await support.addMessage(id, {
                senderType: 'system', senderName: staff.name,
                body: `${staff.name} released this conversation back to the unassigned queue.`,
                isInternal: true
            });
            return back(res, here, 'Conversation released to the unassigned queue.');
        }
        if (action === 'assign') {
            if (!conversation) return back(res, '/team/support', 'Not found.', 'error');
            if (conversation.status === 'closed') return back(res, here, 'This conversation is closed. Reopen it first.', 'error');
            const owner = conversation.assigned_staff;
            const takeover = Boolean(owner) && owner !== assignmentKey && owner !== staff.name && owner !== staff.username;
            // A chat that belongs to a colleague is only taken after an explicit confirmation, and the colleague can see who took it.
            if (takeover && req.body?.confirm !== '1') return back(res, here, `This chat belongs to ${assignmentName(owner)}. Use “Take over from ${assignmentName(owner)}” to confirm.`, 'error');
            const note = String(req.body?.note ?? '').trim().slice(0, 300);
            if (takeover && !note) return back(res, here, `Write a short note for ${owner} (why you are taking this chat).`, 'error');
            await support.assign(id, assignmentKey);
            if (takeover) await support.addMessage(id, { senderType: 'system', senderName: staff.name, body: `${staff.name} took over this chat from ${assignmentName(owner)}. Note: ${note}`, isInternal: true });
            if (conversation.status === 'waiting_staff') await support.setStatus(id, 'open', { firstResponse: false });
            return back(res, here, takeover ? `You took over this chat from ${assignmentName(owner)}.` : 'You took this chat.');
        }
        if (action === 'close') {
            if (!conversation) return back(res, '/team/support', 'Not found.', 'error');
            if (conversation.status !== 'closed') {
                await support.addMessage(id, { senderType: 'system', body: 'This conversation was closed by the support team. You can start a new one any time.' });
                await support.setStatus(id, 'closed');
            }
            if (typeof support.closeStudentHandoffForConversation === 'function') {
                await support.closeStudentHandoffForConversation(id, 'Closed with the conversation.', staff.name);
            }
            return back(res, '/team/support', conversation.status === 'closed' ? 'The conversation and any open student request are already closed.' : 'Conversation and linked student request closed.');
        }
        if (action === 'reopen') {
            if (!conversation) return back(res, '/team/support', 'Not found.', 'error');
            if (conversation.status !== 'closed') return back(res, here, 'That conversation is already open.');
            await support.setStatus(id, 'open');
            return back(res, here, 'Reopened.');
        }
        if (action === 'escalate') {
            const note = String(req.body?.note ?? '').trim();
            if (!conversation || !note) return back(res, here, 'Write a note for the admin.', 'error');
            if (conversation.status === 'closed') return back(res, here, 'This conversation is closed. Reopen it first.', 'error');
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
    const [messages, canned] = early || await Promise.all([support.listMessages(id, { includeInternal: true, limit: 500, latest: true }), support.listCanned()]);
    const studentProfile = conversation.student_username && typeof store.getStudentProfile === 'function'
        ? await store.getStudentProfile(conversation.student_username).catch(() => null) : null;
    const profileCard = studentProfile ? `<details class="team-student-context">
        <summary>Student profile and study context</summary>
        <dl class="team-ticket-details">
            <div><dt>Student name</dt><dd>${e(studentProfile.display_name || studentProfile.username || conversation.student_username)}</dd></div>
            <div><dt>Index number</dt><dd>${e(studentProfile.university_index_no || 'Not provided')}</dd></div>
            <div><dt>University / campus</dt><dd>${e(studentProfile.university || studentProfile.university_name || 'Not provided')}</dd></div>
            <div><dt>Faculty</dt><dd>${e(studentProfile.faculty || 'Not provided')}</dd></div>
            <div><dt>Department</dt><dd>${e(studentProfile.department || 'Not provided')}</dd></div>
            <div><dt>Degree</dt><dd>${e(studentProfile.degree_course || studentProfile.degree_custom?.field || 'Not provided')}</dd></div>
            <div><dt>Current semester</dt><dd>${e(studentProfile.current_semester || 'Not provided')}</dd></div>
            <div><dt>University e-mail</dt><dd>${e(studentProfile.university_email || 'Not provided')}</dd></div>
            <div><dt>Telephone</dt><dd>${e(studentProfile.telephone || 'Not provided')}</dd></div>
        </dl></details>` : '';
    const lock = recentColleagueReply(messages, staff.name);
    const mine = conversation.assigned_staff === assignmentKey || conversation.assigned_staff === staff.name || conversation.assigned_staff === staff.username;
    const open = conversation.status !== 'closed';
    const canEscalate = open && conversation.status !== 'escalated' && can(staff.role, 'support.chat.escalate');
    const body = `<p class="admin-eyebrow"><a href="/team/support">← Inbox</a></p>
        <h1>${e(conversation.subject || 'Conversation')}</h1>${Flash(req)}
        <p class="team-meta">${StatusChip(conversation.status, 'statusChip')}
          ${conversation.student_username ? 'Student <strong>' + e(conversation.student_username) + '</strong>' : 'Guest · ' + e(conversation.contact_email || 'no e-mail')}
          · topic ${e(conversation.category)} · assigned ${e(assignmentName(conversation.assigned_staff))}
          ${conversation.support_rating?.score ? `· student rating <strong>${'★'.repeat(Number(conversation.support_rating.score))}${'☆'.repeat(5 - Number(conversation.support_rating.score))}</strong> (${Number(conversation.support_rating.score)} / 5)` : ''}</p>
        ${profileCard}\n        <div class="team-thread" id="thread" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversation messages" data-id="${id}" data-last="${messages.length ? messages[messages.length - 1].id : 0}">${messages.map(Bubble).join('')}</div>
        <p class="team-empty" id="closedNote"${open ? ' hidden' : ''}>This conversation is closed.</p>
        ${open ? `
        <form class="team-reply admin-form" id="replyForm" method="POST" action="${here}/reply">
            ${canned.length ? `<label>Quick reply<select id="cannedPick"><option value="">Choose a saved reply…</option>${canned.map(c => `<option value="${e(c.body)}">${e(c.title)}</option>`).join('')}</select></label>` : ''}
            <p class="admin-alert error" id="replyError" role="alert" hidden></p>
            ${lock ? `<p class="team-hint" id="replyLock" role="status">${e(lock.name)} replied ${lock.seconds} s ago. Read their message before you answer.</p>` : '<p class="team-hint" id="replyLock" role="status" hidden></p>'}
            <label>Message<textarea name="body" id="replyBody" rows="4" maxlength="1000" required></textarea><small class="team-counter" id="replyCount" aria-live="off">0 / 1000 · Ctrl+Enter to send</small></label>
            <div class="team-actions">
                <button class="admin-button" type="submit">Send to student</button>
                <button class="admin-button secondary" type="submit" name="internal" value="1" title="Only staff can see this note">Save internal note</button>
            </div>
            <label class="team-hint" id="forceBox"${lock ? '' : ' hidden'}><input type="checkbox" name="force" value="1"> Send anyway</label>
            <p class="team-hint">“Send to student” shows the message in the student's chat. “Save internal note” is visible to staff only.</p></form>` : ''}
        <div class="team-actions">
            ${mine || !open ? '' : (conversation.assigned_staff
                ? `<form method="POST" action="${here}/assign" data-confirm="${e(`This chat belongs to ${assignmentName(conversation.assigned_staff)}. Take it over?`)}"><input type="hidden" name="confirm" value="1"><label>Note for ${e(assignmentName(conversation.assigned_staff))}<input name="note" maxlength="300" required placeholder="Why are you taking this chat?"></label><button class="admin-button secondary" type="submit">Take over from ${e(assignmentName(conversation.assigned_staff))}</button></form>`
                : `<form method="POST" action="${here}/assign"><button class="admin-button secondary" type="submit">Take this chat</button></form>`)}
            ${open && mine && conversation.assigned_staff ? `<form method="POST" action="${here}/unassign" data-confirm="Release this conversation back to the team queue?"><button class="admin-button secondary" type="submit">Unassign</button></form>` : ''}
            ${open ? `<form method="POST" action="${here}/close" data-confirm="Close this conversation? The student will see that it was closed."><button class="admin-button secondary" type="submit">Close</button></form>` : `<form method="POST" action="${here}/reopen"><button class="admin-button secondary" type="submit">Reopen</button></form>`}
        </div>
        ${conversation.status === 'escalated' ? '<p class="team-hint" role="status">This conversation has already been sent to an admin. Continue replying to the student here while the admin reviews it.</p>' : ''}
        ${canEscalate ? `<details class="team-escalate"><summary>Send to admin</summary><form method="POST" action="${here}/escalate" class="admin-form">
            <label>What does the admin need to do?<textarea name="note" rows="3" maxlength="800" required></textarea></label><button class="admin-button" type="submit">Send to admin</button></form></details>` : ''}
        <script src="/js/team-chat.js" defer></script>`;
    res.send(Page({ title: 'Conversation', staff, active: 'inbox', body }));
}
