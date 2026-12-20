// /team/support/staff — admins manage support accounts (admins only).
//   POST /staff                  create an account directly        POST /staff/limit      change the account limit
//   POST /staff/<id>/approve | reject     requests from /team/support/signup
//   POST /staff/<id>/disable | enable | block | unblock | remove | restore | password | erase
import { adminUsername } from '../../../lib/admin-auth.js';
import { Page, Flash, Time, ActionForm, back, parseRest, e, agoText, EMAIL_PATTERN } from '../../../component/team-ui.js';

const HERE = '/team/support/staff';

export default async function (req, res) {
    if (!req.team.allow(res, 'support.staff.manage')) return;
    const { staff, support, store } = req.team;
    const { id, words } = parseRest(req.team.rest);
    const action = words[0] || '';

    // How many support accounts are used / waiting / free.
    const slotInfo = async () => {
        const [settings, counts] = await Promise.all([support.getSettings(), support.countStaff()]);
        return { limit: settings.staffLimit, used: counts.active, pending: counts.pending, free: settings.staffLimit - counts.active };
    };

    if (req.method === 'POST') {
        const b = req.body || {};
        if (action === 'bulk') {
            const requested = Array.isArray(b.ids) ? b.ids : (b.ids == null ? [] : [b.ids]);
            const ids = [...new Set(requested.map(Number).filter(value => Number.isSafeInteger(value) && value > 0))].slice(0, 100);
            const bulkAction = String(b.bulkAction || '');
            if (!ids.length) return back(res, HERE + '?view=staffManage', 'Select at least one staff member.', 'error');
            if (!['disable', 'block', 'remove'].includes(bulkAction)) return back(res, HERE + '?view=staffManage', 'Choose a valid bulk action.', 'error');
            const pageContext = typeof support.listStaffPage === 'function'
                ? await support.listStaffPage({
                    page: Number(b.page) || 1,
                    pageSize: [25, 50, 100].includes(Number(b.pageSize)) ? Number(b.pageSize) : 25,
                    search: String(b.q || '').slice(0, 80),
                    status: ['active', 'disabled', 'blocked', 'removed'].includes(String(b.status)) ? String(b.status) : 'all',
                    sort: ['name', 'recent'].includes(String(b.sort)) ? String(b.sort) : 'default'
                })
                : { rows: await support.listStaff() };
            const visibleIds = new Set((pageContext.rows || []).map(row => Number(row.id)));
            const actor = String(staff.username || staff.name || '').toLowerCase();
            const targets = (pageContext.rows || []).filter(row => ids.includes(Number(row.id)) && visibleIds.has(Number(row.id))
                && row.role === 'support'
                && String(row.username || '').toLowerCase() !== actor
                && Number(row.id) !== Number(staff.id));
            if (!targets.length) return back(res, HERE + '?view=staffManage', 'No eligible staff accounts were selected. Your own account and administrator accounts are excluded.', 'error');
            let changed = 0;
            for (const target of targets) {
                const result = bulkAction === 'disable'
                    ? await support.setStaffActive(target.id, false, staff.username || staff.name)
                    : await support.setStaffState(target.id, { action: bulkAction, days: 7, reason: 'Bulk action from staff directory.' }, staff.username || staff.name);
                if (result?.ok || result === true) changed++;
            }
            await store.recordSecurityEvent({ eventType: 'staff_bulk_' + bulkAction, actor: staff.name, detail: 'Bulk ' + bulkAction + ' applied to ' + changed + ' support account(s).' });
            return back(res, HERE + '?view=staffManage', changed + ' of ' + targets.length + ' selected account(s) updated.');
        }
        if (action === 'limit') {
            const n = Number(b.limit);
            if (!Number.isInteger(n) || n < 1 || n > 50) return back(res, HERE, 'Enter a whole number from 1 to 50.', 'error');
            await support.saveSettings({ staffLimit: n }, staff.name);
            await store.recordSecurityEvent({ eventType: 'support_staff_limit_changed', actor: staff.name, detail: `Support account limit set to ${n}.` });
            return back(res, HERE, `Limit saved: ${n} support accounts.`);
        }
        if (action === 'approve') {
            if ((await slotInfo()).free <= 0) return back(res, HERE, 'The team is full. Raise the limit first.', 'error');
            const approved = await support.approveStaff(id);
            if (!approved) return back(res, HERE, 'That request was already handled.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_approved', actor: staff.name, subject: approved.username, detail: 'Support account approved.' });
            return back(res, HERE, `${approved.username} approved. They can sign in now.`);
        }
        if (action === 'reject') {
            const rejected = await support.rejectStaff(id);
            if (!rejected) return back(res, HERE, 'That request was already handled.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_rejected', actor: staff.name, subject: rejected.username, detail: 'Support account request rejected.' });
            return back(res, HERE, 'Request rejected and removed.');
        }
        if (action === 'disable' || action === 'enable') {
            const active = action === 'enable';
            if (active && (await slotInfo()).free <= 0) return back(res, HERE, 'The support team is full. Raise the limit first.', 'error');
            const changed = await support.setStaffActive(id, active, staff.username || staff.name);
            if (!changed) return back(res, HERE, active
                ? 'That account could not be enabled. It may be removed or blocked; use Restore or Unblock first.'
                : 'That account could not be disabled. You cannot disable yourself or the last active admin.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_' + action + 'd', actor: staff.name, detail: `Staff account ${action}d.` });
            return back(res, HERE, active ? 'Account enabled.' : 'Account disabled and signed out; its assigned conversations were released.');
        }
        if (action === 'password') {
            const password = String(b.password ?? '');
            if (password.length < 10 || password.length > 200) return back(res, HERE, 'Temporary password must be 10 to 200 characters.', 'error');
            if (!await support.setStaffPassword(id, password, true)) return back(res, HERE, 'Staff member not found.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_password_reset', actor: staff.name, detail: `Admin reset password for support staff #${id}.` });
            return back(res, HERE, 'Temporary password updated. They must change it on next sign-in.');
        }
        if (action === 'erase') {
            if (String(b.confirmErase ?? '') !== 'ERASE') return back(res, HERE, 'Type ERASE to permanently delete that support account.', 'error');
            const erased = await support.eraseStaff(id, staff.username || staff.name);
            if (!erased?.ok) return back(res, HERE, erased?.error || 'Staff member could not be erased.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_erased', severity: 'warning', actor: staff.name, subject: erased.username, detail: `Admin permanently erased support account ${erased.username}.` });
            return back(res, HERE, `${erased.username} permanently erased.`);
        }
        if (['block', 'unblock', 'remove', 'restore'].includes(action)) {
            if (['unblock', 'restore'].includes(action) && (await slotInfo()).free <= 0) return back(res, HERE, 'The support team is full. Raise the limit first.', 'error');
            const days = b.blockFor === 'permanent' ? null : (Number.isInteger(Number(b.blockFor)) ? Number(b.blockFor) : 7);
            const stateAction = action === 'restore' ? 'reset' : action;
            const result = await support.setStaffState(id, { action: stateAction, days, reason: String(b.reason || '').slice(0, 200) }, staff.username || staff.name);
            if (!result?.ok) return back(res, HERE, result?.error || 'That account state could not be changed.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_' + stateAction, actor: staff.name, subject: result.username, detail: `Support staff account ${stateAction}d from the support workspace.` });
            return back(res, HERE, ({ block: 'Account blocked and all assigned conversations were released.', unblock: 'Account unblocked.', remove: 'Account removed from the active team; assigned conversations were released.', reset: 'Account restored and enabled.' })[stateAction]);
        }
        if (action === '') { // create an account directly
            const username = String(b.username ?? '').trim(), displayName = String(b.displayName ?? '').trim(), password = String(b.password ?? '');
            const email = String(b.email ?? '').trim();
            if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || !displayName || password.length < 10) return back(res, HERE, 'Check the username, name and password (10+ characters).', 'error');
            if (email && !EMAIL_PATTERN.test(email)) return back(res, HERE, 'That e-mail looks wrong.', 'error');
            if (username.toLowerCase() === String((await adminUsername(req.app.locals.portalStore) || '')).toLowerCase()) return back(res, HERE, 'That username is reserved.', 'error');
            if ((await slotInfo()).free <= 0) return back(res, HERE, 'The support team is full. Raise the limit first.', 'error');
            const created = await support.createStaff({ username, displayName: displayName.slice(0, 60), email: email || null, role: 'support', password }, staff.username || staff.name);
            if (!created) return back(res, HERE, 'That username is already taken.', 'error');
            await store.recordSecurityEvent({ eventType: 'staff_created', actor: staff.name, subject: username, detail: 'Support staff account created.' });
            return back(res, HERE, 'Account created.');
        }
        return res.status(404).send('Unknown action.');
    }

    // ----- the page -----
    const memberQuery = String(req.query?.q ?? '').trim().slice(0, 80);
    const requestedStatus = String(req.query?.status ?? '');
    const memberStatusFilter = ['active', 'disabled', 'blocked', 'removed'].includes(requestedStatus) ? requestedStatus : 'all';
    const memberSort = ['name', 'recent'].includes(String(req.query?.sort ?? '')) ? String(req.query.sort) : 'default';
    const requestedPageSize = Number(req.query?.pageSize);
    const memberPageSize = [25, 50, 100].includes(requestedPageSize) ? requestedPageSize : 25;
    const requestedPage = Math.max(1, Math.min(100000, Number(req.query?.page) || 1));
    const [waiting, directory, slots, supportStats, staffPerformance] = await Promise.all([
        typeof support.listPendingStaff === 'function' ? support.listPendingStaff() : support.listStaff().then(rows => rows.filter(row => row.approval === 'pending')),
        typeof support.listStaffPage === 'function'
            ? support.listStaffPage({ page: requestedPage, pageSize: memberPageSize, search: memberQuery, status: memberStatusFilter, sort: memberSort })
            : support.listStaff().then(rows => {
                const all = rows.filter(row => row.approval !== 'pending');
                return { rows: all.slice((requestedPage - 1) * memberPageSize, requestedPage * memberPageSize), total: all.length, page: requestedPage, pageSize: memberPageSize, pages: Math.max(1, Math.ceil(all.length / memberPageSize)), statusCounts: {} };
            }),
        slotInfo(),
        typeof support.getStats === 'function' ? support.getStats() : null,
        typeof support.getStaffPerformanceStats === 'function' ? support.getStaffPerformanceStats({ days: 30 }) : []
    ]);
    const members = directory.rows || [];
    const totalMembers = Number(directory.total) || 0;
    const full = slots.free <= 0;

    const availableSlots = Math.max(0, slots.free);
    const capacityPercent = slots.limit > 0 ? Math.min(100, Math.round((slots.used / slots.limit) * 100)) : 0;
    const capacityState = capacityPercent >= 95 ? 'is-critical' : capacityPercent >= 80 ? 'is-warning' : 'is-healthy';
    const summaryNow = Date.now();
    const isBlockedMember = r => Boolean(r.blocked_permanent || (r.blocked_until && Date.parse(r.blocked_until) > summaryNow));
    const accountHealth = {
        disabled: Number(directory.statusCounts?.disabled) || 0,
        blocked: Number(directory.statusCounts?.blocked) || 0,
        removed: Number(directory.statusCounts?.removed) || 0,
        neverSignedIn: Number(directory.statusCounts?.never_signed_in) || 0,
        newThisMonth: Number(directory.statusCounts?.new_this_month) || 0,
        staleRequests: waiting.filter(r => {
            const created = Date.parse(r.created_at || '');
            return Number.isFinite(created) && summaryNow - created >= 7 * 86400000;
        }).length
    };
    const summaryStats = `<section class="team-staff-summary-details" aria-label="Account health and team activity">
        <div class="team-staff-summary-subhead"><div><h2>Account health</h2><p>Quick view of account states across the team.</p></div></div>
        <div class="team-staff-health-grid">
            <article class="team-staff-health-card is-neutral"><span>Disabled accounts</span><strong>${accountHealth.disabled}</strong><small>Temporarily inactive</small></article>
            <article class="team-staff-health-card is-warning"><span>Blocked accounts</span><strong>${accountHealth.blocked}</strong><small>Access restricted</small></article>
            <article class="team-staff-health-card is-danger"><span>Removed accounts</span><strong>${accountHealth.removed}</strong><small>Available to restore</small></article>
            <article class="team-staff-health-card"><span>Never signed in</span><strong>${accountHealth.neverSignedIn}</strong><small>Onboarding may be needed</small></article>
        </div>
        <div class="team-staff-summary-subhead is-activity"><div><h2>Team activity</h2><p>Recent account activity and requests that may need attention.</p></div></div>
        <div class="team-staff-health-grid team-staff-activity-grid">
            <article class="team-staff-health-card is-info"><span>New this month</span><strong>${accountHealth.newThisMonth}</strong><small>Accounts created this month</small></article>
            <article class="team-staff-health-card ${accountHealth.staleRequests ? 'is-warning' : ''}"><span>Requests waiting 7+ days</span><strong>${accountHealth.staleRequests}</strong><small>Follow up may be needed</small></article>
        </div>
        <div class="team-staff-summary-subhead is-activity"><div><h2>Support performance</h2><p>Live queue indicators and team results from the support chat records.</p></div><a href="/team/support/dashboard">Open full dashboard →</a></div>
        <div class="team-staff-health-grid team-staff-performance-grid">
            <article class="team-staff-health-card is-info"><span>Open conversations</span><strong>${Number(supportStats?.active) || 0}</strong><small>Currently active</small></article>
            <article class="team-staff-health-card is-warning"><span>Waiting for staff</span><strong>${Number(supportStats?.waiting) || 0}</strong><small>Need a team reply</small></article>
            <article class="team-staff-health-card"><span>Unassigned</span><strong>${Number(supportStats?.unassigned) || 0}</strong><small>Not owned by a staff member</small></article>
            <article class="team-staff-health-card"><span>Sent to admin</span><strong>${Number(supportStats?.escalated) || 0}</strong><small>Escalated conversations</small></article>
            <article class="team-staff-health-card is-neutral"><span>Closed · 7 days</span><strong>${Number(supportStats?.closed_7d) || 0}</strong><small>Recently resolved</small></article>
            <article class="team-staff-health-card"><span>Average first reply</span><strong>${supportStats?.avg_first_response_s == null ? '—' : (Number(supportStats.avg_first_response_s) < 60 ? Math.round(Number(supportStats.avg_first_response_s)) + ' sec' : Math.round(Number(supportStats.avg_first_response_s) / 60) + ' min')}</strong><small>Last 7 days</small></article>
        </div>
        <div class="team-staff-performance-table-wrap">
            <div class="team-staff-performance-table-heading"><strong>Staff performance · Last 30 days</strong><span>Assigned · closed · first reply · student rating</span></div>
            ${Array.isArray(staffPerformance) && staffPerformance.length ? `<div class="team-staff-performance-scroll"><table class="team-staff-performance-table"><caption class="admin-sr-only">Support staff performance</caption><thead><tr><th scope="col">Staff member</th><th scope="col">Assigned</th><th scope="col">Closed</th><th scope="col">Avg. first reply</th><th scope="col">Rating</th></tr></thead><tbody>${staffPerformance.map(row => {
                const assignedKey = String(row.assigned_staff || '');
                const staffId = Number(assignedKey.replace(/^staff:/, ''));
                const member = members.find(item => Number(item.id) === staffId);
                const label = assignedKey.startsWith('admin:') ? 'Admin · ' + assignedKey.slice(6) : (member?.display_name || member?.username || assignedKey || 'Unknown');
                const seconds = row.avg_first_response_s;
                const reply = seconds == null ? '—' : (Number(seconds) < 60 ? Math.round(Number(seconds)) + ' sec' : Math.round(Number(seconds) / 60) + ' min');
                const rating = row.average_rating == null ? '—' : Number(row.average_rating).toFixed(1) + ' / 5';
                return `<tr><td>${e(label)}</td><td>${Number(row.assigned_total) || 0}</td><td>${Number(row.closed_total) || 0}</td><td>${e(reply)}</td><td>${e(rating)}</td></tr>`;
            }).join('')}</tbody></table></div>` : '<p class="team-staff-performance-empty">No staff performance data is available for this period yet.</p>'}
        </div>
    </section>`;

    const summaryCards = `<section class="team-staff-summary" aria-label="Support team overview">
        <article class="team-staff-summary-card is-blue">
            <span class="team-staff-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-7A3.5 3.5 0 0 0 2 18.5V20"/><circle cx="9" cy="7" r="3.5"/><path d="M16 3.7a3.5 3.5 0 0 1 0 6.7M18 15h.5a3.5 3.5 0 0 1 3.5 3.5V20"/></svg></span>
            <span class="team-staff-summary-copy"><strong>${slots.used}</strong><span>Active Staff</span></span>
        </article>
        <article class="team-staff-summary-card is-purple">
            <span class="team-staff-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
            <span class="team-staff-summary-copy"><strong>${slots.pending}</strong><span>Pending Requests</span></span>
        </article>
        <article class="team-staff-summary-card ${capacityState} is-usage">
            <span class="team-staff-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 17a9 9 0 1 1 17 0"/><path d="m12 13 4-4M5 17h14"/></svg></span>
            <span class="team-staff-summary-copy"><strong>${slots.used} / ${slots.limit}</strong><span>Account Usage</span></span>
            <span class="team-staff-summary-progress" role="progressbar" aria-label="Account usage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${capacityPercent}"><span style="width:${capacityPercent}%"></span></span>
        </article>
        <article class="team-staff-summary-card is-amber">
            <span class="team-staff-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg></span>
            <span class="team-staff-summary-copy"><strong>${availableSlots}</strong><span>Available Slots</span></span>
        </article>
    </section>`;
    const limitCard = `<section class="team-card team-staff-limit-card" aria-labelledby="staffCapacityTitle">
        <div class="team-staff-limit-heading">
            <span class="team-staff-limit-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V11M10 19V5M16 19v-8M22 19V8"/></svg></span>
            <div><h2 id="staffCapacityTitle">Account Limit</h2><p>Set the maximum number of support accounts allowed.</p></div>
        </div>
        <form method="POST" action="${HERE}/limit" class="admin-form team-inline-form team-staff-limit-form">
            <label><span class="admin-sr-only">Maximum support accounts</span><input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
            <button class="admin-button" type="submit"><span aria-hidden="true">↧</span> Save Limit</button>
        </form>
        <p class="team-staff-limit-note"><span aria-hidden="true">i</span><span>Current: <strong>${slots.used} accounts.</strong> You can create up to <strong>${slots.limit} accounts.</strong></span></p>
        <p class="team-staff-footnote">Only active support accounts count toward this limit. Admins are not counted. Lowering the limit never removes existing accounts; it only prevents new approvals and sign-ups.</p>
    </section>`;

    const waitingRow = r => {
        const initial = e(String(r.display_name || r.username || '?').trim().charAt(0).toUpperCase());
        return `<article class="team-staff-request-row">
            <div class="team-staff-request-person"><span class="team-staff-request-avatar" aria-hidden="true">${initial}</span><div><h3>${e(r.display_name)}</h3><p>@${e(r.username)}</p></div></div>
            <p class="team-staff-request-email"><span aria-hidden="true">✉</span><span>${e(r.email || 'No e-mail provided')}</span></p>
            <p class="team-staff-request-date"><span aria-hidden="true">▦</span><span>${Time(r.created_at)}</span></p>
            <div class="team-staff-request-actions">
                ${ActionForm({ action: `${HERE}/${r.id}/approve`, label: 'Approve', variant: 'primary', disabled: full ? ' disabled title="Raise the limit first"' : '' })}
                ${ActionForm({ action: `${HERE}/${r.id}/reject`, label: 'Reject', confirm: 'Reject and delete this request?' })}
            </div>
        </article>`;
    };
    const waitingCard = `<section class="team-card team-staff-requests" aria-labelledby="staffRequestsTitle">
        <div class="team-staff-section-heading">
            <div class="team-staff-heading-with-icon"><span class="team-staff-section-icon is-blue" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div><h2 id="staffRequestsTitle">Pending Approval Requests</h2><p>Review new requests to join your support team.</p></div></div>
            <a class="team-staff-view-all" href="#pendingRequestsList">View All <span aria-hidden="true">→</span></a>
        </div>
        ${waiting.length ? `<div class="team-staff-request-list" id="pendingRequestsList">${waiting.map(waitingRow).join('')}</div>` : `<div class="team-staff-empty is-inline"><span aria-hidden="true">✓</span><div><strong>No pending approval requests</strong><p>New support team requests will appear here.</p></div></div>`}
        ${full && waiting.length ? '<p class="team-staff-footnote">The team is currently full. Increase the account limit before approving another member.</p>' : ''}
    </section>`;

    const addCard = `<section class="team-card team-staff-add-card" aria-labelledby="addStaffTitle">
        <div class="team-staff-section-heading">
            <div class="team-staff-heading-with-icon"><span class="team-staff-section-icon is-indigo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg></span><div><h2 id="addStaffTitle">Add a Staff Member</h2><p>Create a new support staff account.</p></div></div>
        </div>
        <form method="POST" action="${HERE}" class="admin-form team-staff-create-form">
            <label>Username<input name="username" required pattern="[A-Za-z0-9._\\x2d]{3,40}" maxlength="40" autocomplete="off" placeholder="Enter username"></label>
            <label>Display Name<input name="displayName" required maxlength="60" placeholder="Enter display name"></label>
            <label>E-mail Address <span>Optional</span><input name="email" type="email" maxlength="200" autocomplete="email" placeholder="Enter e-mail address"></label>
            <label>Temporary Password <span>At least 10 characters</span><div class="team-password-control"><input id="newSupportStaffPassword" name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password" placeholder="Enter temporary password"><button class="team-password-toggle" type="button" data-password-toggle="newSupportStaffPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <div class="team-staff-create-submit"><button class="admin-button" type="submit"><span aria-hidden="true">↗</span> Create Support Account</button><p>They must choose their own password at first sign-in. New accounts receive the support role only.</p></div>
        </form>
        <p class="team-staff-footnote">People can also request a support account themselves at <a href="/team/support/signup">/team/support/signup</a>.</p>
    </section>`;

    const memberState = r => r.removed_at ? 'removed' : (r.blocked_permanent || (r.blocked_until && Date.parse(r.blocked_until) > Date.now())) ? 'blocked' : r.active ? 'active' : 'disabled';
    const memberStatusLabel = state => ({ active: 'Active', disabled: 'Disabled', blocked: 'Blocked', removed: 'Removed' })[state] || state;
    const statusCounts = directory.statusCounts || {};
    const filteredMembers = members;
    const statusHref = (value, page = 1) => {
        const params = new URLSearchParams();
        if (value !== 'all') params.set('status', value);
        if (memberQuery) params.set('q', memberQuery);
        if (memberSort !== 'default') params.set('sort', memberSort);
        if (memberPageSize !== 25) params.set('pageSize', String(memberPageSize));
        if (page > 1) params.set('page', String(page));
        const query = params.toString();
        return `${HERE}${query ? `?${query}` : ''}#staffManage`;
    };
    const statusChip = (value, label, count) => `<a class="team-staff-filter-chip is-${value}${memberStatusFilter === value ? ' is-selected' : ''}" href="${e(statusHref(value))}"${memberStatusFilter === value ? ' aria-current="page"' : ''}><span>${e(label)}</span><strong>${Number(count) || 0}</strong></a>`;
    const pageStart = totalMembers ? (directory.page - 1) * directory.pageSize + 1 : 0;
    const pageEnd = Math.min(totalMembers, directory.page * directory.pageSize);
    const memberFilters = `<div class="team-staff-directory-controls">
        <form method="GET" action="${HERE}" class="team-staff-filter-form" role="search">
            <label class="team-staff-search-field"><span class="admin-sr-only">Search staff</span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input type="search" name="q" value="${e(memberQuery)}" maxlength="80" placeholder="Search name, username or role..."></label>
            <input type="hidden" name="status" value="${e(memberStatusFilter)}">
            <label class="team-staff-sort-field"><span class="admin-sr-only">Sort staff members</span><select name="sort">
                <option value="default"${memberSort === 'default' ? ' selected' : ''}>Default order</option>
                <option value="name"${memberSort === 'name' ? ' selected' : ''}>Name A–Z</option>
                <option value="recent"${memberSort === 'recent' ? ' selected' : ''}>Latest sign-in</option>
            </select></label>
            <label class="team-staff-page-size"><span class="admin-sr-only">Rows per page</span><select name="pageSize"><option value="25"${memberPageSize === 25 ? ' selected' : ''}>25 / page</option><option value="50"${memberPageSize === 50 ? ' selected' : ''}>50 / page</option><option value="100"${memberPageSize === 100 ? ' selected' : ''}>100 / page</option></select></label>
            <button class="team-staff-search-submit" type="submit">Apply</button>
            ${memberQuery || memberStatusFilter !== 'all' || memberSort !== 'default' || memberPageSize !== 25 ? `<a class="team-staff-clear-filter" href="${HERE}#staffManage">Clear</a>` : ''}
        </form>
        <nav class="team-staff-status-summary" aria-label="Filter staff by account status">
            ${statusChip('all', 'All', statusCounts.total_all ?? totalMembers)}
            ${statusChip('active', 'Active', statusCounts.active)}
            ${statusChip('disabled', 'Disabled', statusCounts.disabled)}
            ${statusChip('blocked', 'Blocked', statusCounts.blocked)}
            ${statusChip('removed', 'Removed', statusCounts.removed)}
        </nav>
        <p class="team-staff-results-count" aria-live="polite">Showing <strong>${pageStart}–${pageEnd}</strong> of <strong>${totalMembers}</strong> team members</p>
    </div>`;

    const memberAction = r => {
        const state = memberState(r);
        if (r.role === 'admin') return '<p class="team-staff-admin-note">Administrator account · manage in the admin panel.</p>';
        let primary = '';
        if (state === 'removed') {
            primary = ActionForm({ action: `${HERE}/${r.id}/restore`, label: 'Restore account', confirm: 'Restore and enable this support account?', variant: 'primary' });
        } else if (state === 'blocked') {
            primary = ActionForm({ action: `${HERE}/${r.id}/unblock`, label: 'Unblock account', confirm: 'Unblock this support account?', variant: 'primary' });
        } else {
            const toggle = ActionForm({
                action: `${HERE}/${r.id}/${state === 'active' ? 'disable' : 'enable'}`,
                label: state === 'active' ? 'Disable account' : 'Enable account',
                confirm: state === 'active' ? 'Disable this account? Assigned chats will become unassigned and the user will be signed out.' : '',
                variant: state === 'disabled' ? 'primary' : 'secondary'
            });
            if (state === 'disabled') primary = toggle;
            else primary = `${toggle}
                <form method="POST" action="${HERE}/${r.id}/block" class="inline team-staff-block-form" onsubmit="return confirm('Block this support account? Assigned chats will become unassigned.');">
                    <label class="admin-sr-only" for="blockDuration-${r.id}">Block duration</label>
                    <select id="blockDuration-${r.id}" name="blockFor" aria-label="Block duration"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanent</option></select>
                    <button class="admin-button secondary" type="submit">Block account</button>
                </form>
                ${ActionForm({ action: `${HERE}/${r.id}/remove`, label: 'Remove account', confirm: 'Remove this staff account? Assigned chats will become unassigned.' })}`;
        }
        return `<div class="team-staff-actions">
            <div class="team-staff-actions-heading"><strong>Account actions</strong><span>Manage access and account security</span></div>
            <div class="team-staff-primary-actions">${primary}</div>
            <details class="team-staff-tools">
                <summary class="team-staff-security-trigger">
                    <span class="team-staff-security-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span>
                    <span class="team-staff-security-trigger-copy">
                        <span class="team-staff-security-overline">SECURITY &amp; ACCESS</span>
                        <strong>Account security</strong>
                        <small>Reset passwords or permanently delete this account.</small>
                    </span>
                    <span class="team-staff-security-trigger-meta">
                        <span class="team-staff-security-count">2 actions</span>
                        <span class="team-staff-disclosure-chevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
                    </span>
                </summary>
                <div class="team-staff-security-grid">
                    <form method="POST" action="${HERE}/${r.id}/password" class="admin-form team-staff-password-form">
                        <div class="team-staff-security-form-heading">
                            <span class="team-staff-security-step is-reset" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8 3 3-2 2-2-2-2 2 2 2-3 3"/></svg></span>
                            <div><span class="team-staff-security-label">ACCESS RECOVERY</span><h4>Reset password</h4><p>Set a temporary password for this team member.</p></div>
                        </div>
                        <label>New temporary password
                            <div class="team-password-control"><input id="staffPassword-${r.id}" type="password" name="password" minlength="10" maxlength="200" required autocomplete="new-password" placeholder="Enter a new password"><button class="team-password-toggle" type="button" data-password-toggle="staffPassword-${r.id}" aria-label="Show password" aria-pressed="false">Show</button></div>
                        </label>
                        <p class="team-staff-help"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span>They must choose a new password at their next sign-in.</span></p>
                        <button class="admin-button secondary team-staff-security-submit is-reset" type="submit">Reset password <span aria-hidden="true">→</span></button>
                    </form>
                    <form method="POST" action="${HERE}/${r.id}/erase" class="admin-form team-staff-erase-form" onsubmit="return confirm('Permanently delete this account? This action cannot be undone.');">
                        <div class="team-staff-security-form-heading">
                            <span class="team-staff-security-step is-danger" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14M10 10v6M14 10v6"/></svg></span>
                            <div><span class="team-staff-security-label is-danger">HIGH-IMPACT ACTION</span><h4>Permanently delete</h4><p>Irreversibly erase this support account.</p></div>
                        </div>
                        <label>Type <strong>ERASE</strong> to confirm
                            <input name="confirmErase" placeholder="Enter ERASE to continue" pattern="ERASE" required autocomplete="off">
                        </label>
                        <p class="team-staff-help is-danger"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3l-8.1-14.1a2 2 0 0 0-3.4 0Z"/></svg><span>This cannot be undone. The account will be permanently erased.</span></p>
                        <button class="admin-button danger team-staff-security-submit is-danger" type="submit">Permanently delete <span aria-hidden="true">→</span></button>
                    </form>
                </div>
            </details>
        </div>`;
    };
    const memberRow = r => {
        const state = memberState(r);
        const initial = e(String(r.display_name || r.username || '?').trim().charAt(0).toUpperCase());
        const self = String(r.username || '').toLowerCase() === String(staff.username || staff.name || '').toLowerCase() || Number(r.id) === Number(staff.id);
        const drawerId = 'staffDrawer-' + Number(r.id);
        return `<tr class="team-staff-directory-row">
            <td class="team-staff-select-cell"><input form="staffBulkForm" type="checkbox" name="ids" value="${Number(r.id)}" aria-label="Select ${e(r.display_name || r.username)}"${self || r.role === 'admin' ? ' disabled' : ''}></td>
            <td><div class="team-staff-table-person"><span class="team-staff-avatar" aria-hidden="true">${initial}</span><span><strong>${e(r.display_name)}</strong><small>@${e(r.username)}</small></span></div></td>
            <td>${e(r.role)}</td>
            <td><span class="team-staff-status is-${e(state)}"><span aria-hidden="true"></span>${e(memberStatusLabel(state))}</span></td>
            <td>${e(r.last_login_at ? agoText(r.last_login_at) : 'Never signed in')}</td>
            <td><button type="button" class="team-staff-row-manage" data-staff-open="${drawerId}" aria-controls="${drawerId}" aria-expanded="false">Manage</button></td>
        </tr>`;
    };
    const memberDrawers = filteredMembers.map(r => {
        const drawerId = 'staffDrawer-' + Number(r.id);
        return `<div class="team-staff-drawer-backdrop" data-staff-backdrop="${drawerId}" hidden></div>
            <aside class="team-staff-drawer" id="${drawerId}" role="dialog" aria-modal="true" aria-labelledby="${drawerId}-title" tabindex="-1" hidden>
                <div class="team-staff-drawer-head"><div><span>STAFF ACCOUNT</span><h2 id="${drawerId}-title">${e(r.display_name || r.username)}</h2><p>@${e(r.username)}</p></div><button type="button" data-staff-close aria-label="Close account details">×</button></div>
                <div class="team-staff-drawer-body">${memberAction(r)}</div>
            </aside>`;
    }).join('');
    const pagination = directory.pages > 1 ? `<nav class="team-staff-pagination" aria-label="Staff directory pages">
        <a href="${e(statusHref(memberStatusFilter, Math.max(1, directory.page - 1)))}"${directory.page <= 1 ? ' aria-disabled="true" tabindex="-1"' : ''}>Previous</a>
        ${Array.from({ length: directory.pages }, (_, index) => index + 1).filter(page => page === 1 || page === directory.pages || Math.abs(page - directory.page) <= 1).map((page, index, visible) => (index && page - visible[index - 1] > 1 ? '<span aria-hidden="true">…</span>' : '') + `<a href="${e(statusHref(memberStatusFilter, page))}"${page === directory.page ? ' aria-current="page"' : ''}>${page}</a>`).join('')}
        <a href="${e(statusHref(memberStatusFilter, Math.min(directory.pages, directory.page + 1)))}"${directory.page >= directory.pages ? ' aria-disabled="true" tabindex="-1"' : ''}>Next</a>
    </nav>` : '';
    const membersList = filteredMembers.length
        ? `<form id="staffBulkForm" method="POST" action="${HERE}/bulk" class="team-staff-bulk-form"><input type="hidden" name="page" value="${directory.page}"><input type="hidden" name="pageSize" value="${directory.pageSize}"><input type="hidden" name="q" value="${e(memberQuery)}"><input type="hidden" name="status" value="${e(memberStatusFilter)}"><input type="hidden" name="sort" value="${e(memberSort)}">
            <div class="team-staff-bulkbar" data-staff-bulkbar hidden><span><strong data-staff-selected-count>0</strong> selected</span><button type="submit" name="bulkAction" value="disable">Disable</button><button type="submit" name="bulkAction" value="block">Block · 7 days</button><button type="submit" name="bulkAction" value="remove" class="is-danger">Remove</button><button type="button" data-staff-clear>Clear</button></div>
            <div class="team-staff-table-wrap"><table class="team-staff-directory-table"><caption class="admin-sr-only">Support staff accounts</caption><thead><tr><th scope="col"><input type="checkbox" data-staff-select-page aria-label="Select all eligible members on this page"></th><th scope="col">Member</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col">Actions</th></tr></thead><tbody>${filteredMembers.map(memberRow).join('')}</tbody></table></div>
        </form>${pagination}`
        : totalMembers ? '<div class="team-staff-empty is-filter-empty"><span aria-hidden="true">⌕</span><h3>No matching staff members</h3><p>Try a different name or account status.</p></div>'
        : '<div class="team-staff-empty"><span aria-hidden="true">＋</span><h3>No team members yet</h3><p>Add the first support account using the form above.</p></div>';
    const body = `<div class="team-staff-page">
        <header class="team-staff-page-header" id="staffPageTop">
            <span class="team-staff-page-mark" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M31 39v-3a8 8 0 0 0-8-8H11a8 8 0 0 0-8 8v3"/><circle cx="17" cy="14" r="7"/><path d="M34 9a7 7 0 0 1 0 14M37 28a8 8 0 0 1 8 8v3"/></svg></span>
            <div class="team-staff-page-heading"><h1>Support Staff</h1><p>Manage team members, account access and capacity.</p></div>
            <a class="team-staff-header-action" href="#addStaffCard"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg> Add Staff Member</a>
        </header>
        ${Flash(req)}
        <div class="team-staff-workspace-layout">
            <aside class="team-staff-sidebar" aria-label="Support staff page sections">
                <div class="team-staff-sidebar-heading"><span>WORKSPACE</span><strong>Staff management</strong></div>
                <nav class="team-staff-section-nav" aria-label="Jump to section" data-section-nav>
                    <a href="#staffSummary" class="is-current"><span class="team-staff-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg></span><span>Summary</span><span class="team-staff-nav-count">${slots.used}</span></a>
                    <a href="#addStaffCard"><span class="team-staff-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 14 0v1M19 8v8M15 12h8"/></svg></span><span>Add member</span></a>
                    <a href="#staffApproval"><span class="team-staff-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><span>Approval</span><span class="team-staff-nav-count${slots.pending ? ' is-pending' : ''}">${slots.pending}</span></a>
                    <a href="#staffManage"><span class="team-staff-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M16 11a4 4 0 1 0 0-8M20 21v-2a4 4 0 0 0-3-3.87"/></svg></span><span>Manage</span><span class="team-staff-nav-count">${totalMembers}</span></a>
                    <a href="#staffSettings"><span class="team-staff-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 1.9Z"/></svg></span><span>Settings</span></a>
                </nav>
                <div class="team-staff-sidebar-caption" role="note">
                    <span class="team-staff-sidebar-info-icon" aria-hidden="true">i</span>
                    <p>Password reset and permanent deletion are available inside each member's Account security panel.</p>
                </div>
                <div class="team-staff-sidebar-capacity">
                    <div><span>Team capacity</span><strong>${slots.used}/${slots.limit}</strong></div>
                    <span class="team-staff-sidebar-track" role="progressbar" aria-label="Support team capacity" aria-valuemin="0" aria-valuemax="${slots.limit}" aria-valuenow="${slots.used}"><span style="width:${capacityPercent}%"></span></span>
                    <small>${availableSlots} available slot${availableSlots === 1 ? '' : 's'}</small>
                </div>
            </aside>
            <div class="team-staff-content" data-section-views aria-live="polite">
                <section class="team-staff-view is-active" id="staffSummary" data-staff-view aria-label="Summary">
                    ${summaryCards}
                    ${summaryStats}
                </section>
                <section class="team-staff-view" id="addStaffCard" data-staff-view aria-label="Add member" hidden>
                    ${addCard}
                </section>
                <section class="team-staff-view" id="staffApproval" data-staff-view aria-label="Approval" hidden>
                    ${waitingCard}
                </section>
                <section class="team-staff-view" id="staffManage" data-staff-view aria-label="Manage team members" hidden>
                    <section class="team-card team-staff-directory" aria-labelledby="teamMembersTitle">
                        <div class="team-staff-directory-head">
                            <div class="team-staff-directory-title">
                                <div class="team-staff-heading-with-icon"><span class="team-staff-section-icon is-blue" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M16 11a4 4 0 1 0 0-8M20 21v-2a4 4 0 0 0-3-3.87"/></svg></span><div><h2 id="teamMembersTitle">Team Members</h2><p>Manage existing staff accounts.</p></div></div>
                                <span class="team-staff-count">${totalMembers} member${totalMembers === 1 ? "" : "s"}</span>
                            </div>
                            ${memberFilters}
                        </div>
                        ${membersList}
                    </section>
                </section>
                <section class="team-staff-view" id="staffSettings" data-staff-view aria-label="Settings" hidden>
                    ${limitCard}
                </section>
            </div>
        </div>
    </div>`;
    res.send(Page({ title: 'Staff', staff, active: 'staff', afterMain: memberDrawers, head: '<link href="/css/support-staff.css" rel="stylesheet"><link href="/css/support-staff-polish.css" rel="stylesheet"><link href="/css/support-staff-security.css" rel="stylesheet"><link href="/css/support-staff-header.css" rel="stylesheet"><link href="/css/support-staff-navigation.css" rel="stylesheet"><script src="/js/support-staff-section-nav.js" defer></script><script src="/js/support-staff-manage.js" defer></script>', body }));
}
