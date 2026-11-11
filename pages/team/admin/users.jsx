import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { normalizeUsername } from '../../../lib/student-profile.js';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.students.manage')) return res.redirect(302, '/team/admin/login');
        if (!['GET', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');
        await store.initialize();

        const filters = req.method === 'POST' ? req.body : req.query;
        const query = typeof filters?.q === 'string' ? filters.q.trim().slice(0, 100) : '';
        const scope = ['all', 'uovt', 'other', 'disabled', 'pending', 'locked', 'approval-pending'].includes(filters?.scope) ? filters.scope : 'all';
        const universityId = parsePositiveId(filters?.universityId);
        const departmentId = parsePositiveId(filters?.departmentId);
        const page = parsePage(filters?.page);
        const pageSize = 25;
        let message = '';
        let messageType = 'success';

        if (req.method === 'POST') {
            const username = normalizeUsername(req.body?.username);
            const action = req.body?.action;
            if (!username || !['toggle-account', 'delete-account', 'approve-account'].includes(action)) {
                message = 'The requested user action is invalid.';
                messageType = 'error';
            } else if (action === 'approve-account') {
                const result = await store.approveUserAccount(
                    username, (await adminUsername(req.app.locals.portalStore) || 'admin'), { unblockDevice: req.body?.unblockDevice === 'true' }
                );
                if (result.deviceUnblocked) req.app.locals.security.clearBlockCache();
                if (result.approved) {
                    message = username + ' is approved and can sign in again'
                        + (result.deviceUnblocked ? ', and the device that locked it was unblocked.' : '.');
                } else {
                    message = 'That student account could not be found.';
                    messageType = 'error';
                }
            } else if (action === 'toggle-account') {
                const active = req.body?.active === 'true';
                if (req.body?.active !== 'true' && req.body?.active !== 'false') {
                    message = 'The account status is invalid.';
                    messageType = 'error';
                } else if (await store.setUserAccountActive(username, active)) {
                    message = active
                        ? username + ' can sign in again.'
                        : username + ' has been disabled and their active student sessions have been revoked.';
                } else {
                    message = 'That student account could not be found.';
                    messageType = 'error';
                }
            } else if (await store.deleteUser(username)) {
                message = username + ' and their student sessions have been permanently deleted.';
            } else {
                message = 'That student account could not be found.';
                messageType = 'error';
            }
        }

        const [userData, universities, departments] = await Promise.all([
            store.getAdminUsers({ query, scope, universityId, departmentId, page, pageSize, paged: true }),
            store.getUniversities(),
            store.getDepartments()
        ]);
        const users = Array.isArray(userData) ? userData : (userData.users || []);
        const total = typeof userData.total === 'number' ? userData.total : users.length;
        const pageCount = typeof userData.pageCount === 'number' ? userData.pageCount : Math.max(1, Math.ceil(total / pageSize));
        const effectivePage = typeof userData.page === 'number' ? userData.page : page;

        return res.send(renderUsersPage(users, universities, departments, {
            query, scope, universityId, departmentId, page: effectivePage, pageSize, total, pageCount, message, messageType
        }));
    } catch (error) {
        console.error('Admin user management error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'users', requestId: req.id, message: 'User management is unavailable. Please try again later.' }));
    }
}

function renderUsersPage(users, universities, departments, filters) {
    const pageStart = filters.total ? (filters.page - 1) * filters.pageSize + 1 : 0;
    const pageEnd = Math.min(filters.page * filters.pageSize, filters.total);
    const paginationLink = targetPage => {
        const params = new URLSearchParams();
        if (filters.query) params.set('q', filters.query);
        if (filters.scope && filters.scope !== 'all') params.set('scope', filters.scope);
        if (filters.universityId) params.set('universityId', String(filters.universityId));
        if (filters.departmentId) params.set('departmentId', String(filters.departmentId));
        params.set('page', String(targetPage));
        return `/team/admin/users?${params}`;
    };

    const universityOptions = universities
        .filter(university => university.active)
        .map(university => `<option value="${escapeHtml(String(university.id))}" ${Number(filters.universityId) === Number(university.id) ? 'selected' : ''}>${escapeHtml(university.name)}</option>`)
        .join('');
    const departmentOptions = departments
        .filter(department => department.active && department.faculty_active && department.university_active)
        .map(department => `<option value="${escapeHtml(String(department.id))}" ${Number(filters.departmentId) === Number(department.id) ? 'selected' : ''}>${escapeHtml(department.university)} → ${escapeHtml(department.faculty)} → ${escapeHtml(department.name)}</option>`)
        .join('');
    const rows = users.length
        ? users.map(user => {
            const accountActive = user.account_active !== false;
            const registered = user.created_at
                ? new Date(user.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                : '—';
            return `<tr>
                <td data-label="Student"><strong>${escapeHtml(user.username)}</strong><small>${escapeHtml(user.university_index_no || 'Index number not set')}</small></td>
                <td data-label="University"><span>${escapeHtml(user.university || 'Not selected')}</span><small>${user.organization_request_id ? 'Campus details awaiting admin approval' : `${escapeHtml(user.faculty || '')}${user.department ? ' · ' + escapeHtml(user.department) : ''}`}</small></td>
                <td data-label="Email">${escapeHtml(user.university_email || '—')}</td>
                <td data-label="Semester">${user.current_semester ? 'Semester ' + escapeHtml(String(user.current_semester)) : '—'}</td>
                <td data-label="Status">${user.account_locked
                    ? `<span class="admin-status is-inactive">Locked</span><small class="admin-user-pending-note">${escapeHtml(user.lock_reason || 'Too many failed logins')}${user.locked_device_ref ? ' · device ' + escapeHtml(user.locked_device_ref) + (user.locked_device_blocked ? ' (blocked)' : '') : ''}</small>`
                    : user.account_approved === false
                        ? '<span class="admin-status is-inactive">Awaiting approval</span>'
                        : `<span class="admin-status ${accountActive ? 'is-active' : 'is-inactive'}">${accountActive ? 'Active' : 'Disabled'}</span>`}${user.organization_request_id ? '<small class="admin-user-pending-note">Campus pending review</small>' : ''}</td>
                <td data-label="Joined">${escapeHtml(registered)}</td>
                <td data-label="Actions"><div class="admin-user-actions">
                    ${user.account_locked || user.account_approved === false ? `<form method="POST" action="/team/admin/users" onsubmit="return confirm('Approve ${escapeHtml(user.username)} so they can sign in again?')">
                        ${filterFields(filters)}
                        <input type="hidden" name="action" value="approve-account">
                        <input type="hidden" name="username" value="${escapeHtml(user.username)}">
                        <button class="admin-button" type="submit">Approve</button>
                    </form>${user.account_locked && user.locked_device_blocked ? `<form method="POST" action="/team/admin/users" onsubmit="return confirm('Approve ${escapeHtml(user.username)} AND unblock the device that locked it?')">
                        ${filterFields(filters)}
                        <input type="hidden" name="action" value="approve-account">
                        <input type="hidden" name="unblockDevice" value="true">
                        <input type="hidden" name="username" value="${escapeHtml(user.username)}">
                        <button class="admin-secondary-button" type="submit">Approve + unblock device</button>
                    </form>` : ''}` : ''}
                    ${user.organization_request_id ? '<a class="admin-secondary-button" href="/team/admin/settings#organization-requests">Review campus</a>' : ''}
                    <form method="POST" action="/team/admin/users" onsubmit="return confirm('${accountActive ? 'Disable this account? The student will be signed out.' : 'Enable this account?'}')">
                        ${filterFields(filters)}
                        <input type="hidden" name="action" value="toggle-account">
                        <input type="hidden" name="username" value="${escapeHtml(user.username)}">
                        <input type="hidden" name="active" value="${accountActive ? 'false' : 'true'}">
                        <button class="admin-secondary-button" type="submit">${accountActive ? 'Disable' : 'Enable'}</button>
                    </form>
                    <form method="POST" action="/team/admin/users" onsubmit="return confirm('Permanently delete ${escapeHtml(user.username)}? This cannot be undone.')">
                        ${filterFields(filters)}
                        <input type="hidden" name="action" value="delete-account">
                        <input type="hidden" name="username" value="${escapeHtml(user.username)}">
                        <button class="admin-danger-button" type="submit">Delete</button>
                    </form>
                </div></td>
            </tr>`;
        }).join('')
        : '<tr><td class="admin-empty-table" colspan="7">No student accounts match these filters. Try a different search, or clear the filters.</td></tr>';

    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Student management')}
</head>
<body>
    ${adminTopbar('users')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-users-container">
        <h1>User management</h1>
        <p class="admin-page-intro">Search student accounts, review their university and department, or disable access. Disabled students are signed out immediately.</p>
        ${filters.message ? `<div class="admin-alert ${filters.messageType}" role="${filters.messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(filters.message)}</div>` : ''}
        <section class="admin-users-summary">
            <strong>${new Intl.NumberFormat().format(users.length)}</strong>
            <span>matching accounts ${users.length === 1000 ? '(showing first 1,000 — narrow your search)' : ''}${filters.scope === 'pending' ? ' · Review and approve grouped campus details in Universities & settings.' : ''}</span>
            ${filters.scope === 'pending' ? '<a href="/team/admin/settings#organization-requests">Open pending campus approvals</a>' : ''}
        </section>
        <form class="admin-user-filters" method="GET" action="/team/admin/users">
            <label>Search
                <input type="search" name="q" value="${escapeHtml(filters.query)}" maxlength="100" placeholder="Username, index, email, university or department">
            </label>
            <label>Account group
                <select name="scope">
                    <option value="all" ${filters.scope === 'all' ? 'selected' : ''}>All accounts</option>
                    <option value="uovt" ${filters.scope === 'uovt' ? 'selected' : ''}>UoVT students</option>
                    <option value="other" ${filters.scope === 'other' ? 'selected' : ''}>Other universities</option>
                    <option value="disabled" ${filters.scope === 'disabled' ? 'selected' : ''}>Disabled accounts</option>
                    <option value="locked" ${filters.scope === 'locked' ? 'selected' : ''}>Locked (needs approval)</option>
                    <option value="approval-pending" ${filters.scope === 'approval-pending' ? 'selected' : ''}>New accounts awaiting approval</option>
                    <option value="pending" ${filters.scope === 'pending' ? 'selected' : ''}>Campus pending review</option>
                </select>
            </label>
            <label>University
                <select name="universityId">
                    <option value="">All universities</option>${universityOptions}
                </select>
            </label>
            <label>Department
                <select name="departmentId">
                    <option value="">All departments</option>${departmentOptions}
                </select>
            </label>
            <input type="hidden" name="page" value="1">
            <div class="admin-filter-actions">
                <button class="admin-button" type="submit">Apply filters</button>
                <a class="admin-secondary-button" href="/team/admin/users">Clear</a>
            </div>
        </form>
        <div class="admin-users-table-wrap">
            <table class="admin-users-table">
                <caption class="admin-sr-only">Student accounts matching the filters</caption>
                <thead><tr><th scope="col">Student</th><th scope="col">University / department</th><th scope="col">University email</th><th scope="col">Semester</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col">Actions</th></tr></thead>
                <tbody id="userRows">${rows}</tbody>
            </table>
        </div>
        <nav class="admin-pagination" id="userPagination" aria-label="User table pages">
            <span>Showing ${pageStart.toLocaleString()}–${pageEnd.toLocaleString()} of ${filters.total.toLocaleString()} students</span>
            ${filters.pageCount > 1 ? `
                <div class="admin-translation-page-controls">
                    ${filters.page > 1 ? `<a class="admin-button" href="${escapeHtml(paginationLink(filters.page - 1))}">Previous</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Previous</span>'}
                    <span class="admin-translation-page-indicator" aria-current="page">Page ${filters.page.toLocaleString()} of ${filters.pageCount.toLocaleString()}</span>
                    ${filters.page < filters.pageCount ? `<a class="admin-button" href="${escapeHtml(paginationLink(filters.page + 1))}">Next</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Next</span>'}
                </div>
            ` : ''}
        </nav>
    </main>
</body>
</html>`;
}

function filterFields(filters) {
    return `<input type="hidden" name="q" value="${escapeHtml(filters.query)}">
        <input type="hidden" name="scope" value="${escapeHtml(filters.scope)}">
        <input type="hidden" name="universityId" value="${escapeHtml(filters.universityId || '')}">
        <input type="hidden" name="departmentId" value="${escapeHtml(filters.departmentId || '')}">
        <input type="hidden" name="page" value="${escapeHtml(String(filters.page || 1))}">`;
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


