// Students: search and filter a long list, open one student in a side panel, or select many and change them together.
// The rules live in lib/user-admin-store.js and lib/student-admin-actions.js; this file reads the form and draws the page.
import { IDENTITY_ACTION, runIdentityAction } from '../../../lib/student-identity-admin.js';
import { STUDENT_DETAILS_ACTION, STUDENT_BULK_ACTION, BLOCK_CHOICES, runStudentDetailsAction, runBulkStudentAction, runBlockAction } from '../../../lib/student-admin-actions.js';
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { icon } from '../../../lib/admin-ui.js';
import { pageHeader, sectionTabs, flash, drawer } from '../../../lib/admin-sections.js';
import { normalizeUsername } from '../../../lib/student-profile.js';
import { validateEraseConfirmation } from '../../../lib/people-state.js';
import { toCsv } from '../../../api/helpers.js';
import { STUDENT_EXPORT_COLUMNS, studentExportRows, studentExportName, studentExportDetail } from '../../../lib/student-export.js';
import { periodOptions, periodLabel } from '../../../lib/library-period.js';
import { termLabelOfProfile } from '../../../lib/term-structure.js';
import { maxStudentSemesterCount } from '../../../lib/study-period.js';

const SCOPES = [
    ['all', 'All accounts'], ['home', 'Home university'], ['other', 'Other universities'],
    ['locked', 'Locked'], ['blocked', 'Blocked'], ['removed', 'Removed'], ['appeals', 'Review requests'], ['approval-pending', 'Awaiting approval'], ['disabled', 'Disabled'], ['pending', 'Campus pending']
];
const PAGE_SIZES = [25, 50, 100];

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.students.manage')) return res.redirect(302, '/team/admin/login');
        if (!['GET', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
        await store.initialize();

        const filters = req.method === 'POST' ? req.body : req.query;
        const query = typeof filters?.q === 'string' ? filters.q.trim().slice(0, 100) : '';
        const requestedScope = SCOPES.some(([id]) => id === filters?.scope) ? filters.scope : 'all';
        const campusScope = ['home','other'].includes(filters?.campusScope) ? filters.campusScope : ['home','other'].includes(requestedScope) ? requestedScope : 'all';
        const scope = ['home','other'].includes(requestedScope) ? 'all' : requestedScope;
        const universityId = parsePositiveId(filters?.universityId);
        const departmentId = parsePositiveId(filters?.departmentId);
        const page = parsePage(filters?.page);
        const pageSize = PAGE_SIZES.includes(Number(filters?.pageSize)) ? Number(filters.pageSize) : 25;
        let message = typeof req.query.done === 'string' ? req.query.done.slice(0, 200) : '';
        let messageType = 'success';

        // Export CSV: the same filters as the list, every matching student (not only this page), written to the audit log.
        if (req.method === 'GET' && req.query.export === 'csv') {
            const everyone = await store.getAdminUsers({ query, scope, campusScope, universityId, departmentId });
            const rows = studentExportRows(everyone);
            await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'students_exported', actor: await adminUsername(store) || 'admin', detail: studentExportDetail(rows.length, { query, scope, campusScope, universityId, departmentId }) }));
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${studentExportName()}"`);
            res.setHeader('Cache-Control', 'no-store');
            return res.send('\uFEFF' + toCsv(STUDENT_EXPORT_COLUMNS, rows));
        }

        if (req.method === 'POST') {
            const actor = await adminUsername(req.app.locals.portalStore) || 'admin';
            const action = req.body?.action;
            if (action === STUDENT_BULK_ACTION) {
                // "Select all N matching" resolves the names here, from the same filters the page was showing.
                if (req.body?.selectMatching === '1') {
                    const everyone = await store.getAdminUsers({ query, scope, campusScope, universityId, departmentId });
                    req.body.usernames = everyone.map(user => user.username);
                }
                ({ message, messageType } = await runBulkStudentAction(store, req.body, actor, { clearBlockCache: () => req.app.locals.security?.clearBlockCache?.() }));
            } else if (action === 'unblock-email') {
                const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 254) : '';
                if (email && await store.unblockEmail(email)) message = email + ' can be used to open an account again.';
                else { message = 'That e-mail address is not on the blocked list.'; messageType = 'error'; }
            } else if (action === STUDENT_DETAILS_ACTION) {
                ({ message, messageType } = await runStudentDetailsAction(store, req.app.locals.supportStore, req.body, actor));
            } else {
                const username = normalizeUsername(req.body?.username);
                if (!username || !['toggle-account', 'delete-account', 'erase-account', 'remove-account', 'reset-account', 'block-chat', 'unblock-chat', 'approve-account', 'block-account', 'unblock-account', 'appeal-approve', 'appeal-decline', IDENTITY_ACTION].includes(action)) {
                    message = 'The requested user action is invalid.';
                    messageType = 'error';
                } else if (action === 'block-account' || action === 'unblock-account' || action === 'appeal-approve' || action === 'appeal-decline') {
                    ({ message, messageType } = await runBlockAction(store, req.body, actor));
                } else if (action === IDENTITY_ACTION) {
                    ({ message, messageType } = await runIdentityAction(store, req.app.locals.supportStore, req.body, actor));
                } else if (action === 'block-chat' && store.blockStudentChat) {
                    const days = req.body?.blockFor === 'permanent' ? null : (/^\d{1,4}$/.test(String(req.body?.blockFor || '')) ? Number(req.body.blockFor) : 7);
                    const chatRes = await store.blockStudentChat(username, { days, reason: req.body?.blockReason }, actor);
                    if (chatRes.ok) {
                        await store.recordSecurityEvent({ eventType: 'student_chat_blocked', actor, subject: username, detail: `Blocked support chat for ${username}.` });
                        message = `${username}'s support chat access is blocked.`;
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (action === 'unblock-chat' && store.unblockStudentChat) {
                    if (await store.unblockStudentChat(username)) {
                        await store.recordSecurityEvent({ eventType: 'student_chat_unblocked', actor, subject: username, detail: `Unblocked support chat for ${username}.` });
                        message = `${username} can use support chat again.`;
                    } else { message = 'That student has no active support chat block.'; messageType = 'error'; }
                } else if (action === 'remove-account' && store.removeUserSoft) {
                    if (await store.removeUserSoft(username, req.body?.reason, actor)) {
                        await store.recordSecurityEvent({ eventType: 'student_removed', actor, subject: username, detail: `Removed student ${username} (restorable).` });
                        message = `${username} has been removed (account data kept and can be restored from Removed).`;
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (action === 'reset-account' && store.resetUserState) {
                    if (await store.resetUserState(username)) {
                        await store.recordSecurityEvent({ eventType: 'student_restored', actor, subject: username, detail: `Restored and reset blocks/locks for ${username}.` });
                        message = `${username} has been restored and is active again.`;
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (action === 'erase-account') {
                    if (!validateEraseConfirmation(req.body?.confirmErase, username)) {
                        message = `Type ERASE (or ${username}) to erase this account permanently.`; messageType = 'error';
                    } else if (await store.deleteUser(username)) {
                        await store.recordSecurityEvent({ eventType: 'student_erased', severity: 'warning', actor, subject: username, detail: `Admin permanently erased student ${username}.` });
                        message = `${username} and all their student data have been permanently erased.`;
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (action === 'approve-account') {
                    const result = await store.approveUserAccount(username, actor, { unblockDevice: req.body?.unblockDevice === 'true' });
                    if (result.deviceUnblocked) req.app.locals.security.clearBlockCache();
                    if (result.approved) {
                        message = username + ' is approved and can sign in again' + (result.deviceUnblocked ? ', and the device that locked it was unblocked.' : '.');
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (action === 'toggle-account') {
                    const active = req.body?.active === 'true';
                    if (req.body?.active !== 'true' && req.body?.active !== 'false') {
                        message = 'The account status is invalid.'; messageType = 'error';
                    } else if (await store.setUserAccountActive(username, active)) {
                        message = active ? username + ' can sign in again.' : username + ' has been disabled and their active student sessions have been revoked.';
                    } else { message = 'That student account could not be found.'; messageType = 'error'; }
                } else if (await store.deleteUser(username)) {
                    message = username + ' and their student sessions have been permanently deleted.';
                } else { message = 'That student account could not be found.'; messageType = 'error'; }
            }
        }

        const [userData, universities, departments, blockedEmails, appealCount] = await Promise.all([
            store.getAdminUsers({ query, scope, campusScope, universityId, departmentId, page, pageSize, paged: true }),
            store.getUniversities(),
            store.getDepartments(),
            store.listOrphanBlockedEmails ? store.listOrphanBlockedEmails() : [],
            store.countPendingAppeals ? store.countPendingAppeals() : 0
        ]);
        const users = Array.isArray(userData) ? userData : (userData.users || []);
        const total = typeof userData.total === 'number' ? userData.total : users.length;
        const pageCount = typeof userData.pageCount === 'number' ? userData.pageCount : Math.max(1, Math.ceil(total / pageSize));
        const effectivePage = typeof userData.page === 'number' ? userData.page : page;

        return res.send(renderUsersPage(users, universities, departments, {
            query, scope, campusScope, universityId, departmentId, page: effectivePage, pageSize, total, pageCount, message, messageType, blockedEmails, appealCount
        }));
    } catch (error) {
        console.error('Admin user management error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'users', requestId: req.id, message: 'User management is unavailable. Please try again later.' }));
    }
}

const fmtDate = value => value ? new Date(value).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const appealNote = user => [user.block_reason, user.appeal_message ? 'Asked for a review' : ''].filter(Boolean).join(' · ');

function statusOf(user) {
    if (user.removed_at) return { cls: 'is-bad', text: 'Removed', note: user.removed_reason || 'Hidden from students; can be restored' };
    if (user.account_locked) return { cls: 'is-bad', text: 'Locked', note: `${user.lock_reason || 'Too many failed logins'}${user.locked_device_ref ? ' · device ' + user.locked_device_ref : ''}` };
    if (user.account_approved === false) return { cls: 'is-warn', text: 'Awaiting approval', note: '' };
    if (user.account_active === false && user.blocked_permanent) return { cls: 'is-bad', text: 'Blocked permanently', note: appealNote(user) };
    if (user.account_active === false && user.blocked_until) return { cls: 'is-bad', text: 'Blocked until ' + fmtDate(user.blocked_until), note: appealNote(user) };
    if (user.account_active === false) return { cls: '', text: 'Disabled', note: '' };
    return { cls: 'is-ok', text: 'Active', note: '' };
}

function departmentOptions(departments, selectedId, { keep = '' } = {}) {
    const usable = departments.filter(d => d.active && d.faculty_active && d.university_active);
    const byUniversity = new Map();
    for (const d of usable) {
        if (!byUniversity.has(d.university)) byUniversity.set(d.university, []);
        byUniversity.get(d.university).push(d);
    }
    const groups = [...byUniversity.entries()].map(([name, list]) =>
        `<optgroup label="${escapeHtml(name)}">${list.map(d => `<option value="${escapeHtml(String(d.id))}"${Number(selectedId) === Number(d.id) ? ' selected' : ''}>${escapeHtml(d.faculty)} › ${escapeHtml(d.name)}</option>`).join('')}</optgroup>`).join('');
    return `${keep ? `<option value="">${escapeHtml(keep)}</option>` : ''}${groups}`;
}

function hiddenFilters(filters) {
    return `<input type="hidden" name="q" value="${escapeHtml(filters.query)}">
        <input type="hidden" name="scope" value="${escapeHtml(filters.scope)}"><input type="hidden" name="campusScope" value="${escapeHtml(filters.campusScope || "all")}">
        <input type="hidden" name="universityId" value="${escapeHtml(filters.universityId || '')}">
        <input type="hidden" name="departmentId" value="${escapeHtml(filters.departmentId || '')}">
        <input type="hidden" name="pageSize" value="${escapeHtml(String(filters.pageSize))}">
        <input type="hidden" name="page" value="${escapeHtml(String(filters.page || 1))}">`;
}

function renderUsersPage(users, universities, departments, filters) {
    const pageStart = filters.total ? (filters.page - 1) * filters.pageSize + 1 : 0;
    const pageEnd = Math.min(filters.page * filters.pageSize, filters.total);
    const link = (patch = {}) => {
        const params = new URLSearchParams();
        const merged = { q: filters.query, scope: filters.scope, campusScope: filters.campusScope, universityId: filters.universityId, departmentId: filters.departmentId, pageSize: filters.pageSize, page: filters.page, ...patch };
        for (const [key, value] of Object.entries(merged)) {
            if (value === '' || value == null || (['scope','campusScope'].includes(key) && value === 'all') || (key === 'pageSize' && Number(value) === 25) || (key === 'page' && Number(value) === 1)) continue;
            params.set(key, String(value));
        }
        const text = params.toString();
        return '/team/admin/users' + (text ? '?' + text : '');
    };

    const universityOptions = universities.filter(u => u.active)
        .map(u => `<option value="${escapeHtml(String(u.id))}"${Number(filters.universityId) === Number(u.id) ? ' selected' : ''}>${escapeHtml(u.name)}</option>`).join('');
    const filterDepartments = departments.filter(d => d.active && d.faculty_active && d.university_active && (!filters.universityId || Number(d.university_id) === Number(filters.universityId)));

    const rows = users.map(user => {
        const status = statusOf(user);
        const where = user.organization_request_id
            ? 'Campus details awaiting approval'
            : [user.faculty, user.department].filter(Boolean).join(' · ');
        const fill = {
            _title: user.username, _subtitle: user.university || 'No university selected',
            username: user.username, newUsername: user.username, newEmail: user.university_email || '', indexNo: user.university_index_no || '',
            semester: user.current_semester ? String(user.current_semester) : '', newDepartmentId: '',
            periodTermLabel: termLabelOfProfile(user), periodCount: maxStudentSemesterCount(user),
            currentDepartment: [user.university, user.faculty, user.department].filter(Boolean).join(' › ') || 'Not set',
            isBlocked: Boolean(user.blocked_permanent || (user.account_active === false && user.blocked_until)),
            canBlock: !(user.blocked_permanent || (user.account_active === false && user.blocked_until)),
            canToggle: user.account_active === false && !user.blocked_permanent && !user.blocked_until,
            active: user.account_active === false ? 'true' : 'false',
            toggleLabel: user.account_active === false ? 'Enable account' : 'Disable account',
            hasAppeal: Boolean(user.appeal_message), appealText: user.appeal_message || '',
            isRemoved: Boolean(user.removed_at),
            canRemove: !user.removed_at,
            isChatBlocked: Boolean(user.chat_blocked_permanent || user.chat_blocked_until),
            canChatBlock: !(user.chat_blocked_permanent || user.chat_blocked_until),
            chatBlockText: user.chat_blocked_permanent ? 'Support chat blocked permanently' : user.chat_blocked_until ? 'Support chat blocked until ' + fmtDate(user.chat_blocked_until) : '',
            canApprove: Boolean(user.account_locked || user.account_approved === false),
            canUnblock: Boolean(user.account_locked && user.locked_device_blocked),
            statusText: status.text, statusNote: status.note, joined: fmtDate(user.created_at), lastSignIn: user.last_login_at ? fmtDate(user.last_login_at) : "Never signed in"
        };
        return `<tr data-user="${escapeHtml(user.username)}">
            <td class="am-check"><input type="checkbox" data-bulk-row value="${escapeHtml(user.username)}" aria-label="Select ${escapeHtml(user.username)}"></td>
            <td data-label="Student"><button type="button" class="am-name-link" data-drawer-open="student-drawer" data-fill="${escapeHtml(JSON.stringify(fill))}">${escapeHtml(user.username)}</button>
                <small>${escapeHtml(user.university_index_no || 'Index number not set')}</small></td>
            <td data-label="University"><span>${escapeHtml(user.university || 'Not selected')}</span><small>${escapeHtml(where)}</small></td>
            <td data-label="Study period">${user.current_semester ? escapeHtml(periodLabel(user.current_semester, termLabelOfProfile(user))) : '—'}</td>
            <td data-label="Status"><span class="am-pill ${status.cls}">${escapeHtml(status.text)}</span>${status.note ? `<small>${escapeHtml(status.note)}</small>` : ''}</td>
            <td data-label="Joined">${escapeHtml(fmtDate(user.created_at))}</td>
            <td class="am-actions-cell"><button type="button" class="admin-secondary-button" data-drawer-open="student-drawer" data-fill="${escapeHtml(JSON.stringify(fill))}">${icon('edit', 15)}<span>Edit</span></button></td>
        </tr>`;
    }).join('');

    const chips = SCOPES.slice(0, 3).map(([id, label]) => `<a class="am-chip-link" href="${escapeHtml(link({ campusScope: id, page: 1 }))}"${(filters.campusScope || 'all') === id ? ' aria-current="true"' : ''}>${escapeHtml(label)}${id === 'appeals' && filters.appealCount > 0 ? ` <b class="am-tab-count">${filters.appealCount > 99 ? '99+' : filters.appealCount}</b>` : ''}</a>`).join('');

    const editForm = `
        <form class="am-form" id="student-edit-form" method="POST" action="/team/admin/users">
            ${hiddenFilters(filters)}<input type="hidden" name="action" value="${STUDENT_DETAILS_ACTION}"><input type="hidden" name="username" value="">
            <p class="am-section-title">Account</p><p class="am-hint">Last sign-in: <span data-fill-text="lastSignIn"></span></p>
            <label>Username<input name="newUsername" maxlength="32" minlength="3" pattern="[A-Za-z0-9._\\-]{3,32}" required><small>Changing the username signs the student out. Passwords cannot be changed here.</small></label>
            <label>University e-mail<input name="newEmail" type="email" maxlength="254"></label>
            <p class="am-section-title">Study details</p>
            <div class="am-form-row">
                <label>Index number<input name="indexNo" maxlength="40"></label>
                <label>Current study period<select name="semester" data-period-select><option value="">Keep as it is</option>${periodOptions('', { common: false, termLabel: 'Period' })}</select></label>
            </div>
            <label>Move to another department<select name="newDepartmentId">${departmentOptions(departments, null, { keep: 'Keep current department' })}</select>
                <small>Now: <span data-fill-text="currentDepartment"></span>. The university and faculty follow the department.</small></label>
        </form>
        <div class="am-danger-zone" data-fill-show="canBlock" hidden>
            <h3>Block this student</h3>
            <p>Signs the student out and stops them signing in. Their e-mail address cannot be used to open a new account while the block lasts. A temporary block ends by itself.</p>
            <form method="POST" action="/team/admin/users" class="am-form" data-confirm="Block this student now? They are signed out at once.">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="block-account"><input type="hidden" name="username" value="">
                <label>For how long<select name="blockFor" data-toggle-by>${BLOCK_CHOICES.map(([value, label]) => `<option value="${value}"${value === '7' ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
                <label data-toggle-when="custom" hidden>Number of days<input name="blockDays" type="number" min="1" max="3650" inputmode="numeric" placeholder="e.g. 45"></label>
                <label>Reason (only admins see this)<input name="blockReason" maxlength="300" placeholder="Optional"></label>
                <button class="admin-danger-button" type="submit">${icon('eye-off', 15)}<span>Block student</span></button>
            </form>
        </div>
        <div class="am-note-block am-appeal" data-fill-show="hasAppeal" hidden>
            <h3>Asked for a review</h3>
            <p class="am-appeal-text" data-fill-text="appealText"></p>
            <div class="am-appeal-actions">
                <form method="POST" action="/team/admin/users" data-confirm="Approve this request? The block is lifted and the student can sign in again.">
                    ${hiddenFilters(filters)}<input type="hidden" name="action" value="appeal-approve"><input type="hidden" name="username" value="">
                    <button class="admin-button" type="submit">Approve and lift block</button></form>
                <form method="POST" action="/team/admin/users">
                    ${hiddenFilters(filters)}<input type="hidden" name="action" value="appeal-decline"><input type="hidden" name="username" value="">
                    <button class="admin-secondary-button" type="submit">Decline</button></form>
            </div>
        </div>
        <div class="am-danger-zone" data-fill-show="isBlocked" hidden>
            <h3>This student is blocked</h3>
            <p><span data-fill-text="statusText"></span>. <span data-fill-text="statusNote"></span></p>
            <p>Use <b>Remove block</b> below to let them back in.</p>
        </div>
        <div class="am-note-block" data-fill-show="canChatBlock" hidden>
            <h3>Support chat access (CTL-02)</h3>
            <p>Stop this student from using support chat without blocking their whole account.</p>
            <form method="POST" action="/team/admin/users" class="am-form">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="block-chat"><input type="hidden" name="username" value="">
                <label>Block chat for<select name="blockFor"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="permanent">Permanently</option></select></label>
                <label>Reason (optional)<input name="blockReason" maxlength="300" placeholder="Optional"></label>
                <button class="admin-secondary-button" type="submit">Block support chat</button>
            </form>
        </div>
        <div class="am-note-block" data-fill-show="isChatBlocked" hidden>
            <h3>Support chat blocked</h3>
            <p data-fill-text="chatBlockText"></p>
            <form method="POST" action="/team/admin/users">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="unblock-chat"><input type="hidden" name="username" value="">
                <button class="admin-secondary-button" type="submit">Unblock support chat</button>
            </form>
        </div>
        <div class="am-danger-zone" data-fill-show="canRemove" hidden>
            <h3>Remove student (restorable)</h3>
            <p>Hides the student from active lists and signs them out. Their data stays intact and can be restored from the Removed filter.</p>
            <form method="POST" action="/team/admin/users">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="remove-account"><input type="hidden" name="username" value="">
                <button class="admin-secondary-button" type="submit">Remove student</button>
            </form>
        </div>
        <div class="am-note-block" data-fill-show="isRemoved" hidden>
            <h3>Removed student</h3>
            <p>This student was removed. Restore them to active status and clear any blocks or locks.</p>
            <form method="POST" action="/team/admin/users">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="reset-account"><input type="hidden" name="username" value="">
                <button class="admin-button" type="submit">Reset &amp; restore account</button>
            </form>
        </div>
        <div class="am-danger-zone">
            <h3>Erase this student permanently</h3>
            <p>Deletes the account and signs the student out everywhere. This cannot be undone.</p>
            <form method="POST" action="/team/admin/users" data-confirm="Permanently erase this student account? This cannot be undone.">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="erase-account"><input type="hidden" name="username" value="">
                <label>Type ERASE to confirm<input name="confirmErase" placeholder="ERASE" required></label>
                <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Erase account forever</span></button>
            </form>
        </div>`;
    const footer = `
        <form method="POST" action="/team/admin/users" data-fill-show="canApprove" hidden>
            ${hiddenFilters(filters)}<input type="hidden" name="action" value="approve-account"><input type="hidden" name="username" value="">
            <button class="admin-secondary-button" type="submit">Approve</button></form>
        <form method="POST" action="/team/admin/users" data-fill-show="canUnblock" hidden>
            ${hiddenFilters(filters)}<input type="hidden" name="action" value="approve-account"><input type="hidden" name="unblockDevice" value="true"><input type="hidden" name="username" value="">
            <button class="admin-secondary-button" type="submit">Approve + unblock device</button></form>
        <form method="POST" action="/team/admin/users" data-fill-show="canToggle" hidden data-confirm="Switch this account back on?">
            ${hiddenFilters(filters)}<input type="hidden" name="action" value="toggle-account"><input type="hidden" name="username" value=""><input type="hidden" name="active" value="true">
            <button class="admin-secondary-button" type="submit">Enable account</button></form>
        <form method="POST" action="/team/admin/users" data-fill-show="isBlocked" hidden data-confirm="Lift the block? The student can sign in again and their e-mail address can be used again.">
            ${hiddenFilters(filters)}<input type="hidden" name="action" value="unblock-account"><input type="hidden" name="username" value="">
            <button class="admin-secondary-button" type="submit">Remove block</button></form>
        <button class="admin-button" type="submit" form="student-edit-form">Save changes</button>`;

    const bulkBar = `
        <div class="am-bulkbar" data-bulk-bar role="region" aria-label="Actions for the selected students">
            <strong data-bulk-count>0 selected</strong>
            <form method="POST" action="/team/admin/users" data-bulk-form data-confirm="Apply this change to every selected student?">
                ${hiddenFilters(filters)}<input type="hidden" name="action" value="${STUDENT_BULK_ACTION}"><input type="hidden" name="selectMatching" value="" data-bulk-matching-input>
                <select name="bulk" data-bulk-kind aria-label="What to do">
                    <option value="move">Move to department</option><option value="semester">Set current study period</option>
                    <option value="enable">Enable accounts</option><option value="disable">Disable accounts</option>
                    <option value="block">Block accounts</option><option value="unblock">Remove blocks</option>
                    <option value="approve">Approve accounts</option><option value="delete">Delete accounts</option>
                </select>
                <select name="targetDepartmentId" data-bulk-extra="move" aria-label="Department">${departmentOptions(departments, null, { keep: 'Choose department…' })}</select>
                <select name="semester" data-bulk-extra="semester" aria-label="Study period">${periodOptions('1', { common: false, termLabel: 'Period' })}</select>
                <select name="blockFor" data-bulk-extra="block" aria-label="Block for how long">${BLOCK_CHOICES.filter(([value]) => value !== 'custom').map(([value, label]) => `<option value="${value}"${value === '7' ? ' selected' : ''}>${label}</option>`).join('')}</select>
                <label class="am-confirm" data-bulk-extra="delete"><input type="checkbox" name="confirmDelete" value="yes"> Yes, delete them permanently</label>
                <button class="admin-button" type="submit">Apply</button>
            </form>
            <button type="button" class="am-link-button" data-bulk-clear>Clear</button>
        </div>`;

    const blockedBlock = (filters.blockedEmails || []).length ? `
        <details class="am-note-block">
            <summary>${filters.blockedEmails.length.toLocaleString()} blocked e-mail address${filters.blockedEmails.length === 1 ? '' : 'es'} without an account</summary>
            <p class="am-hint">These students were deleted after being blocked. Their e-mail addresses still cannot open a new account.</p>
            <ul class="am-list">${filters.blockedEmails.map(item => `<li class="am-row">
                <div class="am-row-main"><strong>${escapeHtml(item.email)}</strong><small>${item.blocked_until ? 'Blocked until ' + escapeHtml(fmtDate(item.blocked_until)) : 'Blocked permanently'}${item.reason ? ' · ' + escapeHtml(item.reason) : ''}</small></div>
                <form method="POST" action="/team/admin/users" class="am-inline" data-confirm="Let this e-mail address open an account again?">
                    ${hiddenFilters(filters)}<input type="hidden" name="action" value="unblock-email"><input type="hidden" name="email" value="${escapeHtml(item.email)}">
                    <button class="admin-secondary-button" type="submit">Allow again</button>
                </form></li>`).join('')}</ul>
        </details>` : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Students')}
</head>
<body>
    ${adminTopbar('users')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-users-container">
        ${pageHeader({ title: 'Students', intro: 'Search student accounts, correct their details in a side panel, or select several and change them together.' })}
        ${sectionTabs('students', 'students')}
        ${flash(filters.message, filters.messageType)}
        <nav class="am-chips" aria-label="Account groups">${chips}</nav>
        <form class="am-toolbar" method="GET" action="/team/admin/users" data-qa-compact-filters>
            <input type="hidden" name="campusScope" value="${escapeHtml(filters.campusScope || "all")}">
            <label class="am-field am-search"><span class="admin-sr-only">Search students</span>${icon('search', 16)}
                <input type="search" name="q" value="${escapeHtml(filters.query)}" maxlength="100" placeholder="Search username, index number, e-mail, university or department" aria-label="Search students"></label>
            <label class="am-field"><span>Account status</span><select name="scope">${SCOPES.filter(([id])=>!["home","other"].includes(id)).map(([id,label]) => `<option value="${id}"${filters.scope === id ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>
            <label class="am-field"><span>University</span><select name="universityId" onchange="this.form.departmentId.value='';this.form.requestSubmit()"><option value="">All universities</option>${universityOptions}</select></label>
            <label class="am-field"><span>Department</span><select name="departmentId" onchange="this.form.requestSubmit()"><option value="">All departments</option>${filterDepartments.map(d => `<option value="${escapeHtml(String(d.id))}"${Number(filters.departmentId) === Number(d.id) ? ' selected' : ''}>${escapeHtml(d.faculty)} › ${escapeHtml(d.name)}</option>`).join('')}</select></label>
            <label class="am-field"><span>Rows</span><select name="pageSize" onchange="this.form.requestSubmit()">${PAGE_SIZES.map(n => `<option value="${n}"${n === filters.pageSize ? ' selected' : ''}>${n} per page</option>`).join('')}</select></label>
            <button class="admin-button" type="submit">Search</button>
            <a class="admin-secondary-button" href="${escapeHtml(link({ export: 'csv', page: 1, pageSize: 25 }))}" download>${icon('download', 16)}<span>Export CSV</span></a>
            ${filters.query || filters.universityId || filters.departmentId || filters.scope !== 'all' || filters.campusScope !== 'all' ? '<a class="admin-secondary-button" href="/team/admin/users">Clear filters</a>' : ''}
        </form>
        <div data-bulk data-bulk-total="${filters.total}">
            <div class="am-matching" data-bulk-matching hidden>All ${users.length} on this page are selected. <button type="button" class="am-link-button">Select all ${filters.total.toLocaleString()} matching students</button></div>
            <div class="am-matching" data-bulk-undo-matching hidden>All ${filters.total.toLocaleString()} matching students are selected (up to 1,000 at a time). <button type="button" class="am-link-button" data-bulk-clear>Clear selection</button></div>
            <div class="am-table-wrap">
                <table class="am-table">
                    <caption class="admin-sr-only">Student accounts matching the filters</caption>
                    <thead><tr><th scope="col" class="am-check"><input type="checkbox" data-bulk-all aria-label="Select every student on this page"></th><th scope="col">Student</th><th scope="col">University / department</th><th scope="col">Study period</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col"><span class="admin-sr-only">Edit</span></th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="7"><p class="am-empty is-bare">No student accounts match these filters. Try a different search, or clear the filters.</p></td></tr>'}</tbody>
                </table>
            </div>
            ${bulkBar}
        </div>
        ${blockedBlock}
        <nav class="am-pager" aria-label="Student pages">
            <span>${filters.total === 1 ? 'Showing 1 student' : `Showing ${pageStart.toLocaleString()}–${pageEnd.toLocaleString()} of ${filters.total.toLocaleString()} students`}</span>
            ${filters.pageCount > 1 ? `<div class="am-pager-links">
                ${filters.page > 1 ? `<a class="admin-secondary-button" href="${escapeHtml(link({ page: filters.page - 1 }))}">Previous</a>` : ''}
                <span aria-current="page">Page ${filters.page.toLocaleString()} of ${filters.pageCount.toLocaleString()}</span>
                ${filters.page < filters.pageCount ? `<a class="admin-secondary-button" href="${escapeHtml(link({ page: filters.page + 1 }))}">Next</a>` : ''}
            </div>` : ''}
        </nav>
    </main>
    ${drawer({ id: 'student-drawer', title: 'Student', subtitle: '', body: editForm, footer })}
</body>
</html>`;
}

function parsePage(value) {
    const page = Number(value);
    return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100000) : 1;
}

function parsePositiveId(value) {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
