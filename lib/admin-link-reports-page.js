import { drawer } from './admin-sections.js';
import { localListControls } from './admin-list-controls.js';
// The Reports tab of Resource links (N-06): the students' "this link does not work" reports, one card per link, with where the link
// is set (so the admin knows which degree / department / faculty / university is affected) and three buttons: Fixed, Reviewing, Ignore.
import { escapeHtml } from './html.js';
import { icon } from './admin-ui.js';
import { periodLabel } from './library-period.js';
import { batchLabel } from './resource-batch.js';
import { DECISIONS, TICKET_TABS, placementsOf, reportersText } from './link-report-rules.js';

const HERE = '/team/admin/link-reports';
const CATEGORY_LABELS = { lectureVideo: 'Lecture videos', pastPaper: 'Past papers', lecturePresenNote: 'Lecture notes', shortNote: 'Short notes', studentHandbook: 'Student handbook', otherDocuments: 'Other documents' };
const day = value => { const time = value ? new Date(value) : null; return time && !Number.isNaN(time.getTime()) ? time.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };

const STATE_PILL = {
    open: ['New', 'is-warn'], reviewing: ['Reviewing', 'is-info'], fixed: ['Fixed', 'is-ok'], ignored: ['Ignored', '']
};

/** What the last automatic check said about the link, in a few words. */
function checkLine(row) {
    if (!row.link_status) return 'Not checked yet';
    const word = { ok: 'Worked', broken: 'Broken', unsure: 'Could not tell' }[row.link_status] || row.link_status;
    const code = row.link_status_code ? ` (${row.link_status_code})` : '';
    return `Last check: ${word}${code}${row.link_checked_at ? ' · ' + day(row.link_checked_at) : ''}`;
}

/** "Where it is set": one chip per place the link is shown (Everyone / University / Faculty / Department / Degree course). */
function whereSet(row) {
    const places = placementsOf(row);
    if (!places.length) return '<p class="am-where"><span class="am-where-label">Set for</span><span class="am-pill is-warn">Nobody can see it yet</span></p>';
    const shown = places.slice(0, 6).map(place => `<span class="am-where-item" title="${escapeHtml(place.text)}"><b>${escapeHtml(place.level)}</b> ${escapeHtml(place.text.split(' → ').pop())}</span>`);
    if (places.length > shown.length) shown.push(`<span class="am-where-item">+${places.length - shown.length} more</span>`);
    return `<p class="am-where"><span class="am-where-label">Set for</span>${shown.join('')}</p>`;
}

function buttons(row) {
    const hidden = `<input type="hidden" name="action" value="decide-link-report"><input type="hidden" name="resourceId" value="${escapeHtml(String(row.resource_id))}">`;
    const button = (decision, cls, extra = '') => `<button class="${cls}" type="submit" name="decision" value="${decision}"${extra}>${DECISIONS[decision].label}</button>`;
    if (row.status === 'open') {
        return `<form class="am-ticket-actions" method="POST" action="${HERE}">${hidden}${button('fixed', 'admin-button')}${button('reviewing', 'admin-secondary-button')}${button('ignored', 'admin-secondary-button', ' data-confirm="Ignore these reports? The students are told the link works."')}</form>`;
    }
    if (row.status === 'reviewing') {
        return `<form class="am-ticket-actions" method="POST" action="${HERE}">${hidden}${button('fixed', 'admin-button')}${button('ignored', 'admin-secondary-button', ' data-confirm="Ignore these reports? The students are told the link works."')}</form>`;
    }
    return '';
}

function ticketRow(row, index) {
    const [stateText, stateKind] = STATE_PILL[row.status] || ['', ''];
    const category = CATEGORY_LABELS[row.category] || row.category;
    const sub = [category, periodLabel(row.semester), row.batch ? batchLabel(row.batch) : '', row.link_label].filter(Boolean).join(' · ');
    const count = Number(row.report_count) || 0;
    const closed = row.status === 'fixed' || row.status === 'ignored';
    const who = reportersText(row.reporters);
    const when = closed
        ? `${stateText} by ${row.decided_by || 'an admin'}${row.decided_at ? ' · ' + day(row.decided_at) : ''}`
        : `First report ${day(row.first_at)}${row.last_at && day(row.last_at) !== day(row.first_at) ? ', latest ' + day(row.last_at) : ''}`;
    const open = row.link_url ? `<a class="admin-secondary-button" href="${escapeHtml(row.link_url)}" target="_blank" rel="noopener noreferrer">${icon('link', 16)}<span>Open link</span></a>` : '';
    const drawerId = "report-" + Number(row.resource_id) + "-" + index;
    return `<li class="am-ticket am-card p2-compact-row" data-p2-filter-row="${escapeHtml(row.category)}" data-ticket="${escapeHtml(String(row.resource_id))}">
        <div class="am-ticket-head">
            <div class="am-row-main">
                <p class="am-row-title">${escapeHtml(row.subject_title)}${row.active ? '' : ' <span class="am-pill">Hidden</span>'}</p>
                <p class="am-row-sub">${escapeHtml(sub)}</p>
            </div>
            <span class="am-pill ${stateKind}">${escapeHtml(stateText)}</span>
        </div>
        <p class="am-row-sub"><strong>${count} ${count === 1 ? 'report' : 'reports'}</strong></p>
        <button type="button" class="admin-secondary-button" data-drawer-open="${drawerId}">Review details</button>
        ${drawer({id:drawerId,title:row.subject_title,subtitle:sub,body:`
        ${whereSet(row)}
        <p class="am-row-sub"><strong>${count} ${count === 1 ? 'report' : 'reports'}</strong>${who ? ' · ' + escapeHtml(who) : ''}</p>
        <p class="am-row-sub">${escapeHtml(when)} · ${escapeHtml(checkLine(row))}</p>
        <div class="am-ticket-foot">
            ${buttons(row)}
            <span class="am-ticket-tools">${open}<a class="admin-secondary-button" href="/team/admin/links?edit=${encodeURIComponent(String(row.resource_id))}">${icon('edit', 16)}<span>Edit link</span></a></span>
        </div>`})}
    </li>`;
}

/** The chips New / Reviewing / Closed (with the number of links in each) and the list of the chosen one. */
export function renderLinkReportTickets({ tab, tickets, counts }) {
    const chips = Object.values(TICKET_TABS).map(item => {
        const total = Number(counts?.[item.id]) || 0;
        return `<a class="am-chip-link" href="${HERE}${item.id === 'new' ? '' : '?tab=' + item.id}"${item.id === tab ? ' aria-current="true"' : ''}>${escapeHtml(item.label)}${total ? ` <b class="am-tab-count">${total > 99 ? '99+' : total}</b>` : ''}</a>`;
    }).join('');
    const list = tickets.length
        ? `<ul class="am-ticket-list">${tickets.map(ticketRow).join('')}</ul>`
        : `<p class="am-empty">${escapeHtml(TICKET_TABS[tab].empty)}</p>`;
    return `<div class="am-chips" role="group" aria-label="Report status">${chips}</div><section data-p2-list>${localListControls({label:"Search loaded reports", options:[...new Set(tickets.map(row=>row.category))].map(value=>[value,CATEGORY_LABELS[value]||value]),count:tickets.length,bounded:true})}${list}${tickets.length ? '<p class="am-empty" data-p2-empty hidden>No matching loaded reports.</p>' : ''}</section>`;
}

export const DONE_MESSAGES = Object.freeze({
    fixed: 'Marked as fixed. The students who reported it were told.',
    reviewing: 'Marked as being reviewed. The students who reported it were told.',
    ignored: 'Ignored. The students who reported it were told it is not a fault.'
});
export const ERROR_MESSAGES = Object.freeze({
    gone: 'Those reports are already decided or no longer exist.',
    bad: 'Choose Fixed, Reviewing or Ignore for a link.'
});
