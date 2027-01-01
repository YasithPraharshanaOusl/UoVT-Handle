import { resolveResourcePlatform } from '../../../pages/js/resource-link-platform.js';
import { addExtras } from '../../../lib/library-extras.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { recordAdminAudit } from '../../../lib/admin-audit.js';
import { readPeriod } from '../../../lib/library-period.js';
import { adminErrorPage } from '../../../lib/admin-layout.js';
import { DEGREE_COURSE_ACTIONS, runDegreeCourseAction } from '../../../lib/degree-course-admin.js';
import { RENAME_ACTION, runRenameAction } from '../../../lib/organization-rename.js';
import { settingsSectionOf } from '../../../lib/admin-settings-sections.js';
import { pickableDegreeCourses, chosenCourseIds } from '../../../lib/resource-audience.js';
import { ORG_BULK_ACTION, runOrgBulkAction } from '../../../lib/org-bulk-actions.js';
import { renderOrgPage } from '../../../lib/admin-org-pages.js';
import { renderLinksPage } from '../../../lib/admin-links-page.js';
import { siteTermLabel } from '../../../lib/term-structure.js';
import { readBatch, NO_BATCH } from '../../../lib/resource-batch.js';
import { readSubjectImage } from '../../../lib/subject-image.js';
import { resolveAudienceFilter, readSemesterFilter } from '../../../lib/resource-audience-filter.js';
import { readSort } from '../../../lib/resource-sort.js';
import { BULK_AUDIENCE_ACTION } from '../../../lib/resource-audience-change.js';
import { runBulkAudienceAction } from '../../../lib/admin-links-bulk-action.js';
import { placeChoices, placeNames } from '../../../lib/admin-links-bulk.js';
import { LINK_CHECK_NOTICES, linkCheckNoticeKey, linksAddress, readLinkCheckNotice } from '../../../lib/admin-link-check-notice.js';

export default async function (req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).send('Method not allowed.');
        }
        await store.initialize();
        const where = settingsSectionOf(req.params?.action);

        let message = '';
        let messageType = '';
        let focusDepartmentId = null;
        // "Change who sees these links" needs the organisation and the list's filters first, so it runs below, once they are known.
        const bulkAudience = req.method === 'POST' && req.body?.action === BULK_AUDIENCE_ACTION;
        if (req.method === 'POST') {
            const action = req.body?.action;
            if (bulkAudience) {
                // (runs below)
            } else if (DEGREE_COURSE_ACTIONS.includes(action)) {
                if (await adminMay(req, store, 'admin.handbooks.manage')) {
                    ({ message, messageType, departmentId: focusDepartmentId } = await runDegreeCourseAction(store, req.body));
                } else {
                    [message, messageType] = ['This account may not manage degree courses.', 'error'];
                }
            } else if (action === ORG_BULK_ACTION) {
                if (req.body?.kind === 'degree' && !await adminMay(req, store, 'admin.handbooks.manage')) {
                    [message, messageType] = ['This account may not manage degree courses.', 'error'];
                } else {
                    ({ message, messageType } = await runOrgBulkAction(store, req.body, await adminUsername(store) || 'admin'));
                }
            } else if (action === 'review-organization-request') {
                const id = parsePositiveId(req.body?.id);
                const approved = req.body?.decision === 'approve';
                if (!id || !['approve', 'reject'].includes(req.body?.decision)) {
                    [message, messageType] = ['Organization request details are invalid.', 'error'];
                } else {
                    try {
                        if (await store.reviewOrganizationRequest(id, approved, (await adminUsername(req.app.locals.portalStore) || 'admin'))) {
                            [message, messageType] = [approved ? 'Campus, faculty, and department verified. Matching pending student accounts have been linked to the approved options.' : 'Organization request rejected. The student can correct and resubmit the details.', 'success'];
                        } else {
                            [message, messageType] = ['This organization request was already reviewed or could not be found.', 'error'];
                        }
                    } catch (error) {
                        console.error('Organization request review failed:', error);
                        [message, messageType] = ['The request could not be reviewed. No changes were saved; check the server log and try again.', 'error'];
                    }
                }
            } else if (action === RENAME_ACTION) {
                ({ message, messageType } = await runRenameAction(store, req.body, await adminUsername(store) || 'admin'));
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
                    [message, messageType] = ['The home university cannot be deactivated.', 'error'];
                }
            } else if (action === 'delete-university') {
                const id = parsePositiveId(req.body?.id);
                if (!id) {
                    [message, messageType] = ['University ID is invalid.', 'error'];
                } else if (await store.deleteUniversity(id)) {
                    [message, messageType] = ['Unused university deleted.', 'success'];
                } else {
                    [message, messageType] = ['The home university or a university with faculties or users cannot be deleted. Move them first.', 'error'];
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
                const linkUrl = normalizeHttpsUrl(req.body?.linkUrl);
                const linkType = resolveResourcePlatform(linkUrl, req.body?.linkType);
                const category = typeof req.body?.category === 'string' ? req.body.category : '';
                const period = readPeriod(String(req.body?.semester ?? ''));
                const semester = period === null ? '' : String(period); // '0' = COM, 1-8 / 10-17 = academic terms, '9' = Pre-acad
                const knownCategories = await store.getResourceCategories({ includeInactive: true });
                const batchRead = readBatch(req.body?.batch);
                // The picture of the subject (S-08): an address wins over the sample; both empty means the default picture.
                const imageRead = readSubjectImage(String(req.body?.subjectImageUrl || '').trim() || String(req.body?.subjectImageSample || ''));
                const imageChanged = imageRead.ok && (imageRead.value || null) !== (String(req.body?.subjectImageWas || '').trim() || null);
                if (!batchRead.ok) {
                    [message, messageType] = [batchRead.error, 'error'];
                } else if (!imageRead.ok) {
                    [message, messageType] = [imageRead.error, 'error'];
                } else if (!resourceId || !subjectTitle || !linkLabel || !['yt', 'telegram', 'drive', 'whatsapp', 'default'].includes(linkType) || !linkUrl
                    || !knownCategories.some(item => item.slug === category) || !semester) {
                    [message, messageType] = ['Enter a valid category, study period, subject, link name, link type, and secure HTTPS address.', 'error'];
                } else {
                    try {
                        if (await store.updateResourceDetails(resourceId, { subjectTitle, linkType, linkLabel, linkUrl, category, semester, batch: batchRead.value })) {
                            // Only when the picture was changed in this form, so a link whose own picture is empty does not wipe the picture its sister links have.
                            if (imageChanged) await store.setSubjectImage?.(category, semester, subjectTitle, imageRead.value);
                            [message, messageType] = ['Link details updated.', 'success'];
                        } else {
                            [message, messageType] = ['This resource link could not be found.', 'error'];
                        }
                    } catch (error) {
                        console.error('Resource details update failed:', error);
                        [message, messageType] = ['These details could not be saved. Check for an existing duplicate link and try again.', 'error'];
                    }
                }
            } else if (action === 'check-links') {
                // The answer is a redirect to the plain list (lib/admin-link-check-notice.js). A page that is the answer to this form would
                // start another check every time the browser sends the form again, which a page reloading itself did after every check.
                let result = null;
                try { result = await req.app.locals.linkCheckJob?.start(); } catch (error) { console.error('Link check could not be started:', error); }
                const notice = linkCheckNoticeKey(result);
                [message, messageType] = LINK_CHECK_NOTICES[notice];
                // only a check that really began is written to the audit log (not "already running", not "nothing to check")
                if (notice === 'check-started') await recordAdminAudit(store, 'settings', req.body, { message, messageType }, await adminUsername(store));
                return res.redirect(303, linksAddress(settingsSectionOf('links').path, req.body, notice));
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
                const validMode = ['public', 'admin', 'selected', 'course'].includes(mode);
                const validSelection = mode === 'public' || mode === 'admin' || (
                    mode === 'selected'
                    && departmentIds.length > 0
                    && departmentIds.every(id => departments.some(department => String(department.id) === id))
                ) || (mode === 'course' && Boolean(degreeCourseIds) && degreeCourseIds.length > 0);
                if (!resourceId || !validMode || !validSelection) {
                    [message, messageType] = ['Choose Public, Only admin, or select at least one active department or degree course.', 'error'];
                } else if (await store.updateResourceVisibility(resourceId, {
                    all: mode === 'public',
                    adminOnly: mode === 'admin',
                    departmentIds: mode === 'selected' ? departmentIds : [],
                    degreeCourseIds: mode === 'course' ? degreeCourseIds : []
                })) {
                    [message, messageType] = ['Link visibility saved.', 'success'];
                } else {
                    [message, messageType] = ['Resource not found.', 'error'];
                }
            } else if (action === 'add-resource-category') {
                const sw = req.body?.semesterWise !== undefined ? req.body.semesterWise === 'true' : undefined;
                const category = await store.addResourceCategory(req.body?.label, req.body?.icon, { semesterWise: sw, iconType: req.body?.icon_type, iconValue: req.body?.icon_value });
                [message, messageType] = category
                    ? ['Document category added.', 'success']
                    : ['Enter a unique category name between 2 and 80 characters.', 'error'];
            } else if (action === 'update-resource-category') {
                const slug = typeof req.body?.slug === 'string' ? req.body.slug : '';
                const sw = req.body?.semesterWise !== undefined ? req.body.semesterWise === 'true' : undefined;
                const category = await store.updateResourceCategory(slug, req.body?.label, req.body?.icon, sw, { iconType: req.body?.icon_type, iconValue: req.body?.icon_value });
                [message, messageType] = category
                    ? ['Document category updated.', 'success']
                    : ['This category could not be updated.', 'error'];
            } else if (action === 'delete-resource-category') {
                const slug = typeof req.body?.slug === 'string' ? req.body.slug : '';
                [message, messageType] = slug && await store.deleteResourceCategory(slug)
                    ? ['Document category deleted.', 'success']
                    : ['This category still has links, so it cannot be deleted. Hide it instead, or move or delete its links first.', 'error'];
            } else if (action === 'toggle-resource-category') {
                const slug = typeof req.body?.slug === 'string' ? req.body.slug : '';
                const active = parseActiveValue(req.body?.active);
                const changed = active !== null && await store.setResourceCategoryActive(slug, active);
                [message, messageType] = changed
                    ? [active ? 'Document category activated.' : 'Document category hidden from students.', 'success']
                    : ['This category was not changed.', 'error'];
            } else if (action === 'reorder-resource-categories') {
                // The Document categories page sends the whole order after a drag (fetch, `ajax=1`) and wants a short JSON answer.
                const order = typeof req.body?.order === 'string' ? req.body.order.split(',') : [];
                const saved = await store.reorderResourceCategories(order);
                [message, messageType] = saved ? ['The order students see was saved.', 'success'] : ['The order could not be saved. Reload the page and try again.', 'error'];
                if (req.body?.ajax === '1') {
                    res.set('Cache-Control', 'no-store');
                    await recordAdminAudit(store, 'settings', req.body, { message, messageType }, await adminUsername(store));
                    return res.status(saved ? 200 : 400).json({ ok: saved, message });
                }
            } else {
                [message, messageType] = ['Unknown admin action.', 'error'];
            }
        }

        // The short note a redirect asked for (?done=check-started after "Check all links").
        if (req.method === 'GET' && where.id === 'links') ({ message, messageType } = readLinkCheckNotice(req.query));
        if (req.method === 'POST' && !bulkAudience) await recordAdminAudit(store, 'settings', req.body, { message, messageType }, await adminUsername(store));

        const filters = req.method === 'POST' ? req.body : req.query;
        const resourceSearch = typeof filters?.resourceSearch === 'string' ? filters.resourceSearch.trim().slice(0, 100) : '';
        const resourceVisibility = ['all', 'public', 'selected', 'admin'].includes(filters?.resourceVisibility) ? filters.resourceVisibility : 'all';
        const resourceStatus = ['all', 'active', 'inactive', 'broken', 'broken-only', 'reported', 'duplicate', 'cross-university'].includes(filters?.resourceStatus) ? filters.resourceStatus : 'all';
        const resourceCover = ['pending','generated','failed','unsupported','fallback','manual'].includes(filters?.resourceCover) ? filters.resourceCover : 'all';
        const resourceSort = readSort(filters?.resourceSort);
        const resourcePage = Math.max(Number(filters?.resourcePage) || 1, 1);
        const resourcePageSize = 25;

        const wantsLinks = where.id === 'links';
        const linkHealth = wantsLinks && typeof store.getLinkHealth === 'function' ? await store.getLinkHealth().catch(() => null) : null;
        // The category and batch filters: a category that is not in the list (an old bookmark) is dropped, and a batch only counts when
        // that category really has it, so the filter can never show an empty page the person cannot get out of.
        const categories = where.id === 'categories' || wantsLinks ? await store.getResourceCategories({ includeInactive: true }) : [];
        const askedCategory = typeof filters?.resourceCategory === 'string' ? filters.resourceCategory : '';
        const resourceCategory = wantsLinks && categories.some(item => item.slug === askedCategory) ? askedCategory : '';
        const batchChoices = resourceCategory ? await store.getResourceBatches(resourceCategory) : { batches: [], withoutBatch: 0 };
        const askedBatch = typeof filters?.resourceBatch === 'string' ? filters.resourceBatch : '';
        const resourceBatch = batchChoices.batches.some(item => item.batch === askedBatch) || (askedBatch === NO_BATCH && batchChoices.batches.length > 0 && batchChoices.withoutBatch > 0) ? askedBatch : '';
        const [universities, faculties, departments, pendingRequests, degreeRows] = await Promise.all([
            store.getUniversities(),
            store.getFaculties(),
            store.getDepartments(),
            store.getPendingOrganizationRequests(),
            // A failed course list must not take the whole page down; the block then says it could not be loaded.
            Promise.resolve().then(() => store.getAllDegreeCourseRows()).catch(error => { console.error('Degree course list failed:', error); return null; })
        ]);

        // Where the link is set: University → Faculty → Department → Degree, checked against the real organisation, and a semester or tab.
        const pickableCourses = pickableDegreeCourses(departments, degreeRows || []);
        const audienceFilter = wantsLinks
            ? resolveAudienceFilter({ universities, faculties, departments, courses: pickableCourses }, {
                university: filters?.resourceUniversity, faculty: filters?.resourceFaculty, department: filters?.resourceDepartment, course: filters?.resourceCourse
            })
            : null;
        const resourceSemester = wantsLinks ? readSemesterFilter(filters?.resourceSemester) : null;
        const resourceFilter = {
            query: resourceSearch, visibility: resourceVisibility, status: resourceStatus, cover: resourceCover, category: resourceCategory, batch: resourceBatch,
            audience: wantsLinks && audienceFilter.level ? { level: audienceFilter.level, id: audienceFilter.id } : null, semester: resourceSemester === null ? '' : String(resourceSemester)
        };
        const placeChoice = wantsLinks ? placeChoices({ universities, faculties, departments, degreeRows: degreeRows || [], pickableCourses }) : null;
        if (bulkAudience) {
            // The ticked links, or every link the list matches ("select all N matching").
            if (wantsLinks) ({ message, messageType } = await runBulkAudienceAction(store, req.body, { names: placeNames(placeChoice), matchFilter: resourceFilter }));
            else [message, messageType] = ['This change is made on the Resource links page.', 'error'];
            await recordAdminAudit(store, 'settings', req.body, { message, messageType }, await adminUsername(store));
        }
        const resourceData = wantsLinks
            ? await store.getAdminResources({ ...resourceFilter, sort: resourceSort, page: resourcePage, pageSize: resourcePageSize, paged: true })
            : [];

        if (wantsLinks) {
            const resources = await addExtras(store, Array.isArray(resourceData) ? resourceData : (resourceData.items || []));
            const total = typeof resourceData.total === 'number' ? resourceData.total : resources.length;
            return res.send(renderLinksPage({ studio: req.path === '/team/resource-studio/library', categories, termLabel: siteTermLabel(degreeRows || []),
                resources, departments, pickableCourses, universities, faculties, placeChoice,
                filters: {
                    search: resourceSearch, visibility: resourceVisibility, status: resourceStatus, cover: resourceCover, sort: resourceSort, category: resourceCategory, batch: resourceBatch, batchChoices, audience: audienceFilter, semester: resourceSemester === null ? '' : String(resourceSemester), pageSize: resourcePageSize, total,
                    page: typeof resourceData.page === 'number' ? resourceData.page : resourcePage,
                    pageCount: typeof resourceData.pageCount === 'number' ? resourceData.pageCount : Math.max(1, Math.ceil(total / resourcePageSize))
                },
                linkHealth, linkJob: req.app.locals.linkCheckJob?.status?.() || null, base: where.path, message, messageType, editId: parsePositiveId(typeof req.query?.edit === 'string' ? req.query.edit : '')
            }));
        }

        return res.send(renderOrgPage(where, {
            universities, faculties, departments, pendingRequests, categories, degreeRows, message, messageType, focusDepartmentId,
            autoAdd: req.method === 'GET' && req.query?.add === '1', query: req.query || {}
        }));
    } catch (error) {
        console.error('Admin settings error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'settings', requestId: req.id, message: 'Admin settings are unavailable. Please try again later.' }));
    }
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
