// /team/support — the inbox: chats that need a person, most urgent first.
// The list refreshes by itself (pages/js/team-inbox.js).
import { inboxEmptyState } from '../../../lib/inbox-empty.js';
import { Page, Eyebrow, Flash, StatusChip, Chip, Time, e, STATUS_LABEL } from '../../../component/team-ui.js';

const FILTERS = [['all', 'Needs attention'], ['mine', 'Mine'], ['unassigned', 'Unassigned'], ['waiting_student', 'Waiting for student'], ['escalated', 'Sent to admin'], ['bot', 'With bot'], ['closed', 'Closed']];

const stars = score => score >= 1 && score <= 5 ? ` <small class="team-rating" title="The student rated the support team ${Number(score)} out of 5">★ ${Number(score)}/5</small>` : '';
const priorityLabel = n => n >= 70 ? '<strong>High</strong>' : n >= 50 ? 'Normal' : 'Low';

const Row = row => `<tr class="${row.status === 'waiting_staff' ? 'is-urgent' : ''}"><td data-label="Who">${row.student_username ? e(row.student_username) : '<span class="team-chip guest">Guest</span> ' + e(row.contact_email || '')}</td>
            <td data-label="Topic"><a href="/team/support/c/${row.id}">${e(row.subject || '(no subject)')}</a><small class="team-preview">${e(row.last_message || '')}</small></td>
            <td data-label="Status"><span class="team-chip s-${row.status}">${STATUS_LABEL[row.status]}</span>${row.status === 'closed' ? stars(row.support_rating) : ''}</td><td data-label="Priority">${priorityLabel(row.priority)}</td>
            <td data-label="Assigned">${e(row.assigned_staff || '—')}</td><td data-label="Waiting">${row.status === 'closed' ? '—' : Time(row.last_message_at)}</td></tr>`;

export default async function (req, res) {
    const { staff, support } = req.team;
    const filter = FILTERS.some(([id]) => id === req.query.f) ? req.query.f : 'all';
    const search = String(req.query.q ?? '').slice(0, 60);
    let rows;
    try {
        rows = await support.listInbox({ filter, staffName: staff.name, search });
    } catch (error) {
        req.app?.locals?.runtimeMonitor?.recordError(error, { path: req.path, kind: 'support-inbox' });
        const body = `${Eyebrow('Support workspace')}<h1>Inbox temporarily unavailable</h1>
            <p class="team-empty" role="alert">The support chat database could not be reached. Check the ${!support.kind || support.kind === 'mongodb' ? 'MongoDB' : 'database'} connection and network access, then try again.</p>
            <p><a class="admin-button" href="/team/support">Retry inbox</a></p>`;
        return res.status(503).send(Page({ title: 'Inbox unavailable', staff, active: 'inbox', body }));
    }
    const body = `${Eyebrow('Support workspace')}<h1>Inbox</h1>${Flash(req)}
        <nav class="team-filters" aria-label="Filter conversations">${FILTERS.map(([id, label]) => `<a href="/team/support?f=${id}${search ? '&q=' + encodeURIComponent(search) : ''}"${id === filter ? ' class="active"' : ''}>${label}</a>`).join('')}</nav>
        <form class="team-search" method="GET" action="/team/support"><input type="hidden" name="f" value="${e(filter)}"><input name="q" value="${e(search)}" placeholder="Search subject or username" maxlength="60"><button class="admin-button" type="submit">Search</button></form>
        <div id="inboxList" data-count="${rows.filter(r => r.status === 'waiting_staff').length}">
        ${rows.length ? `<div class="admin-table-wrap"><table class="admin-table team-inbox-table"><caption class="admin-sr-only">Chats in the inbox</caption><thead><tr><th scope="col">Who</th><th scope="col">Topic</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Assigned</th><th scope="col">Waiting</th></tr></thead><tbody>
        ${rows.map(Row).join('')}</tbody></table></div>`
            : inboxEmptyState({ filter, search })}
        </div>
        <script src="/js/team-inbox.js" defer></script>`;
    res.send(Page({ title: 'Inbox', staff, active: 'inbox', body }));
}
