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
        const go = (msg, type = 'success') => res.redirect(303, `${HERE}?${type === 'error' ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);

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

        const [rows, slots] = await Promise.all([support.listStaff(), slotInfo()]);
        const waiting = rows.filter(r => r.approval === 'pending');
        const activeList = rows.filter(r => r.approval !== 'pending' && !r.removed_at);
        const removedList = rows.filter(r => r.approval !== 'pending' && Boolean(r.removed_at));
        const full = slots.free <= 0;
        const blockedCount = activeList.filter(r => ['blocked_until', 'blocked_permanent'].includes(resolvePersonState(r).state)).length;

        const renderMember = r => {
            const st = resolvePersonState(r);
            const isBlocked = st.state === 'blocked_until' || st.state === 'blocked_permanent';
            const badgeCls = st.active ? 'is-active' : (isBlocked || st.state === 'removed') ? 'is-inactive' : 'is-warning';
            return `<article class="admin-management-card">
                <div class="admin-section-heading">
                    <div><h3>${e(r.display_name)} <small>(@${e(r.username)})</small></h3>
                    <p class="admin-helper-text">${e(r.role)} ${r.email ? '· ' + e(r.email) : ''} ${r.state_reason ? '· Reason: ' + e(r.state_reason) : ''}</p></div>
                    <span class="admin-status ${badgeCls}">${e(st.label)}</span>
                </div>
                <div class="admin-toolbar-actions">
                    ${st.state === 'removed' || isBlocked
                        ? `<form method="POST" action="${HERE}"><input type="hidden" name="action" value="${st.state === 'removed' ? 'reset' : 'unblock'}"><input type="hidden" name="id" value="${r.id}"><button class="admin-button" type="submit">${st.state === 'removed' ? 'Reset &amp; restore' : 'Unblock'}</button></form>`
                        : `${st.state === 'disabled' ? '' : `<form method="POST" action="${HERE}" class="admin-inline-form">
                                <input type="hidden" name="action" value="block"><input type="hidden" name="id" value="${r.id}">
                                <select name="blockFor" aria-label="Block duration">${BLOCK_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
                                <input name="reason" maxlength="200" placeholder="Reason (optional)" aria-label="Block reason">
                                <button class="admin-secondary-button" type="submit">Block</button>
                           </form>`}
                           <form method="POST" action="${HERE}"><input type="hidden" name="action" value="remove"><input type="hidden" name="id" value="${r.id}"><button class="admin-secondary-button" type="submit">Remove</button></form>`}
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
            </article>`;
        };

        return res.send(`<!doctype html><html lang="en"><head>${adminHead('Support team')}</head><body>${adminTopbar('staff')}
    <main id="admin-main" tabindex="-1" class="admin-container">
    ${pageHeader({ eyebrow: 'People', title: 'Support team', intro: 'Approve new support accounts, pause or block members, restore removed accounts, or erase accounts without leaving the admin panel.' })}
    <div class="am-grid hnd-stats" aria-label="Support team summary">
        <div class="am-stat${full ? ' is-warn' : ''}"><strong>${slots.used} / ${slots.limit}</strong><span>Active support accounts</span><small>${full ? 'The team is full. Raise the limit to add more.' : `${slots.free} place${slots.free === 1 ? '' : 's'} free`}</small></div>
        <div class="am-stat${waiting.length ? ' is-warn' : ''}"><strong>${waiting.length}</strong><span>Waiting for approval</span><small>${waiting.length ? 'Approve or decline below' : 'Nobody is waiting'}</small></div>
        <div class="am-stat"><strong>${blockedCount}</strong><span>Blocked</span><small>Signed out until unblocked</small></div>
        <div class="am-stat"><strong>${removedList.length}</strong><span>Removed</span><small>Data kept, can be restored</small></div>
    </div>
    ${listActionBar({
        add: { href: '#add-support-member', label: 'Add member' },
        download: { href: `${HERE}?export=csv`, label: 'Download CSV' },
        deleteAll: removedList.length ? { action: HERE, hiddenFields: { action: 'erase-removed' }, confirmWord: 'DELETE ALL', label: 'Erase all removed' } : null
    })}
    ${flashMsg ? `<div class="admin-alert ${flashType}" role="${flashType === 'error' ? 'alert' : 'status'}">${e(flashMsg)}</div>` : ''}
    <section class="admin-management-card">
        <h2>Capacity &amp; account limit</h2>
        <p><strong>${slots.used} of ${slots.limit}</strong> active support accounts${slots.pending ? ` · ${slots.pending} awaiting approval` : ''}.${full ? ' (Team full)' : ''}</p>
        <form method="POST" action="${HERE}" class="admin-inline-form">
            <input type="hidden" name="action" value="limit">
            <label>Max active accounts (1–50)<input type="number" name="limit" min="1" max="50" value="${slots.limit}" required></label>
            <button class="admin-button" type="submit">Save limit</button>
        </form>
    </section>
    ${waiting.length ? `<section class="admin-management-card"><h2>Waiting for approval (${waiting.length})</h2>
        ${waiting.map(r => `<div class="admin-row-card"><div><strong>${e(r.display_name)}</strong> (@${e(r.username)}) ${r.email ? '· ' + e(r.email) : ''}</div>
            <div class="admin-toolbar-actions">
                <form method="POST" action="${HERE}"><input type="hidden" name="action" value="approve"><input type="hidden" name="id" value="${r.id}"><button class="admin-button" type="submit"${full ? ' disabled' : ''}>Approve</button></form>
                <form method="POST" action="${HERE}"><input type="hidden" name="action" value="reject"><input type="hidden" name="id" value="${r.id}"><button class="admin-danger-button" type="submit">Reject</button></form>
            </div></div>`).join('')}</section>` : ''}
    <details class="admin-fold" id="add-support-member"><summary>Add a support member directly</summary>
        <div class="admin-fold-body">
            <form method="POST" action="${HERE}" class="admin-form">
                <input type="hidden" name="action" value="create">
                <label>Username<input name="username" required pattern="[A-Za-z0-9._\\-]{3,40}" maxlength="40"></label>
                <label>Display name<input name="displayName" required maxlength="60"></label>
                <label>E-mail (optional)<input name="email" type="email" maxlength="200"></label>
                <label>Temporary password (10+ characters)<input name="password" type="password" required minlength="10" maxlength="200"></label>
                <button class="admin-button" type="submit"${full ? ' disabled' : ''}>Create support account</button>
            </form>
        </div>
    </details>
    <section><h2>Support accounts (${activeList.length})</h2>${activeList.length ? activeList.map(renderMember).join('') : '<p class="admin-helper-text">No support members yet.</p>'}</section>
    ${removedList.length ? `<details class="admin-fold"><summary>Removed support accounts (${removedList.length}) — data kept, restorable</summary><div class="admin-fold-body">${removedList.map(renderMember).join('')}</div></details>` : ''}
    </main></body></html>`);
    } catch (error) {
        console.error('Admin support staff error:', error);
        return res.status(500).send(adminErrorPage({ active: 'staff', requestId: req.id, message: 'Support team management is unavailable right now.' }));
    }
}
