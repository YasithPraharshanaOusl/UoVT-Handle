// /team/support/staff — admins manage support accounts (admins only).
//   POST /staff                  create an account directly        POST /staff/limit      change the account limit
//   POST /staff/<id>/approve | reject     requests from /team/support/signup
//   POST /staff/<id>/disable | enable | block | unblock | remove | restore | password | erase
import { adminUsername } from '../../../lib/admin-auth.js';
import { Page, Eyebrow, Flash, Time, ActionForm, back, parseRest, e, agoText, EMAIL_PATTERN } from '../../../component/team-ui.js';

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
    const [rows, slots] = await Promise.all([support.listStaff(), slotInfo()]);
    const waiting = rows.filter(r => r.approval === 'pending');
    const members = rows.filter(r => r.approval !== 'pending');
    const full = slots.free <= 0;

    const availableSlots = Math.max(0, slots.free);
    const capacityPercent = slots.limit > 0 ? Math.min(100, Math.round((slots.used / slots.limit) * 100)) : 0;
    const limitCard = `<section class="team-card team-staff-limit-card" aria-labelledby="staffCapacityTitle">
        <div class="team-staff-card-heading">
            <div><p class="team-staff-card-eyebrow">TEAM CAPACITY</p><h2 id="staffCapacityTitle">Account capacity</h2><p>Manage how many support accounts can be active at the same time.</p></div>
            ${full ? '<span class="team-staff-full-badge">Team is full</span>' : '<span class="team-staff-available-badge">Accepting members</span>'}
        </div>
        <div class="team-staff-stat-grid">
            <article class="team-staff-stat"><span>Active accounts</span><strong>${slots.used}</strong><small>of ${slots.limit} allowed</small></article>
            <article class="team-staff-stat"><span>Available slots</span><strong>${availableSlots}</strong><small>remaining capacity</small></article>
            <article class="team-staff-stat"><span>Pending requests</span><strong>${slots.pending}</strong><small>awaiting review</small></article>
        </div>
        <div class="team-staff-capacity">
            <div class="team-staff-capacity-label"><strong>Team capacity</strong><span>${capacityPercent}% used</span></div>
            <progress max="${Math.max(1, slots.limit)}" value="${Math.min(slots.used, slots.limit)}" aria-label="Support team capacity"></progress>
        </div>
        <form method="POST" action="${HERE}/limit" class="admin-form team-inline-form team-staff-limit-form">
            <label>Maximum support accounts <span>Choose a number from 1 to 50.</span><input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
            <button class="admin-button" type="submit">Save account limit</button>
        </form>
        <p class="team-staff-footnote">Only active support accounts count toward this limit. Admins are not counted. Lowering the limit never removes existing accounts; it only prevents new approvals and sign-ups.</p>
    </section>`;

    const waitingRow = r => `<article class="team-staff-request-card">
        <div class="team-staff-request-heading"><div><h3>${e(r.display_name)}</h3><p>@${e(r.username)}</p></div><span class="team-staff-request-badge">Pending approval</span></div>
        <dl class="team-staff-request-meta">
            <div><dt>E-mail</dt><dd>${e(r.email || 'Not provided')}</dd></div>
            <div><dt>Requested</dt><dd>${Time(r.created_at)}</dd></div>
        </dl>
        <div class="team-staff-request-actions">
            ${ActionForm({ action: `${HERE}/${r.id}/approve`, label: 'Approve request', variant: 'primary', disabled: full ? ' disabled title="Raise the limit first"' : '' })}
            ${ActionForm({ action: `${HERE}/${r.id}/reject`, label: 'Reject', confirm: 'Reject and delete this request?' })}
        </div>
    </article>`;
    const waitingCard = waiting.length ? `<section class="team-card team-staff-requests" aria-labelledby="staffRequestsTitle">
        <div class="team-staff-section-heading"><div><p class="team-staff-card-eyebrow">REVIEW QUEUE</p><h2 id="staffRequestsTitle">Pending requests</h2><p>Review people who have asked to join the support team.</p></div><span class="team-staff-count">${waiting.length} waiting</span></div>
        <div class="team-staff-request-grid">${waiting.map(waitingRow).join('')}</div>
        ${full ? '<p class="team-staff-footnote">The team is currently full. Increase the account limit before approving another member.</p>' : ''}
    </section>` : '';

    const addCard = `<section class="team-card team-staff-add-card" aria-labelledby="addStaffTitle">
        <div class="team-staff-section-heading"><div><p class="team-staff-card-eyebrow">GROW YOUR TEAM</p><h2 id="addStaffTitle">Add a staff member</h2><p>Create a support-only account for a new team member.</p></div></div>
        <form method="POST" action="${HERE}" class="admin-form team-staff-create-form">
            <label>Username<input name="username" required pattern="[A-Za-z0-9._\-]{3,40}" maxlength="40" autocomplete="off" placeholder="e.g. kasun.perera"></label>
            <label>Display name<input name="displayName" required maxlength="60" placeholder="Full name"></label>
            <label>E-mail address <span>Optional</span><input name="email" type="email" maxlength="200" autocomplete="email" placeholder="name@example.com"></label>
            <label>Temporary password <span>At least 10 characters</span><div class="team-password-control"><input id="newSupportStaffPassword" name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password" placeholder="Set an initial password"><button class="team-password-toggle" type="button" data-password-toggle="newSupportStaffPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <div class="team-staff-create-submit"><button class="admin-button" type="submit">Create support account</button><p>They must choose their own password at first sign-in. New accounts receive the support role only.</p></div>
        </form>
        <p class="team-staff-footnote">People can also request a support account themselves at <a href="/team/support/signup">/team/support/signup</a>.</p>
    </section>`;

    const memberState = r => r.removed_at ? 'removed' : (r.blocked_permanent || (r.blocked_until && Date.parse(r.blocked_until) > Date.now())) ? 'blocked' : r.active ? 'active' : 'disabled';
    const memberStatusLabel = state => ({ active: 'Active', disabled: 'Disabled', blocked: 'Blocked', removed: 'Removed' })[state] || state;
    // Directory filters are read-only view controls; all account actions still use the existing POST routes.
    const memberQuery = String(req.query?.q ?? '').trim().slice(0, 80);
    const requestedStatus = String(req.query?.status ?? '');
    const memberStatusFilter = ['active', 'disabled', 'blocked', 'removed'].includes(requestedStatus) ? requestedStatus : 'all';
    const memberSort = ['name', 'recent'].includes(String(req.query?.sort ?? '')) ? String(req.query.sort) : 'default';
    const statusCounts = members.reduce((counts, row) => {
        const state = memberState(row);
        counts[state] = (counts[state] || 0) + 1;
        return counts;
    }, { active: 0, disabled: 0, blocked: 0, removed: 0 });
    const normalizedMemberQuery = memberQuery.toLocaleLowerCase();
    const filteredMembers = members.filter(row => {
        const state = memberState(row);
        const haystack = [row.display_name, row.username, row.role].map(value => String(value || '').toLocaleLowerCase()).join(' ');
        return (!normalizedMemberQuery || haystack.includes(normalizedMemberQuery))
            && (memberStatusFilter === 'all' || state === memberStatusFilter);
    });
    if (memberSort === 'name') filteredMembers.sort((a, b) => String(a.display_name || a.username || '').localeCompare(String(b.display_name || b.username || '')));
    if (memberSort === 'recent') filteredMembers.sort((a, b) => (Date.parse(b.last_login_at || '') || 0) - (Date.parse(a.last_login_at || '') || 0));
    const querySuffix = memberQuery ? `&q=${encodeURIComponent(memberQuery)}` : '';
    const statusChip = (value, label, count) => `<a class="team-staff-filter-chip is-${value}${memberStatusFilter === value ? ' is-selected' : ''}" href="${HERE}${value === 'all' ? '' : `?status=${value}`}${value === 'all' ? (memberQuery ? `?q=${encodeURIComponent(memberQuery)}` : '') : querySuffix}"${memberStatusFilter === value ? ' aria-current="page"' : ''}>${e(label)} <span>${count}</span></a>`;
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
                <form method="POST" action="${HERE}/${r.id}/block" class="inline team-staff-block-form">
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
                <summary><span class="team-staff-security-icon" aria-hidden="true">⌑</span><span><strong>Account security</strong><small>Password reset and permanent deletion</small></span><span class="team-staff-disclosure-chevron" aria-hidden="true">⌄</span></summary>
                <div class="team-staff-security-grid">
                    <form method="POST" action="${HERE}/${r.id}/password" class="admin-form team-staff-password-form">
                        <div class="team-staff-security-form-heading"><span class="team-staff-security-step">01</span><div><h4>Password reset</h4><p>Set a temporary password for this member.</p></div></div>
                        <label>New temporary password<div class="team-password-control"><input id="staffPassword-${r.id}" type="password" name="password" minlength="10" maxlength="200" required autocomplete="new-password" placeholder="Enter a new password"><button class="team-password-toggle" type="button" data-password-toggle="staffPassword-${r.id}" aria-label="Show password" aria-pressed="false">Show</button></div></label>
                        <p class="team-staff-help">They must change this password at their next sign-in.</p>
                        <button class="admin-button secondary" type="submit">Reset password</button>
                    </form>
                    <form method="POST" action="${HERE}/${r.id}/erase" class="admin-form team-staff-erase-form">
                        <div class="team-staff-security-form-heading"><span class="team-staff-security-step is-danger">02</span><div><h4>Permanent deletion</h4><p>Remove this staff account and its access.</p></div></div>
                        <label>Confirmation phrase<input name="confirmErase" placeholder="Type ERASE to confirm" pattern="ERASE" required autocomplete="off"></label>
                        <p class="team-staff-help team-staff-danger-note">This action is permanent and cannot be undone.</p>
                        <button class="admin-button danger" type="submit">Erase account permanently</button>
                    </form>
                </div>
            </details>
        </div>`;
    };
    const memberCard = r => {
        const state = memberState(r);
        const initial = e(String(r.display_name || r.username || '?').trim().charAt(0).toUpperCase());
        return `<article class="team-staff-member-card">
            <div class="team-staff-member-header">
                <div class="team-staff-member-identity"><span class="team-staff-avatar" aria-hidden="true">${initial}</span><div><h3>${e(r.display_name)}</h3><p>@${e(r.username)}</p></div></div>
                <span class="team-staff-status is-${e(state)}"><span aria-hidden="true"></span>${e(memberStatusLabel(state))}</span>
            </div>
            <dl class="team-staff-member-meta">
                <div><dt>Role</dt><dd>${e(r.role)}</dd></div>
                <div><dt>Last sign-in</dt><dd>${e(r.last_login_at ? agoText(r.last_login_at) : 'Never signed in')}</dd></div>
            </dl>
            <div class="team-staff-member-controls">${memberAction(r)}</div>
        </article>`;
    };
    const membersList = filteredMembers.length
        ? `<div class="team-staff-member-list">${filteredMembers.map(memberCard).join('')}</div>`
        : members.length
            ? '<div class="team-staff-empty is-filter-empty"><span aria-hidden="true">⌕</span><h3>No matching staff members</h3><p>Try a different name, username or account status.</p></div>'
            : '<div class="team-staff-empty"><span aria-hidden="true">＋</span><h3>No team members yet</h3><p>Add the first support account using the form above.</p></div>';
    const memberFilters = members.length ? `<div class="team-staff-directory-tools">
        <form method="GET" action="${HERE}" class="team-staff-filter-form" role="search">
            <label class="team-staff-search-field"><span class="admin-sr-only">Search staff</span><span aria-hidden="true">⌕</span><input type="search" name="q" value="${e(memberQuery)}" maxlength="80" placeholder="Search by name, username or role"></label>
            <label class="team-staff-filter-select"><span>Status</span><select name="status">
                <option value="all"${memberStatusFilter === 'all' ? ' selected' : ''}>All statuses</option>
                <option value="active"${memberStatusFilter === 'active' ? ' selected' : ''}>Active</option>
                <option value="disabled"${memberStatusFilter === 'disabled' ? ' selected' : ''}>Disabled</option>
                <option value="blocked"${memberStatusFilter === 'blocked' ? ' selected' : ''}>Blocked</option>
                <option value="removed"${memberStatusFilter === 'removed' ? ' selected' : ''}>Removed</option>
            </select></label>
            <label class="team-staff-filter-select"><span>Sort by</span><select name="sort">
                <option value="default"${memberSort === 'default' ? ' selected' : ''}>Default order</option>
                <option value="name"${memberSort === 'name' ? ' selected' : ''}>Name (A–Z)</option>
                <option value="recent"${memberSort === 'recent' ? ' selected' : ''}>Latest sign-in</option>
            </select></label>
            <button class="admin-button" type="submit">Apply</button>
            ${memberQuery || memberStatusFilter !== 'all' || memberSort !== 'default' ? `<a class="team-staff-clear-filter" href="${HERE}">Clear</a>` : ''}
        </form>
        <div class="team-staff-status-summary" aria-label="Staff account status summary">
            ${statusChip('all', 'All', members.length)}
            ${statusChip('active', 'Active', statusCounts.active)}
            ${statusChip('disabled', 'Disabled', statusCounts.disabled)}
            ${statusChip('blocked', 'Blocked', statusCounts.blocked)}
            ${statusChip('removed', 'Removed', statusCounts.removed)}
        </div>
        <p class="team-staff-results-count" aria-live="polite">Showing <strong>${filteredMembers.length}</strong> of <strong>${members.length}</strong> team members</p>
    </div>` : '';

    const body = `<div class="team-staff-page">
        ${Eyebrow('Administration / Support Team')}
        <header class="team-staff-page-header">
            <div><h1>Support staff</h1><p>Manage your support team, review access requests and keep account permissions up to date.</p></div>
            <a class="team-staff-header-action" href="#addStaffTitle"><span aria-hidden="true">＋</span> Add staff member</a>
        </header>
        ${Flash(req)}
        ${limitCard}
        ${waitingCard}
        <div class="team-staff-add">${addCard}</div>
        <section class="team-card team-staff-directory" aria-labelledby="teamMembersTitle">
            <div class="team-staff-section-heading"><div><p class="team-staff-card-eyebrow">PEOPLE &amp; ACCESS</p><h2 id="teamMembersTitle">Team members</h2><p>Find a colleague and manage their account access.</p></div><span class="team-staff-count">${members.length} member${members.length === 1 ? '' : 's'}</span></div>
            ${memberFilters}
            ${membersList}
        </section>
    </div>`;
    res.send(Page({ title: 'Staff', staff, active: 'staff', body }));
}
