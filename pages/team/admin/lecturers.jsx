import { drawer } from '../../../lib/admin-sections.js';
import { localListControls } from '../../../lib/admin-list-controls.js';
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { hashPassword } from '../../../lib/password-hash.js';

const BASE = '/team/admin/lecturers';
const idOf = value => /^\d{1,12}$/.test(String(value || '')) ? Number(value) : 0;
const emailOk = value => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export default async function lecturerAccountsPage(req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.lecturers.manage')) return res.redirect(302, '/team/admin/login');
    const actor = (await adminUsername(store)) || 'admin';
    const go = (message, error = false) => res.redirect(303, BASE + '?' + (error ? 'err' : 'ok') + '=' + encodeURIComponent(message));

    try {
        await store.initialize();
        if (req.method === 'POST') {
            const body = req.body || {};
            const action = String(body.action || '');
            const lecturerId = idOf(body.id);
            if (action === 'create') {
                const username = String(body.username || '').trim();
                const displayName = String(body.displayName || '').trim();
                const email = String(body.email || '').trim();
                const password = String(body.password || '');
                const departmentId = idOf(body.departmentId);
                const degreeCourseId = body.degreeCourseId ? idOf(body.degreeCourseId) : null;
                if (!/^[A-Za-z0-9._-]{3,40}$/.test(username) || displayName.length < 2 || displayName.length > 80
                    || password.length < 12 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)
                    || !departmentId || (body.degreeCourseId && !degreeCourseId) || !emailOk(email)) {
                    return go('Check the username, display name, email, strong temporary password and academic assignment.', true);
                }
                const hashed = await hashPassword(password);
                const created = await store.createLecturer({
                    username, displayName, email, passwordSalt: hashed.salt, passwordHash: hashed.hash,
                    departmentId, degreeCourseId, actor
                });
                await store.recordSecurityEvent({
                    eventType: 'lecturer_created', actor, subject: username,
                    detail: 'Lecturer account created and assigned to an academic department.'
                });
                return go('Lecturer account created. They must change the temporary password on first sign-in.');
            }

            if (!lecturerId) return go('Choose a valid Lecturer account.', true);
            const lecturer = await store.findLecturerById(lecturerId);
            if (!lecturer) return go('Lecturer account not found.', true);

            if (action === 'status') {
                const status = String(body.status || '');
                if (!['active', 'suspended', 'deactivated'].includes(status)) return go('Choose a valid account status.', true);
                if (!await store.setLecturerStatus(lecturerId, status, actor)) return go('The Lecturer account could not be updated.', true);
                await store.recordSecurityEvent({
                    eventType: 'lecturer_status_changed', actor, subject: lecturer.username,
                    severity: status === 'active' ? 'info' : 'warning',
                    detail: 'Lecturer account status changed to ' + status + '.'
                });
                return go('Lecturer account status updated. Existing sessions were revoked when access was reduced.');
            }
            if (action === 'assignment') {
                const departmentId = idOf(body.departmentId);
                const degreeCourseId = body.degreeCourseId ? idOf(body.degreeCourseId) : null;
                if (!departmentId || (body.degreeCourseId && !degreeCourseId)) return go('Choose a valid department and degree course.', true);
                await store.setLecturerAssignment(lecturerId, { departmentId, degreeCourseId }, actor);
                await store.recordSecurityEvent({
                    eventType: 'lecturer_assignment_changed', actor, subject: lecturer.username,
                    detail: 'Lecturer academic department / degree-course assignment changed.'
                });
                return go('Academic assignment updated.');
            }
            if (action === 'password') {
                const password = String(body.password || '');
                if (password.length < 12 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
                    return go('Use a temporary password of at least 12 characters containing letters and numbers.', true);
                }
                const hashed = await hashPassword(password);
                await store.changeLecturerPassword(lecturerId, hashed.salt, hashed.hash, { mustChange: true });
                await store.recordSecurityEvent({
                    eventType: 'lecturer_password_reset', actor, subject: lecturer.username, severity: 'warning',
                    detail: 'Admin reset Lecturer password; a change is required at next sign-in.'
                });
                return go('Temporary password reset. The Lecturer must change it after signing in.');
            }
            return go('Unsupported Lecturer account action.', true);
        }

        const [lecturers, departments, courses] = await Promise.all([
            store.listLecturers(),
            store.getPool().query(`SELECT department.id, department.name, faculty.name AS faculty, university.name AS university
                FROM portal_departments AS department
                JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                JOIN portal_universities AS university ON university.id = faculty.university_id
                WHERE department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
                ORDER BY LOWER(university.name), LOWER(faculty.name), LOWER(department.name)`),
            store.getAllDegreeCourseRows()
        ]);
        const notice = req.query?.ok
            ? '<p class="admin-alert success" role="status">' + e(String(req.query.ok).slice(0, 220)) + '</p>'
            : req.query?.err ? '<p class="admin-alert error" role="alert">' + e(String(req.query.err).slice(0, 220)) + '</p>' : '';
        const scopeFilters = `<label>University<select data-lecturer-university><option value="">All universities</option>${[...new Set(departments.rows.map(row=>row.university))].map(name=>`<option value="${e(name)}">${e(name)}</option>`).join("")}</select></label><label>Faculty<select data-lecturer-faculty><option value="">All faculties</option>${[...new Map(departments.rows.map(row=>[JSON.stringify([row.university,row.faculty]),row])).values()].map(row=>`<option value="${e(row.faculty)}" data-university="${e(row.university)}">${e(row.faculty)}</option>`).join("")}</select></label>`;
        const departmentOptions = departments.rows.map(row =>
            '<option value="' + Number(row.id) + '" data-university="' + e(row.university) + '" data-faculty="' + e(row.faculty) + '">' + e([row.university, row.faculty, row.name].join(' · ')) + '</option>'
        ).join('');
        const courseOptions = courses.filter(row => row.active).map(row =>
            '<option value="' + Number(row.id) + '" data-department="' + Number(row.department_id) + '">' + e(row.name) + '</option>'
        ).join('');
        const accountRows = lecturers.map(row => {
            const activeAssignment = row.assignments.find(item => item.active);
            const assignmentLabel = activeAssignment
                ? [activeAssignment.university, activeAssignment.department, activeAssignment.degree_course].filter(Boolean).join(' · ')
                : 'No active academic assignment';
            const stateTone = row.status === 'active' ? 'is-active' : row.status === 'suspended' ? 'is-warning' : 'is-muted';
            const assignedDepartmentOptions = departments.rows.map(option =>
                '<option value="' + Number(option.id) + '" data-university="' + e(option.university) + '" data-faculty="' + e(option.faculty) + '"' + (Number(option.id) === Number(activeAssignment?.department_id) ? ' selected' : '') + '>' + e([option.university, option.faculty, option.name].join(' · ')) + '</option>'
            ).join('');
            const assignedCourseOptions = courses.filter(option => option.active).map(option =>
                '<option value="' + Number(option.id) + '" data-department="' + Number(option.department_id) + '"' + (Number(option.id) === Number(activeAssignment?.degree_course_id) ? ' selected' : '') + '>' + e(option.name) + '</option>'
            ).join('');
            const manageId = "lecturer-" + Number(row.id);
            return `<article class="lec-admin-row p2-compact-row" data-p2-filter-row="${e(row.status)}">
                <div class="lec-admin-person"><span class="lec-admin-avatar">${e(String(row.display_name || row.username).slice(0,1).toUpperCase())}</span><span><strong>${e(row.display_name)}</strong><small>@${e(row.username)} · ${e(row.email || 'No email')}</small><small>${e(assignmentLabel)}</small></span></div>
                <span class="mw-state-chip ${stateTone}">${e(row.status)}</span>
                <small class="lec-admin-last">${row.last_login_at ? 'Last sign-in ' + e(new Date(row.last_login_at).toLocaleDateString('en-GB')) : 'Never signed in'}${row.must_change_password ? ' · Temporary password' : ''}</small>
                <button type="button" class="admin-secondary-button" data-drawer-open="${manageId}">Manage account</button></article>${drawer({id:manageId,title:row.display_name,subtitle:assignmentLabel,body:`<div class="p2-drawer-form">
                    <form method="POST" action="${BASE}" class="lec-admin-action"><input type="hidden" name="action" value="status"><input type="hidden" name="id" value="${Number(row.id)}"><label>Account status<select name="status"><option value="active"${row.status === 'active' ? ' selected' : ''}>Active</option><option value="suspended"${row.status === 'suspended' ? ' selected' : ''}>Suspended</option><option value="deactivated"${row.status === 'deactivated' ? ' selected' : ''}>Deactivated</option></select></label><button class="admin-secondary-button" type="submit">Save status</button></form>
                    <form method="POST" action="${BASE}" class="lec-admin-action"><input type="hidden" name="action" value="assignment"><input type="hidden" name="id" value="${Number(row.id)}">${scopeFilters}<label>Department<select name="departmentId" required><option value="">Choose a department</option>${assignedDepartmentOptions || departmentOptions}</select></label><label>Degree course<select name="degreeCourseId"><option value="">Whole department</option>${assignedCourseOptions}</select></label><button class="admin-secondary-button" type="submit">Update assignment</button></form>
                    <form method="POST" action="${BASE}" class="lec-admin-action"><input type="hidden" name="action" value="password"><input type="hidden" name="id" value="${Number(row.id)}"><label>Temporary password<input type="password" name="password" minlength="12" maxlength="128" required autocomplete="new-password"></label><button class="admin-secondary-button" type="submit">Reset password</button></form>
                </div>`})}`;
        }).join('');
        const body = `<!doctype html><html lang="en"><head>${adminHead('Lecturers')}<link href="/css/management-workspace.css" rel="stylesheet"><link href="/css/lecturer-admin.css" rel="stylesheet"></head><body>
            ${adminTopbar('lecturers')}
            <main id="admin-main" tabindex="-1" class="admin-container mgmt-page">
                <header class="mgmt-page-head"><div><p class="mgmt-eyebrow">ACADEMIC PEOPLE</p><h1>Lecturers</h1><p>Create Lecturer accounts, assign academic scope and control workspace access.</p></div><button class="admin-button" type="button" data-drawer-open="lecturer-create">Add lecturer</button></header>
                ${notice}
                ${drawer({id:"lecturer-create",title:"Create a Lecturer account",body:`
                    <form method="POST" action="${BASE}" class="p2-drawer-form"><input type="hidden" name="action" value="create">
                        <label>Username<input name="username" minlength="3" maxlength="40" autocomplete="off" required></label>
                        <label>Display name<input name="displayName" maxlength="80" required></label>
                        <label>Email (optional)<input name="email" type="email" maxlength="254"></label>
                        <label>Temporary password<input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required><small>12+ characters, including letters and numbers.</small></label>
                        ${scopeFilters}<label>Department<select name="departmentId" required><option value="">Choose a department</option>${departmentOptions}</select></label>
                        <label>Degree course <small>Optional — blank means the whole department.</small><select name="degreeCourseId"><option value="">Whole department</option>${courseOptions}</select></label>
                        <button class="admin-button" type="submit">Create Lecturer</button>
                    </form>`})}
                <section class="mw-content-card lec-admin-list" data-p2-list><div class="mw-card-heading"><div><h2>Lecturer accounts</h2><p>Suspending or deactivating an account revokes its active Lecturer sessions.</p></div></div>
                    ${localListControls({label:'Search lecturers',options:[['active','Active'],['suspended','Suspended'],['deactivated','Deactivated']],count:lecturers.length})}${accountRows}<p class="am-empty" data-p2-empty hidden>No matching lecturer accounts.</p>
                </section>
            </main>
            <script>
                (() => {
                    document.querySelectorAll('select[name="departmentId"]').forEach(select => {
                        const form = select.closest('form');
                        const course = form?.querySelector('select[name="degreeCourseId"]');
                        if (!course) return;
                        const university = form.querySelector('[data-lecturer-university]');
                        const faculty = form.querySelector('[data-lecturer-faculty]');
                        const filterScope = () => {
                            for (const option of faculty.options) {
                                option.hidden = !!(option.value && university.value && option.dataset.university !== university.value);
                                option.disabled = option.hidden;
                                if (option.selected && option.hidden) faculty.value = '';
                            }
                            for (const option of select.options) {
                                option.hidden = !!(option.value && ((university.value && option.dataset.university !== university.value) || (faculty.value && option.dataset.faculty !== faculty.value)));
                                option.disabled = option.hidden;
                                if (option.selected && option.hidden) select.value = '';
                            }
                            filter();
                        };
                        const filter = () => {
                            const department = select.value;
                            [...course.options].forEach(option => {
                                if (!option.value) return;
                                option.hidden = !department || option.dataset.department !== department;
                                option.disabled = option.hidden;
                                if (option.hidden && option.selected) course.value = '';
                            });
                        };
                        university.addEventListener('change', () => { faculty.value=''; filterScope(); });
                        faculty.addEventListener('change', filterScope);
                        select.addEventListener('change', filter);
                        filterScope();
                    });
                })();
            </script>
            </body></html>`;
        return res.send(body);
    } catch (error) {
        if (error instanceof TypeError && req.method === 'POST') return go('Check the academic assignment and account details.', true);
        console.error('Lecturer administration page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'lecturers', requestId: req.id, message: 'Lecturer accounts are unavailable right now.' }));
    }
}
