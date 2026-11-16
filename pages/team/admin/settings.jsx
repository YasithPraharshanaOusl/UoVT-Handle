import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { DEGREE_COURSE_ACTIONS, runDegreeCourseAction, groupCoursesByDepartment, renderDegreeCourses } from '../../../lib/degree-course-admin.js';
import { pickableDegreeCourses, chosenCourseIds, renderCoursePicker } from '../../../lib/resource-audience.js';

const RESOURCE_CATEGORY_LABELS = {
    lectureVideo: 'Lecture videos',
    pastPaper: 'Past papers',
    lecturePresenNote: 'Lecture notes',
    shortNote: 'Short notes',
    studentHandbook: 'Student handbook',
    otherDocuments: 'Other documents'
};

export default async function (req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).send('Method not allowed.');
        }
        await store.initialize();

        let message = '';
        let messageType = '';
        let focusDepartmentId = null;
        if (req.method === 'POST') {
            const action = req.body?.action;
            if (DEGREE_COURSE_ACTIONS.includes(action)) {
                if (await adminMay(req, store, 'admin.handbooks.manage')) {
                    ({ message, messageType, departmentId: focusDepartmentId } = await runDegreeCourseAction(store, req.body));
                } else {
                    [message, messageType] = ['This account may not manage degree courses.', 'error'];
                }
            } else if (action === 'review-organization-request') {
                const id = parsePositiveId(req.body?.id);
                const approved = req.body?.decision === 'approve';
                if (!id || !['approve', 'reject'].includes(req.body?.decision)) {
                    [message, messageType] = ['Organization request details are invalid.', 'error'];
                } else {
                    try {
                        if (await store.reviewOrganizationRequest(id, approved, (await adminUsername(req.app.locals.portalStore) || 'admin'))) {
                            [message, messageType] = [approved
                                ? 'Campus, faculty, and department verified. Matching pending student accounts have been linked to the approved options.'
                                : 'Organization request rejected. The student can correct and resubmit the details.', 'success'];
                        } else {
                            [message, messageType] = ['This organization request was already reviewed or could not be found.', 'error'];
                        }
                    } catch (error) {
                        console.error('Organization request review failed:', error);
                        [message, messageType] = [
                            'The request could not be reviewed. No changes were saved; check the server log and try again.',
                            'error'
                        ];
                    }
                }
            } else if (action === 'add-university') {
                const name = normalizeName(req.body?.name, 100);
                if (!name) {
                    [message, messageType] = ['University name must be between 1 and 100 characters.', 'error'];
                } else if (await store.addUniversity(name)) {
                    [message, messageType] = ['University added. You can now add faculties and departments under it.', 'success'];
                } else {
                    [message, messageType] = ['A university with this name already exists.', 'error'];
                }
            } else if (action === 'toggle-university') {
                const id = parsePositiveId(req.body?.id);
                const active = parseActiveValue(req.body?.active);
                if (!id || active === null) {
                    [message, messageType] = ['University details are invalid.', 'error'];
                } else if (await store.setUniversityActive(id, active)) {
                    [message, messageType] = [active ? 'University reactivated.' : 'University deactivated. Its accounts and content were kept.', 'success'];
                } else {
                    [message, messageType] = ['The UoVT university cannot be deactivated.', 'error'];
                }
            } else if (action === 'delete-university') {
                const id = parsePositiveId(req.body?.id);
                if (!id) {
                    [message, messageType] = ['University ID is invalid.', 'error'];
                } else if (await store.deleteUniversity(id)) {
                    [message, messageType] = ['Unused university deleted.', 'success'];
                } else {
                    [message, messageType] = ['The UoVT university or a university with faculties or users cannot be deleted. Move them first.', 'error'];
                }
            } else if (action === 'add-faculty') {
                const name = normalizeName(req.body?.name);
                const universityId = parsePositiveId(req.body?.universityId);
                if (!name) {
                    [message, messageType] = ['Faculty name must be between 1 and 80 characters.', 'error'];
                } else if (!universityId) {
                    [message, messageType] = ['Choose the university for this faculty.', 'error'];
                } else if (await store.addFaculty(name, universityId)) {
                    [message, messageType] = ['Faculty added.', 'success'];
                } else {
                    [message, messageType] = ['A faculty with this name already exists at that university.', 'error'];
                }
            } else if (action === 'add-department') {
                const name = normalizeName(req.body?.name);
                const facultyId = parsePositiveId(req.body?.facultyId);
                if (!name || !facultyId) {
                    [message, messageType] = ['Choose a faculty and enter a valid department name.', 'error'];
                } else if (await store.addDepartment(name, facultyId)) {
                    [message, messageType] = ['Department added. The department and faculty will be filled in automatically during sign-up.', 'success'];
                } else {
                    [message, messageType] = ['Check that the university and faculty are active and that the name is not already in use.', 'error'];
                }
            } else if (action === 'toggle-faculty') {
                const id = parsePositiveId(req.body?.id);
                const active = parseActiveValue(req.body?.active);
                if (!id || active === null) {
                    [message, messageType] = ['Faculty details are invalid.', 'error'];
                } else if (await store.setFacultyActive(id, active)) {
                    [message, messageType] = [active ? 'Faculty reactivated.' : 'Faculty deactivated. Its departments and student records were kept.', 'success'];
                } else {
                    [message, messageType] = ['Faculty not found.', 'error'];
                }
            } else if (action === 'delete-faculty') {
                const id = parsePositiveId(req.body?.id);
                if (!id) {
                    [message, messageType] = ['Faculty ID is invalid.', 'error'];
                } else if (await store.deleteFaculty(id)) {
                    [message, messageType] = ['Unused faculty deleted.', 'success'];
                } else {
                    [message, messageType] = ['A faculty with departments cannot be deleted. Move or delete its departments first.', 'error'];
                }
            } else if (action === 'toggle-department') {
                const id = parsePositiveId(req.body?.id);
                const active = parseActiveValue(req.body?.active);
                if (!id || active === null) {
                    [message, messageType] = ['Department details are invalid.', 'error'];
                } else if (await store.setDepartmentActive(id, active)) {
                    [message, messageType] = [active ? 'Department reactivated.' : 'Department deactivated. Student accounts and resource links were kept.', 'success'];
                } else {
                    [message, messageType] = ['Department or its active faculty was not found.', 'error'];
                }
            } else if (action === 'delete-department') {
                const id = parsePositiveId(req.body?.id);
                if (!id) {
                    [message, messageType] = ['Department ID is invalid.', 'error'];
                } else if (await store.deleteDepartment(id)) {
                    [message, messageType] = ['Unused department deleted.', 'success'];
                } else {
                    [message, messageType] = ['Students or resource links use this department. Move them to another department first to prevent data loss.', 'error'];
                }
            } else if (action === 'update-resource-details') {
                const resourceId = parsePositiveId(req.body?.resourceId);
                const subjectTitle = normalizeName(req.body?.subjectTitle, 120);
                const linkLabel = normalizeName(req.body?.linkLabel, 100);
                const linkType = req.body?.linkType;
                const linkUrl = normalizeHttpsUrl(req.body?.linkUrl);
                if (!resourceId || !subjectTitle || !linkLabel || !['yt', 'telegram', 'drive', 'whatsapp', 'default'].includes(linkType) || !linkUrl) {
                    [message, messageType] = ['Enter a valid subject, link name, link type, and secure HTTPS address.', 'error'];
                } else {
                    try {
                        if (await store.updateResourceDetails(resourceId, { subjectTitle, linkType, linkLabel, linkUrl })) {
                            [message, messageType] = ['Link details updated.', 'success'];
                        } else {
                            [message, messageType] = ['This resource link could not be found.', 'error'];
                        }
                    } catch (error) {
                        console.error('Resource details update failed:', error);
                        [message, messageType] = ['These details could not be saved. Check for an existing duplicate link and try again.', 'error'];
                    }
                }
            } else if (action === 'toggle-resource') {
                const resourceId = parsePositiveId(req.body?.resourceId);
                const active = parseActiveValue(req.body?.active);
                if (!resourceId || active === null) {
                    [message, messageType] = ['Resource link status is invalid.', 'error'];
                } else if (await store.setResourceActive(resourceId, active)) {
                    [message, messageType] = [active ? 'Link reactivated and visible to its selected students.' : 'Link deactivated. It is hidden from students but retained in admin settings.', 'success'];
                } else {
                    [message, messageType] = ['This resource link could not be found.', 'error'];
                }
            } else if (action === 'delete-resource') {
                const resourceId = parsePositiveId(req.body?.resourceId);
                if (!resourceId) {
                    [message, messageType] = ['Resource link ID is invalid.', 'error'];
                } else if (await store.deleteResource(resourceId)) {
                    [message, messageType] = ['Resource link and its department access assignments were deleted.', 'success'];
                } else {
                    [message, messageType] = ['This resource link could not be found.', 'error'];
                }
            } else if (action === 'update-visibility') {
                const resourceId = parsePositiveId(req.body?.resourceId);
                const mode = req.body?.visibilityMode;
                const departmentIds = normalizeDepartmentIds(req.body?.departmentIds);
                const [departments, courseRows] = await Promise.all([
                    store.getActiveDepartments(),
                    typeof store.getAllDegreeCourseRows === 'function' ? store.getAllDegreeCourseRows().catch(() => []) : []
                ]);
                const degreeCourseIds = mode === 'course' ? chosenCourseIds(req.body?.degreeCourseIds, pickableDegreeCourses(departments, courseRows)) : [];
                const validMode = mode === 'public' || mode === 'selected' || mode === 'course';
                const validSelection = mode === 'public' || (
                    mode === 'selected'
                    && departmentIds.length > 0
                    && departmentIds.every(id => departments.some(department => String(department.id) === id))
                ) || (mode === 'course' && Boolean(degreeCourseIds) && degreeCourseIds.length > 0);
                if (!resourceId || !validMode || !validSelection) {
                    [message, messageType] = ['Choose Public, or select at least one active department or degree course.', 'error'];
                } else if (await store.updateResourceVisibility(resourceId, {
                    all: mode === 'public',
                    departmentIds: mode === 'selected' ? departmentIds : [],
                    degreeCourseIds: mode === 'course' ? degreeCourseIds : []
                })) {
                    [message, messageType] = ['Link visibility saved.', 'success'];
                } else {
                    [message, messageType] = ['Resource not found.', 'error'];
                }
            } else if (action === 'add-resource-category') {
                const category = await store.addResourceCategory(req.body?.label, req.body?.icon);
                [message, messageType] = category
                    ? ['Document category added.', 'success']
                    : ['Enter a unique category name between 2 and 80 characters.', 'error'];
            } else if (action === 'update-resource-category') {
                const slug = typeof req.body?.slug === 'string' ? req.body.slug : '';
                const category = await store.updateResourceCategory(slug, req.body?.label, req.body?.icon);
                [message, messageType] = category
                    ? ['Document category updated.', 'success']
                    : ['This category could not be updated.', 'error'];
            } else if (action === 'toggle-resource-category') {
                const slug = typeof req.body?.slug === 'string' ? req.body.slug : '';
                const active = parseActiveValue(req.body?.active);
                const changed = active !== null && await store.setResourceCategoryActive(slug, active);
                [message, messageType] = changed
                    ? [active ? 'Document category activated.' : 'Document category hidden from students.', 'success']
                    : ['Built-in categories cannot be disabled, and this category was not changed.', 'error'];
            } else {
                [message, messageType] = ['Unknown admin action.', 'error'];
            }
        }

        const filters = req.method === 'POST' ? req.body : req.query;
        const resourceSearch = typeof filters?.resourceSearch === 'string' ? filters.resourceSearch.trim().slice(0, 100) : '';
        const resourceVisibility = ['all', 'public', 'selected'].includes(filters?.resourceVisibility) ? filters.resourceVisibility : 'all';
        const resourceStatus = ['all', 'active', 'inactive'].includes(filters?.resourceStatus) ? filters.resourceStatus : 'all';
        const resourcePage = Math.max(Number(filters?.resourcePage) || 1, 1);
        const resourcePageSize = 25;

        const [universities, faculties, departments, resourceData, pendingRequests, categories, degreeRows] = await Promise.all([
            store.getUniversities(),
            store.getFaculties(),
            store.getDepartments(),
            store.getAdminResources({
                query: resourceSearch,
                visibility: resourceVisibility,
                status: resourceStatus,
                page: resourcePage,
                pageSize: resourcePageSize,
                paged: true
            }),
            store.getPendingOrganizationRequests(),
            store.getResourceCategories({ includeInactive: true }),
            // A failed course list must not take the whole page down; the block then says it could not be loaded.
            Promise.resolve().then(() => store.getAllDegreeCourseRows()).catch(error => { console.error('Degree course list failed:', error); return null; })
        ]);
        const resources = Array.isArray(resourceData) ? resourceData : (resourceData.items || []);
        const totalResources = typeof resourceData.total === 'number' ? resourceData.total : resources.length;
        const resourcePageCount = typeof resourceData.pageCount === 'number' ? resourceData.pageCount : Math.max(1, Math.ceil(totalResources / resourcePageSize));
        const effectiveResourcePage = typeof resourceData.page === 'number' ? resourceData.page : resourcePage;

        return res.send(renderSettingsPage(universities, faculties, departments, resources, pendingRequests, categories, message, messageType, {
            resourceSearch,
            resourceVisibility,
            resourceStatus,
            resourcePage: effectiveResourcePage,
            resourcePageSize,
            totalResources,
            resourcePageCount,
            degreeRows,
            focusDepartmentId
        }));
    } catch (error) {
        console.error('Admin settings error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'settings', requestId: req.id, message: 'Admin settings are unavailable. Please try again later.' }));
    }
}

function renderSettingsPage(universities, faculties, departments, resources, pendingRequests, categories, message, messageType, resourceFilters = {}) {
    const {
        resourceSearch = '',
        resourceVisibility = 'all',
        resourceStatus = 'all',
        resourcePage = 1,
        resourcePageSize = 25,
        totalResources = resources.length,
        resourcePageCount = Math.max(1, Math.ceil((resourceFilters.totalResources || resources.length) / (resourceFilters.resourcePageSize || 25))),
        degreeRows = [],
        focusDepartmentId = null
    } = resourceFilters;
    const coursesByDepartment = degreeRows === null ? null : groupCoursesByDepartment(degreeRows);
    const pickableCourses = pickableDegreeCourses(departments, degreeRows || []);

    const resourceFilterFields = `<input type="hidden" name="resourceSearch" value="${escapeHtml(resourceSearch)}">
        <input type="hidden" name="resourceVisibility" value="${escapeHtml(resourceVisibility)}">
        <input type="hidden" name="resourceStatus" value="${escapeHtml(resourceStatus)}">
        <input type="hidden" name="resourcePage" value="${resourcePage}">`;

    const resourceStart = totalResources ? (resourcePage - 1) * resourcePageSize + 1 : 0;
    const resourceEnd = Math.min(resourcePage * resourcePageSize, totalResources);
    const resourcePaginationLink = targetPage => {
        const params = new URLSearchParams();
        if (resourceSearch) params.set('resourceSearch', resourceSearch);
        if (resourceVisibility !== 'all') params.set('resourceVisibility', resourceVisibility);
        if (resourceStatus !== 'all') params.set('resourceStatus', resourceStatus);
        params.set('resourcePage', String(targetPage));
        return `/team/admin/settings?${params}#link-access`;
    };

    const activeUniversities = universities.filter(university => university.active);
    const activeFaculties = faculties.filter(faculty => faculty.active && faculty.university_active);
    const universityOptions = activeUniversities.map(university =>
        `<option value="${escapeHtml(String(university.id))}">${escapeHtml(university.name)}</option>`
    ).join('');
    const facultyOptions = activeFaculties.map(faculty =>
        `<option value="${escapeHtml(String(faculty.id))}">${escapeHtml(faculty.university)} → ${escapeHtml(faculty.name)}</option>`
    ).join('');

    const universityRows = universities.length
        ? universities.map(university => `<li class="admin-department-row" data-search="${escapeHtml(university.name.toLowerCase())}">
            <div class="admin-row-main">
                <strong>${escapeHtml(university.name)}</strong>
                ${university.is_uovt ? '<span class="admin-status is-active">Home university</span>' : ''}
                <span class="admin-status ${university.active ? 'is-active' : 'is-inactive'}">${university.active ? 'Active' : 'Inactive'}</span>
                <small>${escapeHtml(String(university.faculty_count))} faculties · ${escapeHtml(String(university.student_count))} students</small>
            </div>
            <div class="admin-row-actions">
                <form method="POST" action="/team/admin/settings">
                    <input type="hidden" name="action" value="toggle-university">
                    <input type="hidden" name="id" value="${escapeHtml(String(university.id))}">
                    <input type="hidden" name="active" value="${university.active ? 'false' : 'true'}">
                    <button class="admin-secondary-button" type="submit" ${university.is_uovt && university.active ? 'disabled title="The home university must stay active"' : ''}>${university.active ? 'Deactivate' : 'Activate'}</button>
                </form>
                <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Delete this university? It must not contain faculties or student accounts.')">
                    <input type="hidden" name="action" value="delete-university">
                    <input type="hidden" name="id" value="${escapeHtml(String(university.id))}">
                    <button class="admin-danger-button" type="submit" ${university.is_uovt || Number(university.faculty_count) || Number(university.student_count) ? 'disabled title="Move or delete its faculties and users first"' : ''}>Delete</button>
                </form>
            </div>
        </li>`).join('')
        : '<li class="admin-empty-state">No universities yet. Add the first one to get started.</li>';

    const facultyRows = faculties.length
        ? faculties.map(faculty => `<li class="admin-department-row admin-faculty-row" data-search="${escapeHtml(`${faculty.university} ${faculty.name}`.toLowerCase())}">
            <div class="admin-row-main">
                <strong>${escapeHtml(faculty.name)}</strong>
                <span class="admin-row-subtitle">${escapeHtml(faculty.university)}</span>
                <span class="admin-status ${faculty.active ? 'is-active' : 'is-inactive'}">${faculty.active ? 'Active' : 'Inactive'}</span>
                <small>${escapeHtml(String(faculty.department_count))} departments</small>
            </div>
            <div class="admin-row-actions">
                <form method="POST" action="/team/admin/settings">
                    <input type="hidden" name="action" value="toggle-faculty">
                    <input type="hidden" name="id" value="${escapeHtml(String(faculty.id))}">
                    <input type="hidden" name="active" value="${faculty.active ? 'false' : 'true'}">
                    <button class="admin-secondary-button" type="submit">${faculty.active ? 'Deactivate' : 'Activate'}</button>
                </form>
                <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Delete this faculty? It must not contain departments.')">
                    <input type="hidden" name="action" value="delete-faculty">
                    <input type="hidden" name="id" value="${escapeHtml(String(faculty.id))}">
                    <button class="admin-danger-button" type="submit" ${Number(faculty.department_count) ? 'disabled title="Delete its departments first"' : ''}>Delete</button>
                </form>
            </div>
        </li>`).join('')
        : '<li class="admin-empty-state">No faculties yet. Add the first one above, and its departments can follow.</li>';

    const requestRows = pendingRequests.length
        ? pendingRequests.map(request => `<li class="admin-department-row" data-search="${escapeHtml(`${request.university_name} ${request.faculty_name} ${request.department_name} ${request.submitted_by}`.toLowerCase())}">
            <div class="admin-row-main">
                <strong>${escapeHtml(request.university_name)}</strong>
                <span class="admin-row-subtitle">${escapeHtml(request.faculty_name)} → ${escapeHtml(request.department_name)}</span>
                <span class="admin-status is-inactive">Pending verification</span>
                <small>${escapeHtml(String(request.student_count))} student account(s) · first request by ${escapeHtml(request.submitted_by)}</small>
            </div>
            <div class="admin-row-actions">
                <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Verify these campus details and add or reuse the matching university, faculty, and department?')">
                    <input type="hidden" name="action" value="review-organization-request">
                    <input type="hidden" name="id" value="${escapeHtml(String(request.id))}">
                    <input type="hidden" name="decision" value="approve">
                    <button class="admin-secondary-button" type="submit">Approve &amp; match</button>
                </form>
                <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Reject this campus request? Students can correct and resubmit.')">
                    <input type="hidden" name="action" value="review-organization-request">
                    <input type="hidden" name="id" value="${escapeHtml(String(request.id))}">
                    <input type="hidden" name="decision" value="reject">
                    <button class="admin-danger-button" type="submit">Reject</button>
                </form>
            </div>
        </li>`).join('')
        : '<li class="admin-empty-state">No campus requests are waiting. You are all caught up.</li>';

    const departmentRows = departments.length
        ? departments.map(department => `<li class="admin-department-row admin-managed-department"${focusDepartmentId === Number(department.id) ? ' data-focus' : ''} data-search="${escapeHtml(`${department.university} ${department.faculty} ${department.name}`.toLowerCase())}">
            <div class="admin-row-main">
                <strong>${escapeHtml(department.name)}</strong>
                <span class="admin-row-subtitle">${escapeHtml(department.university)} → ${escapeHtml(department.faculty)}</span>
                <span class="admin-status ${department.active && department.faculty_active && department.university_active ? 'is-active' : 'is-inactive'}">${department.active && department.faculty_active && department.university_active ? 'Active' : 'Inactive'}</span>
                <small>${escapeHtml(String(department.student_count))} students · ${escapeHtml(String(department.resource_count))} links</small>
            </div>
            <div class="admin-row-actions">
                <form method="POST" action="/team/admin/settings">
                    <input type="hidden" name="action" value="toggle-department">
                    <input type="hidden" name="id" value="${escapeHtml(String(department.id))}">
                    <input type="hidden" name="active" value="${department.active ? 'false' : 'true'}">
                    <button class="admin-secondary-button" type="submit" ${!department.faculty_active || !department.university_active ? 'disabled title="Activate the university and faculty first"' : ''}>${department.active ? 'Deactivate' : 'Activate'}</button>
                </form>
                <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Delete this department? It must not contain students or resource links.')">
                    <input type="hidden" name="action" value="delete-department">
                    <input type="hidden" name="id" value="${escapeHtml(String(department.id))}">
                    <button class="admin-danger-button" type="submit" ${Number(department.student_count) || Number(department.resource_count) ? 'disabled title="Move students and links before deleting"' : ''}>Delete</button>
                </form>
            </div>
            ${renderDegreeCourses(department, coursesByDepartment === null ? null : (coursesByDepartment.get(String(department.id)) || []), { open: focusDepartmentId === Number(department.id) })}
        </li>`).join('')
        : '<li class="admin-empty-state">No departments yet. Add a faculty first, then its departments.</li>';

    const resourceRows = resources.length
        ? resources.map(resource => {
            const selectedIds = new Set((resource.department_ids || []).map(String));
            const departmentChecks = departments
                .filter(department => department.active && department.faculty_active && department.university_active)
                .map(department => `<label class="admin-choice">
                    <input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}" ${selectedIds.has(String(department.id)) ? 'checked' : ''}>
                    <span>${escapeHtml(department.university)} → ${escapeHtml(department.faculty)} — ${escapeHtml(department.name)}</span>
                </label>`).join('');
            const scopeNames = Array.isArray(resource.scope_names) ? resource.scope_names : [];
            const courseIds = new Set((resource.degree_course_ids || []).map(String));
            const mode = resource.visible_to_all_departments ? 'public'
                : (!resource.department_names.length && courseIds.size && pickableCourses.length) ? 'course' : 'selected';
            const audienceNames = [...resource.department_names, ...scopeNames];
            const audience = resource.visible_to_all_departments
                ? 'Public · all registered students'
                : audienceNames.length
                    ? audienceNames.map(escapeHtml).join(', ')
                    : 'No departments assigned';
            const searchable = `${resource.category} semester ${resource.semester} ${resource.subject_title} ${resource.link_label} ${resource.link_url} ${audience}`.toLowerCase();
            const linkTypes = [
                ['yt', 'YouTube'],
                ['telegram', 'Telegram'],
                ['drive', 'Google Drive'],
                ['whatsapp', 'WhatsApp'],
                ['default', 'Other link']
            ].map(([value, label]) => `<option value="${value}" ${resource.link_type === value ? 'selected' : ''}>${label}</option>`).join('');
            return `<article class="admin-resource-card${resource.active ? '' : ' is-resource-inactive'}" data-search="${escapeHtml(searchable)}" data-visibility="${mode === 'public' ? 'public' : 'selected'}" data-active="${resource.active ? 'active' : 'inactive'}">
                <details>
                    <summary>
                        <span class="admin-resource-summary-main">
                            <span class="admin-resource-meta">${escapeHtml(RESOURCE_CATEGORY_LABELS[resource.category] || resource.category)} · Semester ${escapeHtml(String(resource.semester))}</span>
                            <strong>${escapeHtml(resource.subject_title)}</strong>
                            <span class="admin-current-audience">${audience}</span>
                        </span>
                        <span class="admin-expand-label">${resource.active ? 'Manage link' : 'Inactive · Manage link'}</span>
                    </summary>
                    <div class="admin-resource-content">
                        <span class="admin-resource-status ${resource.active ? 'is-active' : 'is-inactive'}">${resource.active ? 'Visible to students' : 'Hidden from students'}</span>
                        <a class="admin-resource-preview" href="${escapeHtml(resource.link_url)}" target="_blank" rel="noopener noreferrer">Open current link in a new tab ↗</a>
                        <form method="POST" action="/team/admin/settings" class="admin-resource-edit">
                            <input type="hidden" name="action" value="update-resource-details">
                            <input type="hidden" name="resourceId" value="${escapeHtml(String(resource.id))}">
                            ${resourceFilterFields}
                            <label>Subject name
                                <input name="subjectTitle" maxlength="120" value="${escapeHtml(resource.subject_title)}" required>
                            </label>
                            <label>Link name
                                <input name="linkLabel" maxlength="100" value="${escapeHtml(resource.link_label)}" required>
                            </label>
                            <label>Link type
                                <select name="linkType">${linkTypes}</select>
                            </label>
                            <label>HTTPS address
                                <input name="linkUrl" type="url" inputmode="url" maxlength="2048" value="${escapeHtml(resource.link_url)}" required>
                            </label>
                            <div class="admin-resource-actions">
                                <button class="admin-button" type="submit">Save link details</button>
                            </div>
                        </form>
                        <form method="POST" action="/team/admin/settings" class="admin-resource-access">
                            <input type="hidden" name="action" value="update-visibility">
                            <input type="hidden" name="resourceId" value="${escapeHtml(String(resource.id))}">
                            ${resourceFilterFields}
                            <fieldset class="admin-visibility">
                                <legend>Who can see this link?</legend>
                                <label class="admin-choice">
                                    <input type="radio" name="visibilityMode" value="public" ${mode === 'public' ? 'checked' : ''}>
                                    <span>Public — all registered students, including other universities</span>
                                </label>
                                <label class="admin-choice">
                                    <input type="radio" name="visibilityMode" value="selected" ${mode === 'selected' ? 'checked' : ''}>
                                    <span>Selected departments only</span>
                                </label>
                                <div class="admin-department-choices" ${mode === 'selected' ? '' : 'hidden'}>
                                    ${departmentChecks || '<p>No active departments available.</p>'}
                                </div>
                                ${pickableCourses.length ? `<label class="admin-choice">
                                    <input type="radio" name="visibilityMode" value="course" ${mode === 'course' ? 'checked' : ''}>
                                    <span>Selected degree courses only</span>
                                </label>
                                ${renderCoursePicker(pickableCourses, courseIds, { hidden: mode !== 'course' })}` : ''}
                            </fieldset>
                            <button class="admin-secondary-button" type="submit">Save access</button>
                        </form>
                        <div class="admin-resource-actions admin-resource-management">
                            <form method="POST" action="/team/admin/settings">
                                <input type="hidden" name="action" value="toggle-resource">
                                <input type="hidden" name="resourceId" value="${escapeHtml(String(resource.id))}">
                                <input type="hidden" name="active" value="${resource.active ? 'false' : 'true'}">
                                ${resourceFilterFields}
                                <button class="admin-secondary-button" type="submit">${resource.active ? 'Deactivate link' : 'Reactivate link'}</button>
                            </form>
                            <form method="POST" action="/team/admin/settings" onsubmit="return confirm('Permanently delete this link and its department access settings? This cannot be undone.')">
                                <input type="hidden" name="action" value="delete-resource">
                                <input type="hidden" name="resourceId" value="${escapeHtml(String(resource.id))}">
                                ${resourceFilterFields}
                                <button class="admin-danger-button" type="submit">Delete link</button>
                            </form>
                        </div>
                    </div>
                </details>
            </article>`;
        }).join('')
        : `<p class="admin-empty-state">${resourceSearch || resourceVisibility !== 'all' || resourceStatus !== 'all' ? 'No resource links match your search or filter.' : 'No resource links have been saved yet.'}</p>`;

    const categoryRows = categories.map(category => `<li class="admin-department-row">
        <div class="admin-row-main"><strong>${escapeHtml(category.icon)} ${escapeHtml(category.label)}</strong>
            <small>${category.system_category ? 'Built-in category' : 'Custom category'} · ${category.active ? 'Visible' : 'Hidden'}</small></div>
        <div class="admin-row-actions">
            <form method="POST" action="/team/admin/settings" class="admin-inline-category-form">
                <input type="hidden" name="action" value="update-resource-category">
                <input type="hidden" name="slug" value="${escapeHtml(category.slug)}">
                <input name="label" maxlength="80" value="${escapeHtml(category.label)}" required>
                <input name="icon" maxlength="4" value="${escapeHtml(category.icon)}" aria-label="Category icon">
                <button class="admin-secondary-button" type="submit">Save</button>
            </form>
            ${category.system_category ? '' : `<form method="POST" action="/team/admin/settings">
                <input type="hidden" name="action" value="toggle-resource-category">
                <input type="hidden" name="slug" value="${escapeHtml(category.slug)}">
                <input type="hidden" name="active" value="${category.active ? 'false' : 'true'}">
                <button class="admin-secondary-button" type="submit">${category.active ? 'Hide' : 'Show'}</button>
            </form>`}
        </div>
    </li>`).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Universities & links')}
</head>
<body>
    ${adminTopbar('settings')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-settings-container">
        <h1>Universities &amp; settings</h1>
        <nav class="admin-subnav" aria-label="On this page"><a href="#organization-requests">Campus requests</a><a href="#manage-organization">Faculties &amp; departments</a><a href="#document-categories">Document categories</a><a href="#link-access">Manage links</a></nav>
        ${message ? `<div class="admin-alert ${messageType}" role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</div>` : ''}
        <section class="admin-settings-section" id="manage-organization">
            <h2>Faculties and departments</h2>
            <p>Add a university, then faculties and departments underneath it. When a student selects a department, their university and faculty are saved automatically. Public links are visible to all registered students, including other universities.</p>
            <p class="admin-relations"><strong>How it fits together:</strong> a university has one or more faculties · a faculty has one or more departments · a department has one or more degree courses. A department is one degree course until you add more under it (open <em>Manage departments</em> below).</p>
            <div class="admin-setup-grid">
                <form method="POST" action="/team/admin/settings" class="admin-add-department">
                    <input type="hidden" name="action" value="add-university">
                    <div class="admin-form-group">
                        <label for="universityName">New university</label>
                        <input id="universityName" name="name" maxlength="100" placeholder="e.g. University name" required>
                    </div>
                    <button class="admin-button" type="submit">Add university</button>
                </form>
                <form method="POST" action="/team/admin/settings" class="admin-add-department">
                    <input type="hidden" name="action" value="add-faculty">
                    <div class="admin-form-group">
                        <label for="facultyUniversityId">University</label>
                        <select id="facultyUniversityId" name="universityId" required>
                            <option value="" selected disabled>Choose a university</option>
                            ${universityOptions}
                        </select>
                    </div>
                    <div class="admin-form-group">
                        <label for="facultyName">New faculty</label>
                        <input id="facultyName" name="name" maxlength="80" placeholder="e.g. Faculty of Information Technology" required>
                    </div>
                    <button class="admin-button" type="submit">Add faculty</button>
                </form>
                <form method="POST" action="/team/admin/settings" class="admin-add-department">
                    <input type="hidden" name="action" value="add-department">
                    <div class="admin-form-group">
                        <label for="facultyId">Faculty</label>
                        <select id="facultyId" name="facultyId" required>
                            <option value="" selected disabled>Choose a faculty</option>
                            ${facultyOptions}
                        </select>
                    </div>
                    <div class="admin-form-group">
                        <label for="departmentName">New department name</label>
                        <input id="departmentName" name="name" maxlength="80" placeholder="e.g. Software Engineering" required>
                    </div>
                    <button class="admin-button" type="submit" ${activeFaculties.length ? '' : 'disabled'}>Add department</button>
                </form>
            </div>
            <details class="admin-manage-group" id="organization-requests" ${pendingRequests.length ? 'open' : ''}>
                <summary>Pending campus requests <span>${pendingRequests.length}</span></summary>
                <p class="admin-review-help">Approving a request reuses matching existing entries or creates only the missing university/faculty/department. Matching student accounts are linked automatically.</p>
                <div class="admin-list-toolbar">
                    <label>Find a request<input type="search" data-search-list="requests" placeholder="Search campus, faculty, or department"></label>
                    <p data-list-count="requests" aria-live="polite"></p>
                </div>
                <ul class="admin-department-list" data-paginated-list="requests">${requestRows}</ul>
                <div class="admin-pagination" data-pagination="requests"></div>
            </details>
            <details class="admin-manage-group">
                <summary>Manage universities <span>${universities.length}</span></summary>
                <div class="admin-list-toolbar">
                    <label>Find a university<input type="search" data-search-list="universities" placeholder="Type a university name"></label>
                    <p data-list-count="universities" aria-live="polite"></p>
                </div>
                <ul class="admin-department-list" data-paginated-list="universities">${universityRows}</ul>
                <div class="admin-pagination" data-pagination="universities"></div>
            </details>
            <details class="admin-manage-group">
                <summary>Manage faculties <span>${faculties.length}</span></summary>
                <div class="admin-list-toolbar">
                    <label>Find a faculty<input type="search" data-search-list="faculties" placeholder="Type a faculty name"></label>
                    <p data-list-count="faculties" aria-live="polite"></p>
                </div>
                <ul class="admin-department-list" data-paginated-list="faculties">${facultyRows}</ul>
                <div class="admin-pagination" data-pagination="faculties"></div>
            </details>
            <details class="admin-manage-group"${focusDepartmentId ? ' open' : ''}>
                <summary>Manage departments <span>${departments.length}</span></summary>
                <div class="admin-list-toolbar">
                    <label>Find a department<input type="search" data-search-list="departments" placeholder="Search faculty or department"></label>
                    <p data-list-count="departments" aria-live="polite"></p>
                </div>
                <ul class="admin-department-list" data-paginated-list="departments">${departmentRows}</ul>
                <div class="admin-pagination" data-pagination="departments"></div>
            </details>
        </section>
        <section class="admin-settings-section" id="document-categories">
            <h2>Document categories</h2>
            <p>Create categories such as Student Handbooks, Academic Notices, Forms, or other document groups. These categories appear under Learning Library for students.</p>
            <form method="POST" action="/team/admin/settings" class="admin-add-department admin-category-add-form">
                <input type="hidden" name="action" value="add-resource-category">
                <div class="admin-form-group"><label for="resourceCategoryLabel">Category name</label><input id="resourceCategoryLabel" name="label" maxlength="80" placeholder="e.g. Academic notices" required></div>
                <div class="admin-form-group"><label for="resourceCategoryIcon">Icon</label><input id="resourceCategoryIcon" name="icon" maxlength="4" value="▤" required></div>
                <button class="admin-button" type="submit">Add category</button>
            </form>
            <div class="admin-list-scroll">
                <ul class="admin-department-list">${categoryRows || '<li class="admin-empty-state">No categories configured.</li>'}</ul>
            </div>
        </section>
        <section class="admin-settings-section" id="link-access">
            <h2>Manage resource links</h2>
            <p>Rename links, change their type or address, manage department visibility, pause and restore links, or permanently delete them. Changes are saved only when you choose an action.</p>
            <form method="GET" action="/team/admin/settings#link-access" class="admin-list-toolbar admin-resource-toolbar" id="resourceFilterForm">
                <label>Search links<input id="resourceSearch" name="resourceSearch" type="search" placeholder="Subject, category or link label" value="${escapeHtml(resourceSearch)}"></label>
                <label>Visibility
                    <select id="resourceVisibilityFilter" name="resourceVisibility">
                        <option value="all"${resourceVisibility === 'all' ? ' selected' : ''}>All links</option>
                        <option value="public"${resourceVisibility === 'public' ? ' selected' : ''}>Public</option>
                        <option value="selected"${resourceVisibility === 'selected' ? ' selected' : ''}>Selected departments</option>
                    </select>
                </label>
                <label>Link status
                    <select id="resourceStatusFilter" name="resourceStatus">
                        <option value="all"${resourceStatus === 'all' ? ' selected' : ''}>All links</option>
                        <option value="active"${resourceStatus === 'active' ? ' selected' : ''}>Active links</option>
                        <option value="inactive"${resourceStatus === 'inactive' ? ' selected' : ''}>Deactivated links</option>
                    </select>
                </label>
                <input type="hidden" name="resourcePage" value="1">
                <div class="admin-filter-actions">
                    <button class="admin-button" type="submit">Filter</button>
                    ${resourceSearch || resourceVisibility !== 'all' || resourceStatus !== 'all' ? '<a class="admin-secondary-button" href="/team/admin/settings#link-access">Clear</a>' : ''}
                </div>
                <p id="resourceCount" aria-live="polite">Showing ${resourceStart.toLocaleString()}–${resourceEnd.toLocaleString()} of ${totalResources.toLocaleString()} links</p>
            </form>
            <div class="admin-resource-list" id="resourceList">${resourceRows}</div>
            <nav class="admin-pagination" id="resourcePagination" aria-label="Resource pages">
                ${resourcePageCount > 1 ? `
                    <div class="admin-translation-page-controls">
                        ${resourcePage > 1 ? `<a class="admin-button" href="${escapeHtml(resourcePaginationLink(resourcePage - 1))}">Previous</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Previous</span>'}
                        <span class="admin-translation-page-indicator" aria-current="page">Page ${resourcePage.toLocaleString()} of ${resourcePageCount.toLocaleString()}</span>
                        ${resourcePage < resourcePageCount ? `<a class="admin-button" href="${escapeHtml(resourcePaginationLink(resourcePage + 1))}">Next</a>` : '<span class="admin-button is-disabled" aria-disabled="true">Next</span>'}
                    </div>
                ` : ''}
            </nav>
        </section>
    </main>
    <script>
        function setupPagedList(name, rowSelector, pageSize) {
            const list = document.querySelector('[data-paginated-list="' + name + '"]');
            const search = document.querySelector('[data-search-list="' + name + '"]');
            const count = document.querySelector('[data-list-count="' + name + '"]');
            const pagination = document.querySelector('[data-pagination="' + name + '"]');
            if (!list || !search || !count || !pagination) return;
            const rows = [...list.querySelectorAll(rowSelector)];
            const focusIndex = rows.findIndex(row => row.hasAttribute('data-focus'));
            let page = focusIndex > 0 ? Math.floor(focusIndex / pageSize) : 0;
            function render() {
                const query = search.value.trim().toLocaleLowerCase();
                const matched = rows.filter(row => (row.dataset.search || '').includes(query));
                const pages = Math.max(1, Math.ceil(matched.length / pageSize));
                page = Math.min(page, pages - 1);
                rows.forEach(row => row.hidden = true);
                matched.slice(page * pageSize, (page + 1) * pageSize).forEach(row => row.hidden = false);
                count.textContent = matched.length + (matched.length === 1 ? ' result' : ' results');
                pagination.innerHTML = '';
                if (pages < 2) return;
                const previous = document.createElement('button');
                previous.type = 'button';
                previous.textContent = 'Previous';
                previous.disabled = page === 0;
                previous.addEventListener('click', () => { page--; render(); });
                const label = document.createElement('span');
                label.textContent = 'Page ' + (page + 1) + ' of ' + pages;
                const next = document.createElement('button');
                next.type = 'button';
                next.textContent = 'Next';
                next.disabled = page >= pages - 1;
                next.addEventListener('click', () => { page++; render(); });
                pagination.append(previous, label, next);
            }
            search.addEventListener('input', () => { page = 0; render(); });
            render();
            if (focusIndex >= 0) rows[focusIndex].scrollIntoView({ block: 'center' });
        }

        setupPagedList('universities', 'li', 10);
        setupPagedList('requests', 'li', 10);
        setupPagedList('faculties', 'li', 10);
        setupPagedList('departments', 'li', 15);

        const visibilityFilter = document.getElementById('resourceVisibilityFilter');
        const statusFilter = document.getElementById('resourceStatusFilter');
        if (visibilityFilter) visibilityFilter.addEventListener('change', () => visibilityFilter.form?.submit());
        if (statusFilter) statusFilter.addEventListener('change', () => statusFilter.form?.submit());

        document.querySelectorAll('.admin-resource-access').forEach(form => {
            const radios = form.querySelectorAll('input[name="visibilityMode"]');
            const choices = form.querySelector('.admin-department-choices');
            const courseChoices = form.querySelector('.admin-course-choices');
            // One list on (its boxes are sent, the first is required while none is ticked), the others off.
            function arm(box, active) {
                if (!box) return;
                box.hidden = !active;
                const inputs = [...box.querySelectorAll('input[type="checkbox"]')];
                const hasSelection = inputs.some(input => input.checked);
                inputs.forEach((input, index) => {
                    input.disabled = !active;
                    input.required = active && index === 0 && !hasSelection;
                });
            }
            function updateChoices() {
                const mode = form.querySelector('input[name="visibilityMode"]:checked').value;
                arm(choices, mode === 'selected');
                arm(courseChoices, mode === 'course');
            }
            radios.forEach(radio => radio.addEventListener('change', updateChoices));
            choices.addEventListener('change', updateChoices);
            if (courseChoices) courseChoices.addEventListener('change', updateChoices);
            updateChoices();
        });
    </script>
</body>
</html>`;
}


function normalizeName(value, maxLength = 80) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length > 0 && name.length <= maxLength && !/[\r\n]/.test(name) ? name : null;
}

function normalizeHttpsUrl(value) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try {
        const url = new URL(value.trim());
        return url.protocol === 'https:' && url.hostname ? url.toString() : null;
    } catch {
        return null;
    }
}

function normalizeDepartmentIds(value) {
    const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
    return [...new Set(values.filter(item => typeof item === 'string' && /^\d+$/.test(item)))];
}

function parsePositiveId(value) {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseActiveValue(value) {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return null;
}
