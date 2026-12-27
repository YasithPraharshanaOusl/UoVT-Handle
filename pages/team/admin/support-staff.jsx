// /team/admin/support-staff: CTL-06 — Support team managed inside the admin panel.
// Actions: limit | approve | reject | create | disable | enable | block | unblock | remove | reset | password | erase
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { resolvePersonState, validateEraseConfirmation } from '../../../lib/people-state.js';
import { listActionBar } from '../../../lib/list-toolbar.js';
import { pageHeader } from '../../../lib/admin-sections.js';
import { toCsv } from '../../../api/helpers.js';

const HERE = '/team/admin/support-staff';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BLOCK_OPTIONS = [['1', '1 day'], ['7', '7 days'], ['30', '30 days'], ['permanent', 'Permanently']];

function parseId(raw) {
    return /^\d{1,12}$/.test(String(raw || '')) ? Number(raw) : 0;
}

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'support.staff.manage')) return res.redirect(302, '/team/admin/login');
    const support = req.app.locals.supportStore;
    if (!support) {
        return res.status(503).send(adminErrorPage({
            active: 'staff',
            requestId: req.id,
            message: 'The support store is not connected on this site.'
        }));
    }

    try {
        await store.initialize();
        if (req.method === 'GET' && req.query?.export === 'csv') {
            const staffRows = await support.listStaff();
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="support-team.csv"');
            res.setHeader('Cache-Control', 'no-store');
            const columns = ['id', 'username', 'display_name', 'email', 'role', 'approval', 'active', 'blocked_permanent', 'blocked_until', 'removed_at'];
            return res.send('\uFEFF' + toCsv(
                columns,
                staffRows.map(r => ({
                    id: r.id, username: r.username, display_name: r.display_name, email: r.email || '', role: r.role, approval: r.approval,
                    active: r.active, blocked_permanent: Boolean(r.blocked_permanent), blocked_until: r.blocked_until || '', removed_at: r.removed_at || ''
                }))
            ));
        }
        const actor = (await adminUsername(store)) || 'admin';
        const slotInfo = async () => {
            const [settings, counts] = await Promise.all([support.getSettings(), support.countStaff()]);
            return { limit: settings.staffLimit, used: counts.active, pending: counts.pending, free: settings.staffLimit - counts.active };
        };

        let flashMsg = typeof req.query?.ok === 'string' ? req.query.ok.slice(0, 200) : '';
        let flashType = flashMsg ? 'success' : '';
        if (typeof req.query?.err === 'string' && req.query.err) {
            flashMsg = req.query.err.slice(0, 200);
            flashType = 'error';
        }
        const go = (msg, type = 'success') => {
            const action = req.body?.action;
            const section = action === 'create' ? 'add-member' : ['approve', 'reject'].includes(action) ? 'approvals' : ['limit', 'settings', 'set-limit'].includes(action) ? 'settings' : 'manage';
            return res.redirect(303, `${HERE}?${type === 'error' ? 'err' : 'ok'}=${encodeURIComponent(msg)}#support-${section}`);
        };

        if (req.method === 'POST') {
            const b = req.body || {};
            const action = typeof b.action === 'string' ? b.action : '';
            const id = parseId(b.id);

            if (action === 'limit') {
                const n = Number(b.limit);
                if (!Number.isInteger(n) || n < 1 || n > 50) return go('Enter a whole number from 1 to 50.', 'error');
                await support.saveSettings({ staffLimit: n }, actor);
                await store.recordSecurityEvent({ eventType: 'support_staff_limit_changed', actor, detail: `Support account limit set to ${n}.` });
                return go(`Limit saved: ${n} support accounts.`);
            }
            if (action === 'create') {
                const username = String(b.username ?? '').trim();
                const displayName = String(b.displayName ?? '').trim();
                const password = String(b.password ?? '');
                const email = String(b.email ?? '').trim();
                if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || !displayName || password.length < 10) {
                    return go('Check the username, display name and temporary password (10+ characters).', 'error');
                }
                if (email && !EMAIL_PATTERN.test(email)) return go('That e-mail address looks wrong.', 'error');
                if (username.toLowerCase() === actor.toLowerCase()) return go('That username is reserved.', 'error');
                if ((await slotInfo()).free <= 0) return go('The support team is full. Raise the limit first.', 'error');
                const created = await support.createStaff({ username, displayName: displayName.slice(0, 60), email: email || null, role: 'support', password }, actor);
                if (!created) return go('That username is already taken.', 'error');
                await store.recordSecurityEvent({ eventType: 'staff_created', actor, subject: username, detail: 'Support staff account created from admin panel.' });
                return go(`Support account ${username} created.`);
            }
            if (action === 'erase-removed') {
                if (!validateEraseConfirmation(b.confirmation, 'DELETE ALL')) {
                    return go('Type DELETE ALL to erase removed support accounts.', 'error');
                }
                const allStaff = await support.listStaff();
                let count = 0;
                for (const item of allStaff.filter(r => r.removed_at)) {
                    const r = await support.eraseStaff(item.id, actor);
                    if (r.ok) count++;
                }
                await store.recordSecurityEvent({ eventType: 'staff_removed_erased_all', severity: 'warning', actor, detail: `Permanently erased ${count} removed support account(s).` });
                return go(`Erased ${count} removed support account(s).`);
            }
            if (!id) return go('Choose a valid staff account.', 'error');

            if (action === 'approve') {
                if ((await slotInfo()).free <= 0) return go('The support team is full. Raise the limit first.', 'error');
                const approved = await support.approveStaff(id);
                if (!approved) return go('That request was already handled.', 'error');
                await store.recordSecurityEvent({ eventType: 'staff_approved', actor, subject: approved.username, detail: 'Support account approved by admin.' });
                return go(`${approved.username} approved.`);
            }
            if (action === 'reject') {
                const rejected = await support.rejectStaff(id);
                if (!rejected) return go('That request was already handled.', 'error');
                await store.recordSecurityEvent({ eventType: 'staff_rejected', actor, subject: rejected.username, detail: 'Support account request declined.' });
                return go('Request declined and removed.');
            }
            if (action === 'disable' || action === 'enable') {
                const enable = action === 'enable';
                if (enable && (await slotInfo()).free <= 0) return go('The support team is full. Raise the limit first.', 'error');
                if (!enable) {
                    const resState = await support.setStaffState(id, { action: 'remove', reason: 'Disabled by admin' }, actor);
                    if (!resState || !resState.ok) return go(resState?.error || 'Could not disable that staff account.', 'error');
                } else {
                    const enabled = await support.setStaffActive(id, true, actor);
                    if (!enabled) return go('That account could not be enabled. It may be removed, blocked, or the team may be full; use Reset & restore or Unblock instead.', 'error');
                }
                await store.recordSecurityEvent({ eventType: `staff_${action}d`, actor, detail: `Support staff #${id} ${action}d.` });
                return go(enable ? 'Account enabled.' : 'Account disabled and signed out.');
            }
            if (action === 'block' || action === 'unblock' || action === 'remove' || action === 'reset') {
                const days = b.blockFor === 'permanent' ? null : (/^\d{1,4}$/.test(String(b.blockFor || '')) ? Number(b.blockFor) : 7);
                if (action === 'unblock' || action === 'reset') {
                    if ((await slotInfo()).free <= 0) return go('The support team is full. Raise the limit first.', 'error');
                }
                const resState = await support.setStaffState(id, { action, days, reason: b.reason }, actor);
                if (!resState || !resState.ok) return go(resState?.error || 'Could not update that staff account.', 'error');
                await store.recordSecurityEvent({
                    eventType: `staff_${action}`,
                    actor,
                    subject: resState.username,
                    detail: `Admin ${action} support member ${resState.username}.`
                });
                const labels = {
                    block: `${resState.username} blocked and signed out.`,
                    unblock: `${resState.username} unblocked.`,
                    remove: `${resState.username} removed from the active team (data kept and restorable).`,
                    reset: `${resState.username} restored and active.`
                };
                return go(labels[action] || 'Updated.');
            }
            if (action === 'password') {
                const pw = String(b.password ?? '');
                if (pw.length < 10 || pw.length > 200) return go('Temporary password must be 10 to 200 characters.', 'error');
                if (!await support.setStaffPassword(id, pw, true)) return go('Staff member not found.', 'error');
                await store.recordSecurityEvent({ eventType: 'staff_password_reset', actor, detail: `Admin reset password for support staff #${id}.` });
                return go('Temporary password updated. They must change it on next sign-in.');
            }
            if (action === 'erase') {
                if (!validateEraseConfirmation(b.confirmErase, 'ERASE')) {
                    return go('Type ERASE to permanently delete that support account.', 'error');
                }
                const erased = await support.eraseStaff(id, actor);
                if (!erased.ok) return go(erased.error || 'Staff member could not be erased.', 'error');
                await store.recordSecurityEvent({ eventType: 'staff_erased', severity: 'warning', actor, subject: erased.username, detail: `Admin permanently erased support account ${erased.username}.` });
                return go(`${erased.username} permanently erased.`);
            }
            return go('Unknown action.', 'error');
        }

        const [rows, slots, workload] = await Promise.all([
            support.listStaff(), slotInfo(),
            typeof support.getStats === 'function' ? Promise.resolve().then(() => support.getStats()).catch(() => null) : null
        ]);
        const waiting = rows.filter(r => r.approval === 'pending');
        const activeList = rows.filter(r => r.approval !== 'pending' && !r.removed_at);
        const removedList = rows.filter(r => r.approval !== 'pending' && Boolean(r.removed_at));
        const full = slots.free <= 0;
        const blockedCount = activeList.filter(r => ['blocked_until', 'blocked_permanent'].includes(resolvePersonState(r).state)).length;
        const disabledCount = activeList.filter(r => resolvePersonState(r).state === 'disabled').length;

        const renderMember = r => {
            const st = resolvePersonState(r);
            const isBlocked = st.state === 'blocked_until' || st.state === 'blocked_permanent';
            const badgeCls = st.active ? 'is-active' : (isBlocked || st.state === 'removed') ? 'is-inactive' : 'is-warning';
            const drawerId = "support-member-" + Number(r.id);
            return `<article class="admin-management-card p1-member-row">
                <div class="admin-section-heading">
                    <div><h3>${e(r.display_name)} <small>(@${e(r.username)})</small></h3>
                    <p class="admin-helper-text">${e(r.role)} ${r.email ? '· ' + e(r.email) : ''} ${r.state_reason ? '· Reason: ' + e(r.state_reason) : ''}</p></div>
                    <span class="admin-status ${badgeCls}">${e(st.label)}</span>
                </div>
                <button class="admin-secondary-button" type="button" data-drawer-open="${drawerId}">Manage</button></article>
                <div class="am-drawer-backdrop" data-drawer-backdrop="${drawerId}" hidden></div>
                <div class="am-drawer" id="${drawerId}" role="dialog" aria-modal="true" aria-label="Manage ${e(r.display_name)}" hidden><header class="am-drawer-head"><h2>${e(r.display_name)}</h2><button type="button" class="admin-secondary-button" data-drawer-close aria-label="Close panel">Close</button></header><div class="am-drawer-body"><div class="admin-toolbar-actions">
                    ${st.state === 'removed' || isBlocked
                        ? `<form method="POST" action="${HERE}"><input type="hidden" name="action" value="${st.state === 'removed' ? 'reset' : 'unblock'}"><input type="hidden" name="id" value="${r.id}"><button class="admin-button" type="submit">${st.state === 'removed' ? 'Reset &amp; restore' : 'Unblock'}</button></form>`
                        : `${st.state === 'disabled' ? '' : `<form method="POST" action="${HERE}" class="admin-inline-form">
                                <input type="hidden" name="action" value="block"><input type="hidden" name="id" value="${r.id}">
                                <select name="blockFor" aria-label="Block duration">${BLOCK_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
                                <input name="reason" maxlength="200" placeholder="Reason (optional)" aria-label="Block reason">
                                <button class="admin-secondary-button" type="submit">Block</button>
                           </form>`}
                           <form method="POST" action="${HERE}"><input type="hidden" name="action" value="remove"><input type="hidden" name="id" value="${r.id}"><button class="admin-secondary-button" type="submit" data-confirm="Remove this support account? Its data will be retained for restoration.">Remove</button></form>`}
                </div>
                <details class="admin-fold"><summary>Password &amp; permanent erase</summary>
                    <div class="admin-fold-body">
                        <form method="POST" action="${HERE}" class="admin-inline-form">
                            <input type="hidden" name="action" value="password"><input type="hidden" name="id" value="${r.id}">
                            <label>New temporary password <input type="password" name="password" minlength="10" maxlength="200" required></label>
                            <button class="admin-secondary-button" type="submit">Reset password</button>
                        </form>
                        <form method="POST" action="${HERE}" class="admin-inline-form">
                            <input type="hidden" name="action" value="erase"><input type="hidden" name="id" value="${r.id}">
                            <label>Type ERASE to delete forever <input name="confirmErase" placeholder="ERASE" required></label>
                            <button class="admin-danger-button" type="submit">Erase forever</button>
                        </form>
                    </div>
                </details>
            </div><footer class="am-drawer-foot"><button type="button" class="admin-secondary-button" data-drawer-close>Close</button></footer></div>`;
        };

        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support team')}<link href="/css/admin-support-staff.css" rel="stylesheet"><script src="/js/support-staff-section-nav.js" defer></script></head><body>${adminTopbar('staff')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-support-staff-page">
        <div id="supportStaffPageTop">
            ${pageHeader({ eyebrow: 'People', title: 'Support team', intro: 'Manage support accounts, review requests and control team access from one place.' })}
        </div>

        <nav class="am-tabs admin-support-tabs" aria-label="Support team sections" data-section-nav>
            <a class="am-tab" href="#support-summary" aria-current="page"><span>Summary</span></a>
            <a class="am-tab" href="#support-add-member"><span>Add member</span></a>
            <a class="am-tab" href="#support-approvals"><span>Approval</span><span class="am-tab-count">${waiting.length}</span></a>
            <a class="am-tab" href="#support-manage"><span>Manage</span><span class="am-tab-count">${activeList.length + removedList.length}</span></a>
            <a class="am-tab" href="#support-settings"><span>Settings</span></a>
        </nav>

        ${flashMsg ? `<div class="admin-alert ${flashType}" role="${flashType === 'error' ? 'alert' : 'status'}">${e(flashMsg)}</div>` : ''}

        <div data-section-views>
        <section class="admin-support-section" data-staff-view id="support-summary" aria-labelledby="supportSummaryTitle">
            <div class="admin-support-section-heading">
                <div><h2 id="supportSummaryTitle">Team summary</h2><p>Current support team status at a glance.</p></div>
                <span class="admin-support-section-meta">${slots.used} of ${slots.limit} active accounts</span>
            </div>
            <div class="am-grid hnd-stats" aria-label="Support team summary">
                <div class="am-stat${full ? ' is-warn' : ''}"><strong>${slots.used} / ${slots.limit}</strong><span>Active support accounts</span><small>${full ? 'The team is full. Raise the limit to add more.' : `${slots.free} place${slots.free === 1 ? '' : 's'} free`}</small></div>
                <div class="am-stat${waiting.length ? ' is-warn' : ''}"><strong>${waiting.length}</strong><span>Waiting for approval</span><small>${waiting.length ? 'Requests need your review' : 'Nobody is waiting'}</small></div>
                <div class="am-stat"><strong>${disabledCount}</strong><span>Disabled</span><small>Temporarily inactive accounts</small></div>
                <div class="am-stat"><strong>${blockedCount}</strong><span>Blocked</span><small>Access restricted</small></div>
                <div class="am-stat"><strong>${removedList.length}</strong><span>Removed</span><small>Data kept and can be restored</small></div>
            </div>
            <h3>Support workload</h3><p class="admin-helper-text">Current queue totals, not live staff presence. Refresh this page for updated counts.</p>
            ${workload ? `<div class="am-grid hnd-stats" aria-label="Support workload">
                ${[['Active conversations','active'],['Waiting for staff','waiting'],['Unassigned','unassigned'],['Escalated','escalated'],['Closed in 7 days','closed_7d']].map(([label,key]) => `<div class="am-stat"><strong>${Number.isFinite(Number(workload[key])) && workload[key] != null ? Number(workload[key]) : '—'}</strong><span>${label}</span></div>`).join('')}
            </div>` : '<p class="admin-helper-text">Workload totals unavailable.</p>'}
        </section>

        <section class="admin-support-section" data-staff-view id="support-add-member" aria-labelledby="supportAddTitle">
            <div class="admin-management-card admin-support-panel">
                <div class="admin-support-section-heading">
                    <div><h2 id="supportAddTitle">Add a support member</h2><p>Create a support-only account directly. New members receive the support role, not admin access.</p></div>
                    <span class="admin-support-section-icon" aria-hidden="true">＋</span>
                </div>
                <form method="POST" action="${HERE}" class="admin-form admin-support-create-form">
                    <input type="hidden" name="action" value="create">
                    <label>Username<input name="username" required pattern="(?:[A-Za-z0-9._]|-){3,40}" maxlength="40" autocomplete="off" placeholder="e.g. kasun.perera"></label>
                    <label>Display name<input name="displayName" required maxlength="60" autocomplete="name" placeholder="Full name"></label>
                    <label>E-mail address <span class="admin-support-optional">Optional</span><input name="email" type="email" maxlength="200" autocomplete="email" placeholder="name@example.com"></label>
                    <label>Temporary password <span class="admin-support-optional">At least 10 characters</span><input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password" placeholder="Set an initial password"></label>
                    <div class="admin-support-form-footer">
                        <p>The staff member will be asked to choose their own password at first sign-in.</p>
                        <button class="admin-button" type="submit"${full ? ' disabled' : ''}>Create support account <span aria-hidden="true">→</span></button>
                    </div>
                </form>
                ${full ? '<p class="admin-support-limit-warning" role="status">The team is at capacity. Increase the account limit under Settings before creating another member.</p>' : ''}
            </div>
        </section>

        <section class="admin-support-section" data-staff-view id="support-approvals" aria-labelledby="supportApprovalsTitle">
            <div class="admin-management-card admin-support-panel">
                <div class="admin-support-section-heading">
                    <div><h2 id="supportApprovalsTitle">Approval requests</h2><p>Review people who requested a support account.</p></div>
                    <span class="admin-support-section-meta">Waiting for approval (${waiting.length})</span>
                </div>
                ${waiting.length ? `<div class="admin-support-approval-list">
                    ${waiting.map(r => `<article class="admin-support-approval-row">
                        <div class="admin-support-person-avatar" aria-hidden="true">${e(String(r.display_name || r.username || '?').trim().charAt(0).toUpperCase())}</div>
                        <div class="admin-support-approval-person">
                            <strong>${e(r.display_name)}</strong><span>@${e(r.username)}</span>
                            <small>${e(r.email || 'No e-mail address provided')}</small><small class="admin-support-submitted">Submitted ${e(r.created_at ? new Date(r.created_at).toLocaleString() : 'Date unavailable')}</small>
                        </div>
                        <div class="admin-toolbar-actions">
                            <form method="POST" action="${HERE}"><input type="hidden" name="action" value="approve"><input type="hidden" name="id" value="${r.id}"><button class="admin-button" type="submit"${full ? ' disabled title="Raise the account limit first"' : ''}>Approve</button></form>
                            <form method="POST" action="${HERE}"><input type="hidden" name="action" value="reject"><input type="hidden" name="id" value="${r.id}"><button class="admin-danger-button" type="submit">Reject</button></form>
                        </div>
                    </article>`).join('')}
                </div>${full ? '<p class="admin-support-limit-warning">The team is full. Raise the account limit before approving another member.</p>' : ''}`
                : `<div class="admin-empty-state admin-support-empty" role="status"><span aria-hidden="true">✓</span><strong>No pending approval requests</strong><p>New support account requests will appear here when someone signs up.</p></div>`}
            </div>
        </section>

        <section class="admin-support-section" data-staff-view id="support-manage" aria-labelledby="supportManageTitle">
            <div class="admin-support-section-heading admin-support-manage-heading">
                <div><h2 id="supportManageTitle">Manage team members</h2><p>Control account access, restore removed members and manage account security.</p></div>
                <span class="admin-support-section-meta">Support accounts (${activeList.length})</span>
            </div>
            ${listActionBar({
                download: { href: `${HERE}?export=csv`, label: 'Download CSV' },
                deleteAll: removedList.length ? { action: HERE, hiddenFields: { action: 'erase-removed' }, confirmWord: 'DELETE ALL', label: 'Erase all removed' } : null
            })}
            <div class="admin-support-account-list">
                ${activeList.length ? activeList.map(renderMember).join('') : '<div class="admin-empty-state">No active support accounts yet. Use Add member to create the first account.</div>'}
            </div>
            ${removedList.length ? `<details class="admin-fold admin-support-removed"><summary>Removed support accounts (${removedList.length})</summary><div class="admin-fold-body">${removedList.map(renderMember).join('')}</div></details>` : ''}
        </section>

        <section class="admin-support-section" data-staff-view id="support-settings" aria-labelledby="supportSettingsTitle">
            <div class="admin-management-card admin-support-panel">
                <div class="admin-support-section-heading">
                    <div><h2 id="supportSettingsTitle">Team settings</h2><p>Set the maximum number of active support accounts.</p></div>
                    <span class="admin-support-section-icon" aria-hidden="true">⚙</span>
                </div>
                <div class="admin-support-capacity-overview">
                    <div><span>Current capacity</span><strong>${slots.used} of ${slots.limit}</strong></div>
                    <span class="admin-support-capacity-track" role="progressbar" aria-label="Active support account usage" aria-valuemin="0" aria-valuemax="${slots.limit}" aria-valuenow="${slots.used}"><span style="width:${Math.min(100, Math.round((slots.used / Math.max(1, slots.limit)) * 100))}%"></span></span>
                    <small>${slots.free} available slot${slots.free === 1 ? '' : 's'}${slots.pending ? ` · ${slots.pending} requests waiting` : ''}. Only active accounts count toward this limit; lowering it does not remove existing accounts.</small>
                </div>
                <form method="POST" action="${HERE}" class="admin-inline-form admin-support-limit-form">
                    <input type="hidden" name="action" value="limit">
                    <label>Maximum active accounts <span class="admin-support-optional">Choose a value from 1 to 50</span><input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
                    <button class="admin-button" type="submit">Save account limit</button>
                </form>
            </div>
        </section>

    </div>
    </main></body></html>`);
    } catch (error) {
        console.error('Admin support staff error:', error);
        return res.status(500).send(adminErrorPage({ active: 'staff', requestId: req.id, message: 'Support team management is unavailable right now.' }));
    }
}
