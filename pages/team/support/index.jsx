// /team/support — paginated conversation inbox with JSON refresh support.
import { inboxEmptyState } from '../../../lib/inbox-empty.js';
import { Page, Eyebrow, Flash, Time, e, STATUS_LABEL } from '../../../component/team-ui.js';

const FILTERS = [['all', 'Needs attention'], ['mine', 'Mine'], ['unassigned', 'Unassigned'], ['waiting_student', 'Waiting for student'], ['escalated', 'Sent to admin'], ['bot', 'With bot'], ['closed', 'Closed']];
const PAGE_SIZE = 25;

const stars = score => score >= 1 && score <= 5 ? ` <small class="team-rating" title="The student rated the support team ${Number(score)} out of 5">★ ${Number(score)}/5</small>` : '';
const priorityLabel = n => {
    const level = n >= 70 ? 'high' : n >= 50 ? 'normal' : 'low';
    const label = level === 'high' ? 'High' : level === 'normal' ? 'Normal' : 'Low';
    return `<span class="team-priority is-${level}"><span aria-hidden="true"></span>${label}</span>`;
};
const person = (name, kind = '') => {
    const value = String(name || '').trim();
    const initial = Array.from(value)[0] || '?';
    return `<span class="team-inbox-person"><span class="team-inbox-avatar ${kind}" aria-hidden="true">${e(initial.toUpperCase())}</span><span class="team-inbox-person-name">${e(value)}</span></span>`;
};
const Row = (row, assignedLabel) => `<tr data-conversation-id="${e(row.id)}" data-last-message-at="${e(row.last_message_at || '')}" data-status="${e(row.status)}" class="${row.status === 'waiting_staff' ? 'is-urgent' : ''}">
    <td data-label="Who">${row.student_username ? person(row.student_username, 'student') : `<span class="team-inbox-person"><span class="team-inbox-avatar guest" aria-hidden="true">G</span><span class="team-inbox-person-name">Guest<small>${e(row.contact_email || 'Visitor')}</small></span></span>`}</td>
    <td data-label="Topic"><a class="team-topic-link" href="/team/support/c/${e(row.id)}">${e(row.subject || '(no subject)')}</a><small class="team-preview">${e(row.last_message || '')}</small></td>
    <td data-label="Status"><span class="team-chip s-${e(row.status)}">${e(STATUS_LABEL[row.status] || row.status)}</span>${row.status === 'closed' ? stars(row.support_rating) : ''}</td>
    <td data-label="Priority">${priorityLabel(row.priority)}</td>
    <td data-label="Assigned">${row.assigned_staff ? person(assignedLabel || row.assigned_staff, String(row.assigned_staff).startsWith('staff:') ? 'staff' : '') : '<span class="team-unassigned">— Unassigned</span>'}</td>
    <td data-label="Waiting">${row.status === 'closed' ? '<span class="team-unassigned">—</span>' : Time(row.last_message_at)}</td>
</tr>`;

function pagination({ page, pageCount, filter, search }) {
    if (pageCount <= 1) return '';
    const link = (target, label, disabled = false, current = false) => {
        if (disabled) return `<span class="team-page-disabled" aria-disabled="true">${label}</span>`;
        const query = new URLSearchParams({ f: filter, page: String(target) });
        if (search) query.set('q', search);
        return `<a href="/team/support?${query.toString()}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
    };
    const pages = new Set([1, pageCount, page - 1, page, page + 1].filter(n => n >= 1 && n <= pageCount));
    let last = 0, numbers = '';
    for (const n of [...pages].sort((a,b) => a-b)) {
        if (last && n > last + 1) numbers += '<span class="team-page-gap" aria-hidden="true">…</span>';
        numbers += link(n, String(n), false, n === page);
        last = n;
    }
    return `<nav class="team-pagination" aria-label="Inbox pages">${link(page - 1, 'Previous', page <= 1)}${numbers}${link(page + 1, 'Next', page >= pageCount)}</nav>`;
}

export default async function (req, res) {
    const { staff, support } = req.team;
    const filter = FILTERS.some(([id]) => id === req.query.f) ? req.query.f : 'all';
    const search = String(req.query.q ?? '').slice(0, 60);
    const requestedPage = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const staffKey = staff.id ? `staff:${staff.id}` : `admin:${staff.username || staff.name}`;
    let result;
    try {
        result = typeof support.listInboxPage === 'function'
            ? await support.listInboxPage({ filter, staffKey, staffName: staff.name, staffUsername: staff.username, search, page: requestedPage, pageSize: PAGE_SIZE })
            : { rows: await support.listInbox({ filter, staffKey, staffName: staff.name, staffUsername: staff.username, search, limit: PAGE_SIZE }), total: 0, page: 1, pageSize: PAGE_SIZE, pageCount: 1 };
    } catch (error) {
        req.app?.locals?.runtimeMonitor?.recordError(error, { path: req.path, kind: 'support-inbox' });
        const body = `${Eyebrow('Support workspace')}<h1>Inbox temporarily unavailable</h1>
            <p class="team-empty" role="alert">The support chat database could not be reached. Check the ${!support.kind || support.kind === 'mongodb' ? 'MongoDB' : 'database'} connection and network access, then try again.</p>
            <p><a class="admin-button" href="/team/support">Retry inbox</a></p>`;
        return res.status(503).send(Page({ title: 'Inbox unavailable', staff, active: 'inbox', body }));
    }

    const staffRows = typeof support.listStaff === 'function' ? await support.listStaff().catch(() => []) : [];
    const staffNames = new Map(staffRows.map(row => [`staff:${row.id}`, row.display_name || row.username]));
    const assignedLabel = value => value?.startsWith('admin:') ? value.slice(6) : (staffNames.get(value) || value || '');
    const rows = result.rows || [];
    const visibleLabel = result.total === 1 ? 'conversation' : 'conversations';
    const rowsHtml = rows.length ? `<div class="admin-table-wrap team-inbox-table-wrap"><table class="admin-table team-inbox-table"><caption class="admin-sr-only">Chats in the inbox</caption>
        <thead><tr><th scope="col">Student</th><th scope="col">Conversation</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Assigned to</th><th scope="col">Waiting</th></tr></thead>
        <tbody>${rows.map(row => Row(row, assignedLabel(row.assigned_staff))).join('')}</tbody>
    </table></div>` : inboxEmptyState({ filter, search });
    const listHtml = `<div class="team-inbox-list-heading">
            <div><h2>Conversations</h2><p>Open a conversation to view the full message history.</p></div>
            <span class="team-inbox-count">${Number(result.total ?? rows.length)} <span>${visibleLabel} found</span></span>
        </div>
        ${rowsHtml}
        ${pagination({ page: result.page, pageCount: result.pageCount, filter, search })}`;
    const waitingCount = typeof support.countInbox === 'function'
        ? await support.countInbox({ filter: 'waiting_staff' }).catch(() => rows.filter(row => row.status === 'waiting_staff').length)
        : rows.filter(row => row.status === 'waiting_staff').length;

    if (req.get?.('accept')?.includes('application/json')) {
        return res.set('Cache-Control', 'no-store').json({
            ok: true, html: listHtml, visibleCount: rows.length, total: Number(result.total ?? rows.length),
            count: waitingCount, page: result.page, pageCount: result.pageCount
        });
    }

    const body = `<section class="team-inbox-workspace" aria-labelledby="teamInboxTitle">
        <header class="team-inbox-heading">
            <div class="team-inbox-heading-copy">
                ${Eyebrow('Support workspace')}
                <h1 id="teamInboxTitle">Inbox</h1>
                <p>Review, organise and respond to student conversations.</p>
            </div>
            <div class="team-inbox-overview" aria-label="${rows.length} conversations shown on this page">
                <span class="team-inbox-overview-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none"><path d="M4 5.75A2.75 2.75 0 0 1 6.75 3h10.5A2.75 2.75 0 0 1 20 5.75v8.5A2.75 2.75 0 0 1 17.25 17H9l-5 4V5.75Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 8h8M8 12h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
                </span>
                <span><strong>${Number(result.total ?? rows.length)}</strong><small>${Number(result.total ?? rows.length)} ${visibleLabel} found</small></span>
            </div>
        </header>
        ${Flash(req)}
        <nav class="team-filters team-inbox-filters" aria-label="Filter conversations">
            ${FILTERS.map(([id, label]) => `<a href="/team/support?f=${id}${search ? '&q=' + encodeURIComponent(search) : ''}"${id === filter ? ' class="active" aria-current="page"' : ''}>${label}</a>`).join('')}
        </nav>
        <form class="team-search team-inbox-search" method="GET" action="/team/support" role="search">
            <input type="hidden" name="f" value="${e(filter)}">
            <label class="team-search-field">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" stroke-width="1.8"/><path d="m15.5 15.5 4.1 4.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
                <input type="search" name="q" value="${e(search)}" placeholder="Search by subject, username or email" maxlength="60" aria-label="Search by subject, username or email">
            </label>
            <button class="admin-button team-search-button" type="submit">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" stroke-width="1.8"/><path d="m15.5 15.5 4.1 4.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
                <span>Search</span>
            </button>
        </form>
        <div id="inboxList" class="team-inbox-results" data-visible-count="${rows.length}" data-total="${Number(result.total ?? rows.length)}" data-count="${waitingCount}">
            ${listHtml}
        </div>
        <p class="team-inbox-footnote"><span aria-hidden="true"></span> Inbox updates automatically while this page is open.</p>
        <button class="team-alert-enable" id="teamAlertEnable" type="button">Enable browser and sound alerts</button>
        <p class="team-alert-status" id="teamAlertStatus" role="status">Alerts are off in this browser.</p>
        <script src="/js/team-inbox.js" defer></script>
    </section>`;
    res.send(Page({ title: 'Inbox', staff, active: 'inbox', body, head: '<link href="/css/support-inbox.css" rel="stylesheet">' }));
}
