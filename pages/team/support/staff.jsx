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

    const limitCard = `<section class="team-card"><h2>Account limit</h2>
            <p><strong>${slots.used} of ${slots.limit}</strong> support accounts in use${slots.pending ? ` · ${slots.pending} request${slots.pending === 1 ? '' : 's'} waiting` : ''}.${full ? ' <span class="team-chip s-waiting_staff">Full</span>' : ''}</p>
            <form method="POST" action="${HERE}/limit" class="admin-form team-inline-form">
                <label>Maximum support accounts (1-50, default 5)<input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
                <button class="admin-button" type="submit">Save limit</button></form>
            <p><small>Only active support accounts count. Admins are not counted. Lowering the limit never removes anyone; it only blocks new approvals and sign-ups.</small></p></section>`;

    const waitingRow = r => `<tr><td data-label="Name">${e(r.display_name)}</td><td data-label="Username">${e(r.username)}</td><td data-label="E-mail">${e(r.email || '—')}</td><td data-label="Asked">${Time(r.created_at)}</td>
            <td>${ActionForm({ action: `${HERE}/${r.id}/approve`, label: 'Approve', variant: 'primary', disabled: full ? ' disabled title="Raise the limit first"' : '' })}
            ${ActionForm({ action: `${HERE}/${r.id}/reject`, label: 'Reject', confirm: 'Reject and delete this request?' })}</td></tr>`;
    const waitingCard = waiting.length ? `<section class="team-card"><h2>Waiting for approval (${waiting.length})</h2><div class="admin-table-wrap"><table class="admin-table team-inbox-table"><caption class="admin-sr-only">Staff waiting for approval</caption><thead><tr><th scope="col">Name</th><th scope="col">Username</th><th scope="col">E-mail</th><th scope="col">Asked</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>
        ${waiting.map(waitingRow).join('')}</tbody></table></div>
            ${full ? '<p><small>The team is full. Raise the limit above to approve more people.</small></p>' : ''}</section>` : '';

    const addCard = `<section class="team-card"><h2>Add a staff member</h2><form method="POST" action="${HERE}" class="admin-form">
            <label>Username<input name="username" required pattern="[A-Za-z0-9._\\-]{3,40}" maxlength="40"></label>
            <label>Display name<input name="displayName" required maxlength="60"></label>
            <label>E-mail (optional)<input name="email" type="email" maxlength="200"></label>
            <label>Temporary password (10+ characters)<div class="team-password-control"><input id="newSupportStaffPassword" name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="newSupportStaffPassword" aria-label="Show password" aria-pressed="false">Show</button></div></label>
            <button class="admin-button" type="submit">Create support account</button></form><p><small>They must choose their own password at first sign-in. Accounts created here have the support role only. People can also ask for an account themselves at <a href="/team/support/signup">/team/support/signup</a>.</small></p></section>`;

    const memberState = r => r.removed_at ? 'removed' : (r.blocked_permanent || (r.blocked_until && Date.parse(r.blocked_until) > Date.now())) ? 'blocked' : r.active ? 'active' : 'disabled';
    const memberAction = r => {
        const state = memberState(r);
        if (r.role === 'admin') return '<small>Admin — manage in the admin panel</small>';
        let primary = '';
        if (state === 'removed') {
            primary = ActionForm({ action: `${HERE}/${r.id}/restore`, label: 'Reset & restore', confirm: 'Restore and enable this support account?' });
        } else if (state === 'blocked') {
            primary = ActionForm({ action: `${HERE}/${r.id}/unblock`, label: 'Unblock', confirm: 'Unblock this support account?' });
        } else {
            const toggle = ActionForm({ action: `${HERE}/${r.id}/${state === 'active' ? 'disable' : 'enable'}`, label: state === 'active' ? 'Disable' : 'Enable', confirm: state === 'active' ? 'Disable this account? Assigned chats will become unassigned and the user will be signed out.' : '' });
            if (state === 'disabled') primary = toggle;
            else primary = `${toggle}
                <form method="POST" action="${HERE}/${r.id}/block" class="inline">
                    <select name="blockFor" aria-label="Block duration"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanent</option></select>
                    <button class="admin-button secondary" type="submit">Block</button>
                </form>
                ${ActionForm({ action: `${HERE}/${r.id}/remove`, label: 'Remove', confirm: 'Remove this staff account? Assigned chats will become unassigned.' })}`;
        }
        return `<div class="team-staff-actions">
            <div class="team-staff-primary-actions">${primary}</div>
            <details class="team-staff-tools">
                <summary>Account security <span> · Password reset and permanent deletion</span></summary>
                <div class="team-staff-security-grid">
                    <form method="POST" action="${HERE}/${r.id}/password" class="admin-form">
                        <label>Set a temporary password <div class="team-password-control"><input id="staffPassword-${r.id}" type="password" name="password" minlength="10" maxlength="200" required autocomplete="new-password"><button class="team-password-toggle" type="button" data-password-toggle="staffPassword-${r.id}" aria-label="Show password" aria-pressed="false">Show</button></div></label>
                        <p class="team-staff-help">They must change this password at their next sign-in.</p>
                        <button class="admin-button secondary" type="submit">Reset password</button>
                    </form>
                    <form method="POST" action="${HERE}/${r.id}/erase" class="admin-form team-staff-erase-form">
                        <label>Permanent account deletion <input name="confirmErase" placeholder="Type ERASE to confirm" pattern="ERASE" required autocomplete="off"></label>
                        <p class="team-staff-help">This action cannot be undone.</p>
                        <button class="admin-button danger" type="submit">Erase account permanently</button>
                    </form>
                </div>
            </details>
        </div>`;
    };
    const memberRow = r => `<tr><td>${e(r.display_name)}</td><td>${e(r.username)}</td><td>${e(r.role)}</td><td>${r.last_login_at ? agoText(r.last_login_at) : 'never'}</td><td>${memberState(r)}</td>
            <td>${memberAction(r)}</td></tr>`;
    const membersTable = `${members.length ? '' : '<p class="team-empty">No support staff yet. Add the first one above.</p>'}
        <div class="admin-table-wrap"${members.length ? '' : ' hidden'}><table class="admin-table"><caption class="admin-sr-only">Support staff</caption><thead><tr><th scope="col">Name</th><th scope="col">Username</th><th scope="col">Role</th><th scope="col">Last sign-in</th><th scope="col">State</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>
        ${members.map(memberRow).join('')}</tbody></table></div>`;

    const body = `<div class="team-staff-page">${Eyebrow('Admin')}<h1>Support staff</h1><p class="team-staff-intro">Manage team capacity, add members and control account access.</p>${Flash(req)}<div class="team-staff-overview">${limitCard}</div>${waitingCard}<div class="team-staff-add">${addCard}</div><section class="team-card team-staff-directory"><div class="team-staff-section-heading"><div><h2>Team members</h2><p>Review account status and manage staff access.</p></div><span class="team-staff-count">${members.length} member${members.length === 1 ? '' : 's'}</span></div>${membersTable}</section></div>`;
    res.send(Page({ title: 'Staff', staff, active: 'staff', body }));
}
