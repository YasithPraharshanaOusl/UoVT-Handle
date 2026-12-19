// /team/admin/handoffs: CTL-07 — support escalations stay inside the Admin workspace.
// Replies to students are sent only by action=answer; internal notes and close reasons never go to student chat.
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { agoText } from '../../../lib/relative-time.js';
import { pageHeader, flash } from '../../../lib/admin-sections.js';
import { icon } from '../../../lib/admin-ui.js';
import { toCsv } from '../../../api/helpers.js';
import {
    SOURCES, SORTS, LIST_LIMIT, CLOSE_REASONS, CSV_COLUMNS, sourceOf, waiting, durationText, summarize, countLabel, filterRequests,
    sortRequests, defaultSort, categoryOptions, neighbours, csvRows, describeFilters
} from '../../../lib/handoff-view.js';

const HERE = '/team/admin/handoffs';
const MAIN_OPEN = '<main id="admin-main" tabindex="-1" class="admin-container">';
const MAIN_CLOSE = '</main>';
const STATUSES = ['open', 'answered', 'all'];
const STATUS_LABEL = { open: 'Open', answered: 'Answered', all: 'All' };
const validId = raw => (/^\d{1,12}$/.test(String(raw || '')) ? Number(raw) : 0);
const text = (raw, max) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

const DONE = Object.freeze({
    reply: 'Internal message sent to the support team.',
    answer: 'Answer sent to the student and request marked answered.',
    close: 'Request closed. Nothing was sent to the student.',
    reopen: 'Request is open again.'
});
const ERROR = Object.freeze({
    body: 'Write a message of 1 to 1,000 characters.',
    missing: 'That support request is already answered or could not be found.',
    action: 'That action is not known.',
    reason: 'Choose why you are closing this request.',
    reopen: 'That request could not be re-opened. It may already be open, or another request for this chat is open.'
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
                const body = text(req.body?.body, 1000);
                if (!body) return res.redirect(303, `${HERE}?id=${id}&error=body`);
                if (!await support.addHandoffMessage(id, { sender: actor, role: 'admin', body })) {
                    return res.redirect(303, `${HERE}?error=missing`);
                }
                await store.recordSecurityEvent({ eventType: 'admin_handoff_reply', actor, detail: `Admin replied on escalation #${id}.` });
                return res.redirect(303, `${HERE}?id=${id}&done=reply`);
            }

            if (action === 'answer') {
                const resolution = text(req.body?.resolution, 1000);
                if (!resolution) return res.redirect(303, `${HERE}?id=${id}&error=body`);
                const resolved = await support.resolveHandoff(id, resolution, actor);
                if (!resolved) return res.redirect(303, `${HERE}?error=missing`);
                if (resolved.conversation_id) {
                    await support.addMessage(resolved.conversation_id, { senderType: 'staff', senderName: actor, body: resolution });
                    await support.setStatus(resolved.conversation_id, 'waiting_student', { firstResponse: true }); // the student's turn now, like any team reply
                    if (typeof support.resetUnmatched === 'function') await support.resetUnmatched(resolved.conversation_id);
                }
                await store.recordSecurityEvent({ eventType: 'admin_handoff_answered', actor, detail: `Admin answered escalation #${id}.` });
                return res.redirect(303, `${HERE}?done=answer`);
            }

            if (action === 'close') {
                const reason = Object.hasOwn(CLOSE_REASONS, String(req.body?.reason)) ? String(req.body.reason) : '';
                if (!reason) return res.redirect(303, `${HERE}?id=${id}&error=reason`);
                const note = text(req.body?.note, 300);
                const closing = `${CLOSE_REASONS[reason]}${note ? ` ${note}` : ''}`;
                if (!await support.resolveHandoff(id, closing, actor)) return res.redirect(303, `${HERE}?error=missing`);
                await store.recordSecurityEvent({
                    eventType: 'admin_handoff_closed', actor,
                    detail: `Admin closed escalation #${id} without a reply (${reason}).`
                });
                return res.redirect(303, `${HERE}?done=close`);
            }

            if (action === 'reopen') {
                if (!support.reopenHandoff || !await support.reopenHandoff(id)) return res.redirect(303, `${HERE}?error=reopen`);
                await store.recordSecurityEvent({ eventType: 'admin_handoff_reopened', actor, detail: `Admin re-opened escalation #${id}.` });
                return res.redirect(303, `${HERE}?id=${id}&done=reopen`);
            }

            return res.redirect(303, `${HERE}?error=action`);
        }

        const status = STATUSES.includes(String(req.query?.s || '')) ? String(req.query.s) : 'open';
        const source = SOURCES.includes(String(req.query?.source || '')) ? String(req.query.source) : 'all';
        const category = text(req.query?.cat, 40).toLowerCase();
        const q = text(req.query?.q, 100);
        const sort = SORTS.includes(String(req.query?.sort || '')) ? String(req.query.sort) : defaultSort(status);
        const openId = validId(req.query?.id);

        const [openRows, answeredRows] = await Promise.all([
            support.listHandoffs('open'),
            support.listHandoffs('answered')
        ]);
        const stats = summarize(openRows, answeredRows);
        const pool = status === 'open' ? openRows : status === 'answered' ? answeredRows : [...openRows, ...answeredRows];
        const shown = sortRequests(filterRequests(pool, { source, category, q }), sort);
        const filtersOn = source !== 'all' || Boolean(category) || Boolean(q) || sort !== defaultSort(status);

        const href = (extra = {}) => {
            const values = { id: '', s: status, source, cat: category, q, sort, ...extra };
            const params = new URLSearchParams();
            if (values.id) params.set('id', String(values.id));
            if (values.s && values.s !== 'open') params.set('s', values.s);
            if (values.source && values.source !== 'all') params.set('source', values.source);
            if (values.cat) params.set('cat', values.cat);
            if (values.q) params.set('q', values.q);
            if (values.sort && values.sort !== defaultSort(values.s)) params.set('sort', values.sort);
            if (values.export) params.set('export', values.export);
            const query = params.toString();
            return query ? `${HERE}?${query}` : HERE;
        };

        if (req.query?.export === 'csv') {
            await store.recordSecurityEvent({
                eventType: 'admin_handoffs_export', actor,
                detail: `Admin downloaded ${shown.length} support request(s) (${describeFilters({ status, source, category, q })}).`
            });
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="support-requests.csv"');
            res.setHeader('Cache-Control', 'no-store');
            return res.send('\uFEFF' + toCsv([...CSV_COLUMNS], csvRows(shown)));
        }

        const doneMsg = Object.hasOwn(DONE, String(req.query?.done)) ? DONE[req.query.done] : '';
        const errMsg = Object.hasOwn(ERROR, String(req.query?.error)) ? ERROR[req.query.error] : '';
        const statusPill = row => {
            if (row.status !== 'open') return '<span class="am-pill is-ok">Answered / closed</span>';
            const wait = waiting(row.created_at);
            const level = wait.level === 'bad' ? ' is-bad' : wait.level === 'warn' ? ' is-warn' : '';
            return `<span class="am-pill${level}">${e(wait.label || 'Open')}</span>`;
        };
        const sourcePill = row => `<span class="am-pill is-info">${sourceOf(row) === 'student' ? 'Student' : 'Support team'}</span>`;
        const whoText = row => sourceOf(row) === 'student' ? (row.student_username ? `@${row.student_username}` : 'Guest') : `From ${row.created_by || 'support'}`;
        const renderRow = row => `<li class="am-row">
            <div class="am-row-main">
                <p class="am-row-title hnd-row-title"><a href="${e(href({ id: row.id }))}">${e(row.title)}</a></p>
                <p class="am-row-sub">${e(whoText(row))} · ${e(row.category || 'other')} · ${agoText(row.created_at)} · ${(row.messages || []).length} message${(row.messages || []).length === 1 ? '' : 's'}</p>
                <p class="hnd-snippet">${e(row.body)}</p>
            </div>
            <div class="am-row-meta">${sourcePill(row)}${statusPill(row)}</div>
            <div class="am-row-actions"><a class="admin-secondary-button" href="${e(href({ id: row.id }))}">Open</a></div>
        </li>`;

        if (openId) {
            let selected = [...openRows, ...answeredRows].find(row => row.id === openId);
            // The lists stop at 100 newest rows per status, so an older request is read directly by its id.
            if (!selected && typeof support.getHandoff === 'function') {
                const direct = await support.getHandoff(openId);
                if (direct && direct.id === openId) selected = direct;
            }
            if (!selected) return res.redirect(303, `${HERE}?error=missing`);
            const [chatMessages, savedReplies, mayBlock] = await Promise.all([
                selected.conversation_id && support.listMessages ? support.listMessages(selected.conversation_id, { limit: 200, latest: true }) : [],
                selected.status === 'open' && support.listCanned ? support.listCanned() : [],
                selected.student_username ? adminMay(req, store, 'admin.supportchat.control') : false
            ]);
            const { prev, next } = neighbours(shown, openId);
            const isOpen = selected.status === 'open';
            const fromStudent = sourceOf(selected) === 'student';
            const messages = Array.isArray(selected.messages) ? selected.messages : [];

            const bubble = msg => {
                const role = ['student', 'support', 'admin'].includes(msg.role) ? msg.role : 'support';
                return `<div class="hnd-msg is-${role}">
                    <div class="hnd-msg-head"><strong>${e(msg.sender || (role === 'admin' ? 'Admin' : role === 'student' ? 'Student' : 'Support'))}</strong><span class="am-pill">${e(role)}</span><span>${agoText(msg.created_at)}</span></div>
                    <p>${e(msg.body)}</p></div>`;
            };
            const quickReply = id => savedReplies.length
                ? `<div class="hnd-quick" data-quick hidden><label for="${id}-quick">Saved reply</label>
                    <select id="${id}-quick" data-quick-for="${id}"><option value="">Insert a saved reply…</option>${savedReplies.map(reply => `<option value="${e(reply.body)}">${e(reply.title)}</option>`).join('')}</select></div>`
                : '';
            const answerBox = (id, name, label) => `<label for="${id}">${label}</label><textarea id="${id}" name="${name}" rows="4" maxlength="1000" required data-count></textarea>`;
            const replyCard = isOpen ? `<section class="am-card"><div class="am-card-head"><div><h2>${fromStudent ? 'Internal note for the support team' : 'Reply to support'}</h2><p>Only the support team and admins see this. The student does not.</p></div></div>
                <form method="POST" action="${HERE}" class="am-form"><input type="hidden" name="action" value="reply"><input type="hidden" name="id" value="${selected.id}">
                    ${quickReply('reply-text')}${answerBox('reply-text', 'body', 'Message')}
                    <div class="am-form-actions"><button class="admin-secondary-button" type="submit">${fromStudent ? 'Add internal note' : 'Send internal message'}</button></div>
                    <p class="hnd-hint">Tip: Ctrl + Enter sends.</p>
                </form></section>` : '';
            const answerCard = isOpen && selected.conversation_id ? `<section class="am-card"><div class="am-card-head"><div><h2>${fromStudent ? 'Final answer to the student' : 'Final answer and close'}</h2><p>The student sees this in their support chat, and the request is marked answered.</p></div></div>
                <form method="POST" action="${HERE}" class="am-form"><input type="hidden" name="action" value="answer"><input type="hidden" name="id" value="${selected.id}">
                    ${quickReply('answer-text')}${answerBox('answer-text', 'resolution', 'Answer')}
                    <div class="am-form-actions"><button class="admin-button" type="submit">Send final answer and close request</button></div>
                    <p class="hnd-hint">Tip: Ctrl + Enter sends.</p>
                </form></section>` : '';
            const noChatNote = isOpen && !selected.conversation_id
                ? '<div class="admin-alert" role="note">This request has no student chat, so there is nobody to send a final answer to. Add an internal note, then close it when it is done.</div>' : '';
            const closeCard = isOpen ? `<details class="admin-fold"><summary>Close without replying to the student</summary><div class="admin-fold-body">
                <p class="admin-helper-text">Use this for duplicates, spam or requests handled elsewhere. Nothing is sent to the student.</p>
                <form method="POST" action="${HERE}" class="admin-inline-form"><input type="hidden" name="action" value="close"><input type="hidden" name="id" value="${selected.id}">
                    <label>Reason<select name="reason" required><option value="">Choose a reason…</option>${Object.entries(CLOSE_REASONS).map(([key, value]) => `<option value="${key}">${e(value.replace(/^Closed: /, '').replace(/\.$/, ''))}</option>`).join('')}</select></label>
                    <label>Note (optional)<input name="note" maxlength="300" placeholder="Short note for the record"></label>
                    <button class="admin-secondary-button" type="submit">Close request</button>
                </form></div></details>` : '';
            const reopenCard = !isOpen ? `<section class="am-card"><div class="am-card-head"><div><h2>Need to follow up?</h2><p>Re-opening puts the request back in the Open list. What was already sent to the student stays in their chat.</p></div></div>
                <form method="POST" action="${HERE}" class="am-form"><input type="hidden" name="action" value="reopen"><input type="hidden" name="id" value="${selected.id}">
                    <div class="am-form-actions"><button class="admin-secondary-button" type="submit">Re-open this request</button></div></form></section>` : '';
            const answeredBox = !isOpen && selected.resolution
                ? `<div class="admin-alert ${selected.resolution.startsWith('Closed:') ? '' : 'success'}"><strong>${selected.resolution.startsWith('Closed:') ? 'Closed' : 'Answer sent'} (${e(selected.resolved_by || 'admin')}${selected.resolved_at ? `, ${agoText(selected.resolved_at)}` : ''}):</strong> ${e(selected.resolution)}</div>` : '';
            const chatExcerpt = chatMessages.length ? `<details class="admin-fold"><summary>Student chat messages (${chatMessages.length})</summary><div class="admin-fold-body">
                ${chatMessages.slice(-20).map(msg => `<p class="admin-helper-text"><strong>${e(msg.sender_name || msg.sender_type)}:</strong> ${e(msg.body)}</p>`).join('')}
               </div></details>` : '';

            const facts = `<dl class="hnd-facts">
                <div><dt>Status</dt><dd>${statusPill(selected)}</dd></div><div><dt>From</dt><dd>${e(whoText(selected))}${selected.is_guest ? ' (guest)' : ''}</dd></div>
                <div><dt>Category</dt><dd>${e(selected.category || 'other')}</dd></div>
                ${selected.contact_email ? `<div><dt>Contact e-mail</dt><dd>${e(selected.contact_email)}</dd></div>` : ''}
                <div><dt>Opened</dt><dd>${agoText(selected.created_at)}</dd></div><div><dt>Messages</dt><dd>${messages.length}</dd></div><div><dt>Request number</dt><dd>#${selected.id}</dd></div>
            </dl>`;
            const studentSearch = new URLSearchParams({ q: selected.student_username || '' }).toString();
            const studentCard = selected.student_username ? `<section class="am-card"><div class="am-card-head"><div><h2>Student</h2><p>@${e(selected.student_username)}</p></div></div>
                <div class="admin-toolbar-actions"><a class="admin-secondary-button" href="/team/admin/users?${e(studentSearch)}">${icon('users', 16)}<span>Find in Students</span></a></div>
                ${mayBlock ? `<form method="POST" action="/team/admin/chat-control" class="admin-inline-form hnd-block-form">
                    <input type="hidden" name="action" value="block-student"><input type="hidden" name="username" value="${e(selected.student_username)}">
                    <label>Stop this student using the support chat<select name="blockFor"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanently</option></select></label>
                    <button class="admin-danger-button" type="submit">Block chat</button></form>` : ''}
                </section>` : '';

            return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support request')}</head><body>${adminTopbar('support')}
    ${MAIN_OPEN}
    ${pageHeader({ eyebrow: 'Support requests', title: `Request #${selected.id}`, intro: selected.title })}
    ${flash(doneMsg)}${flash(errMsg, 'error')}
    <nav class="hnd-nav" aria-label="Request navigation"><a href="${e(href())}">&larr; Back to ${STATUS_LABEL[status].toLowerCase()} support requests</a><div class="hnd-nav-steps">
        ${prev ? `<a class="admin-secondary-button" href="${e(href({ id: prev }))}" rel="prev">&larr; Previous</a>` : ''}
        ${next ? `<a class="admin-secondary-button" href="${e(href({ id: next }))}" rel="next">Next &rarr;</a>` : ''}
    </div></nav>
    <div class="hnd-detail"><div class="hnd-main">
        <article class="am-card"><div class="am-card-head"><div><h2>${e(selected.title)}</h2><p>${sourcePill(selected)} ${statusPill(selected)}</p></div></div>
            <div class="hnd-thread" aria-label="Escalation messages">${messages.map(bubble).join('')}</div>
        </article>
        ${answeredBox}${noChatNote}${chatExcerpt}${answerCard}${replyCard}${closeCard}${reopenCard}
    </div><aside class="hnd-side" aria-label="Request details"><section class="am-card"><div class="am-card-head"><div><h2>Details</h2></div></div>${facts}</section>${studentCard}</aside></div>
    ${MAIN_CLOSE}<script src="/js/admin-handoffs.js" defer></script></body></html>`);
        }

        const categories = categoryOptions(pool);
        const csvHref = href({ export: 'csv' });
        const chips = `<nav class="am-chips" aria-label="Filter support requests">${STATUSES.map(item => {
            const count = item === 'open' ? stats.open : item === 'answered' ? stats.answered : stats.all;
            const limit = item === 'all' ? LIST_LIMIT * 2 : LIST_LIMIT;
            return `<a class="am-chip-link"${item === status ? ' aria-current="true"' : ''} href="${e(href({ s: item, sort: '' }))}">${STATUS_LABEL[item]} <span class="am-chip-count">${countLabel(count, limit)}</span></a>`;
        }).join('')}</nav>`;
        const toolbar = `<form class="hnd-toolbar" method="GET" action="${HERE}" role="search" data-auto-submit>
            <input type="hidden" name="s" value="${e(status)}">
            <label class="am-field am-search"><span class="admin-sr-only">Search support requests</span>${icon('search', 16)}<input type="search" name="q" value="${e(q)}" maxlength="100" placeholder="Search title, student, e-mail, message…"></label>
            <label class="am-field"><span>From</span><select name="source"><option value="all"${source === 'all' ? ' selected' : ''}>Everyone</option><option value="student"${source === 'student' ? ' selected' : ''}>Students</option><option value="support"${source === 'support' ? ' selected' : ''}>Support team</option></select></label>
            <label class="am-field"><span>Category</span><select name="cat"><option value="">All categories</option>${categories.map(item => `<option value="${e(item)}"${item === category ? ' selected' : ''}>${e(item)}</option>`).join('')}</select></label>
            <label class="am-field"><span>Order</span><select name="sort"><option value="oldest"${sort === 'oldest' ? ' selected' : ''}>Waiting longest first</option><option value="newest"${sort === 'newest' ? ' selected' : ''}>Newest first</option></select></label>
            <button class="admin-button" type="submit">Apply</button>${filtersOn ? `<a class="admin-secondary-button" href="${e(href({ source: 'all', cat: '', q: '', sort: '' }))}">Clear</a>` : ''}
        </form>`;
        const cards = `        <div class="am-grid hnd-stats" role="region" aria-label="Support request summary">
            <div class="am-stat"><strong>${stats.open}</strong><span>Open now</span><small>${stats.openFromStudents} from students · ${stats.openFromSupport} from the support team</small></div>
            <div class="am-stat${stats.overdue ? (stats.oldestOpenHours >= 72 ? ' is-bad' : ' is-warn') : ''}"><strong>${stats.overdue}</strong><span>Waiting over 24 hours</span><small>${stats.overdue ? 'These need an answer first' : 'Nothing is overdue'}</small></div>
            <div class="am-stat"><strong>${stats.open ? e(durationText(stats.oldestOpenHours)) : '—'}</strong><span>Longest wait</span><small>${stats.open ? 'The oldest open request' : 'The open list is empty'}</small></div>
            <div class="am-stat"><strong>${countLabel(stats.answered)}</strong><span>Answered / closed</span><small>${stats.capped ? 'Showing up to 100 newest in each status' : 'Requests already handled'}</small></div>
        </div>`;
        const empty = filtersOn && pool.length
            ? `<p class="am-empty">No support requests match these filters. <a href="${e(href({ source: 'all', cat: '', q: '', sort: '' }))}">Clear the filters</a>.</p>`
            : `<p class="am-empty">${status === 'open' ? 'No open support requests. Nice work.' : status === 'all' ? 'No support requests yet.' : 'No answered support requests yet.'}</p>`;
        const showingLabel = status === 'all' ? 'support requests' : `${status} request${pool.length === 1 ? '' : 's'}`;

        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support requests')}</head><body>${adminTopbar('support')}
    ${MAIN_OPEN}
    ${pageHeader({
        eyebrow: 'Support', title: 'Support requests',
        intro: 'Review escalations from students and the support team and answer directly from the admin panel.',
        actions: `<a class="admin-secondary-button" href="${e(csvHref)}" download>${icon('download', 16)}<span>Download CSV</span></a>`
    })}
    ${flash(doneMsg)}${flash(errMsg, 'error')}${cards}${chips}${toolbar}
    <p class="hnd-showing" role="status">Showing ${shown.length} of ${pool.length} ${showingLabel}.</p>
    ${shown.length ? `<ul class="am-list">${shown.map(renderRow).join('')}</ul>` : empty}
    ${MAIN_CLOSE}<script src="/js/admin-handoffs.js" defer></script></body></html>`);
    } catch (error) {
        console.error('Admin handoffs error:', error);
        return res.status(500).send(adminErrorPage({ active: 'support', requestId: req.id, message: 'Support requests could not be loaded right now.' }));
    }
}
