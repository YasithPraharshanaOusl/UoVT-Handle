// Student settings page: the three access switches (sign-up, account page, changing the department) and the open requests to change
// a department (N-07 / N-08 / N-09). Markup only; the rules are in lib/access-policy.js.
import { escapeHtml } from './html.js';
import { POLICY_KINDS, MODE_LABELS, policySentence } from './access-policy.js';

const ORDER = ['signup', 'account', 'department'];
const MODE_HELP = {
    signup: { allowed: 'Anyone can create an account.', temporary: 'Open for a time you choose; after that new accounts wait for approval.', approve: 'Each new account waits for an admin to approve it.', block: 'Nobody can create an account.' },
    account: { allowed: 'Students open their account area as usual.', temporary: 'Open for a time you choose; after that the account area closes.', block: 'Students cannot open their account area.' },
    department: { allowed: 'Students change the department themselves.', approve: 'A change waits for an admin to approve it.', block: 'Students cannot change it.' }
};

/** One switch: what is in force now, a mode list, and (for Temporary allowed) how long. */
export function renderPolicyCard(resolved, now = Date.now()) {
    const kind = POLICY_KINDS[resolved.kind];
    const options = kind.modes.map(mode => `<option value="${mode}"${resolved.mode === mode ? ' selected' : ''}>${escapeHtml(MODE_LABELS[mode])}</option>`).join('');
    const help = kind.modes.map(mode => `<li><strong>${escapeHtml(MODE_LABELS[mode])}</strong> — ${escapeHtml(MODE_HELP[kind.key][mode])}</li>`).join('');
    const duration = kind.modes.includes('temporary')
        ? `<div class="am-form-row" data-toggle-when="temporary"${resolved.mode === 'temporary' ? '' : ' hidden'}>
                <label>For how long<input name="amount" type="number" min="1" max="720" step="1" inputmode="numeric" value="${resolved.mode === 'temporary' && resolved.until ? '' : '1'}" placeholder="e.g. 3"></label>
                <label>Unit<select name="unit"><option value="days">days</option><option value="hours">hours</option></select></label>
            </div>`
        : '';
    const state = resolved.effective === 'allowed' ? 'is-ok' : resolved.effective === 'approve' ? 'is-warn' : 'is-danger';
    return `<section class="am-card am-policy" aria-labelledby="policy-${kind.key}">
        <div class="am-card-head"><div><h2 id="policy-${kind.key}">${escapeHtml(kind.title)}</h2><p>${escapeHtml(kind.help)}</p></div><span class="am-pill ${state}">${escapeHtml(resolved.ended ? 'Window ended' : MODE_LABELS[resolved.mode])}</span></div>
        <p class="am-policy-now" role="status">${escapeHtml(policySentence(resolved, now))}</p>
        <form action="/team/admin/student-settings" method="POST" class="am-form">
            <input type="hidden" name="action" value="save-policy"><input type="hidden" name="kind" value="${kind.key}">
            <label>${escapeHtml(kind.title)}<select name="mode" data-toggle-by>${options}</select></label>
            ${duration}
            <ul class="am-hint am-policy-help">${help}</ul>
            <div class="am-form-actions"><button class="admin-button" type="submit">Save</button></div>
        </form>
    </section>`;
}

export function renderPolicyCards(policies, now = Date.now()) {
    return `<div class="am-policy-grid">${ORDER.map(kind => renderPolicyCard(policies[kind], now)).join('')}</div>`;
}

/** The open requests to change a department, each with Approve and Decline. */
export function renderDepartmentRequests(rows, { date = value => new Date(value).toLocaleDateString('en-GB') } = {}) {
    const items = rows.map(row => `<li class="am-row">
            <div class="am-row-main"><p class="am-row-title">${escapeHtml(row.display_name || row.username)} <span class="am-row-sub">(${escapeHtml(row.username)})</span></p>
                <p class="am-row-sub">From ${escapeHtml(row.from_label || 'not set')} to <strong>${escapeHtml(row.to_label)}</strong> · asked ${escapeHtml(date(row.created_at))}</p></div>
            <form class="am-row-meta" action="/team/admin/student-settings" method="POST">
                <input type="hidden" name="action" value="decide-department-change"><input type="hidden" name="id" value="${escapeHtml(String(row.id))}">
                <button class="admin-button" type="submit" name="decision" value="approved">Approve</button>
                <button class="admin-secondary-button" type="submit" name="decision" value="declined" data-confirm="Decline this request? The student keeps the current department.">Decline</button>
            </form>
        </li>`).join('');
    return `<section class="am-card" aria-labelledby="deptRequests">
        <div class="am-card-head"><div><h2 id="deptRequests">Requests to change the department</h2><p>Students ask from Profile &amp; settings while the department switch says Approve required.</p></div><span class="am-pill ${rows.length ? 'is-warn' : ''}">${rows.length}</span></div>
        ${rows.length ? `<ul class="am-list">${items}</ul>` : '<p class="am-hint">No requests are waiting.</p>'}
    </section>`;
}

export const DONE_MESSAGES = Object.freeze({
    'policy-saved': 'The setting is saved. It applies at once.',
    approved: 'The department was changed for the student.',
    declined: 'The request was declined. The student keeps the current department.'
});
export const ERROR_MESSAGES = Object.freeze({
    policy: 'Choose one of the options. For a temporary window enter a whole number of hours or days (at most 30 days).',
    gone: 'That request is no longer open.',
    save: 'The department could not be changed (it may no longer exist). The request stays open.'
});
