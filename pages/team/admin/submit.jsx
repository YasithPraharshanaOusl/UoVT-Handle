import { mapImportedCard } from '../../../lib/resource-access-page.js';
import { resolveResourcePlatform } from '../../../pages/js/resource-link-platform.js';
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { periodOptions, readPeriod, readSemesterInput } from '../../../lib/library-period.js';
import { maxConfiguredSemesterCount, semestersFor } from '../../../lib/study-period.js';
import { termLabelOf } from '../../../lib/term-structure.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { pickableDegreeCourses, chosenCourseIds, renderCoursePicker } from '../../../lib/resource-audience.js';
import { cleanIdList } from '../../../lib/resource-scope.js';
import { readBatch, MAX_BATCH_LENGTH } from '../../../lib/resource-batch.js';
import { readSubjectImage, SAMPLE_PICTURES } from '../../../lib/subject-image.js';
import { pageHeader, sectionTabs } from '../../../lib/admin-sections.js';

const LINK_TYPES = ['yt', 'telegram', 'drive', 'whatsapp', 'default'];

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.resources.add')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).send('Method not allowed.');
        }
        if (req.method === 'GET' && req.query?.template === 'csv') {
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="resource-import-template.csv"');
            res.setHeader('Cache-Control', 'no-store');
            return res.send('\uFEFFcategory,semester,title,linkType,label,url,batch,picture\r\nlectureVideo,1,Engineering Mathematics,yt,YouTube Playlist,https://www.youtube.com/playlist?list=example,24,/subject-images/math.svg\r\n');
        }
        await store.initialize();
        // The three reads do not depend on each other, so they start together (about one wait instead of two).
        // When submissions are switched off the two list reads are simply not used.
        const [featureSettings, departments, categories, degreeRows, universities, faculties] = await Promise.all([
            store.getSystemSettings(),
            store.getActiveDepartments(),
            store.getResourceCategories(),
            // A failed course list must not take the page down: the "degree course" choice is then simply not offered.
            typeof store.getAllDegreeCourseRows === 'function'
                ? store.getAllDegreeCourseRows().catch(error => { console.error('Degree course list failed:', error); return []; })
                : [],
            typeof store.getUniversities === 'function'
                ? store.getUniversities().catch(() => [])
                : [],
            typeof store.getFaculties === 'function'
                ? store.getFaculties().catch(() => [])
                : []
        ]);
        const courses = pickableDegreeCourses(departments, degreeRows);
        const semesterLimit = maxConfiguredSemesterCount(degreeRows);
        const placeOf = id => { const own = departments.find(item => String(item.id) === String(id)); return { f: own?.faculty_id, u: own?.university_id }; };
        const termMap = (degreeRows || []).filter(row => row.active !== false).map(row => ({
            c: row.id, d: row.department_id, ...placeOf(row.department_id), l: termLabelOf(row.term_label), n: semestersFor(row.duration_years, row.semesters_per_year ?? 2).length
        }));
        const activeUniversities = (universities || []).filter(u => u.active !== false);
        const activeFaculties = (faculties || []).filter(f => f.active !== false && f.university_active !== false);
        // What the form chose: Common, only admin, a university, a faculty, selected departments, or selected degree courses.
        const audienceOf = body => {
            const mode = body?.visibilityMode;
            if (mode === 'public') return { ok: true, visibility: { all: true, departmentIds: [] } };
            if (mode === 'admin') return { ok: true, visibility: { all: false, adminOnly: true, departmentIds: [] } };
            if (mode === 'university') {
                const universityIds = normalizeDepartmentIds(body?.universityIds);
                const ok = universityIds.length > 0 && universityIds.every(id => activeUniversities.some(u => String(u.id) === id));
                return { ok, visibility: { all: false, departmentIds: [], universityIds: universityIds.map(Number) } };
            }
            if (mode === 'faculty') {
                const facultyIds = normalizeDepartmentIds(body?.facultyIds);
                const ok = facultyIds.length > 0 && facultyIds.every(id => activeFaculties.some(f => String(f.id) === id));
                return { ok, visibility: { all: false, departmentIds: [], facultyIds: facultyIds.map(Number) } };
            }
            if (mode === 'selected') {
                const departmentIds = normalizeDepartmentIds(body?.departmentIds);
                const ok = departmentIds.length > 0 && departmentIds.every(id => departments.some(department => String(department.id) === id));
                return { ok, visibility: { all: false, departmentIds } };
            }
            if (mode === 'course') {
                const degreeCourseIds = chosenCourseIds(body?.degreeCourseIds, courses);
                return { ok: Boolean(degreeCourseIds && degreeCourseIds.length), visibility: { all: false, departmentIds: [], degreeCourseIds: degreeCourseIds || [] } };
            }
            return { ok: false, visibility: { all: false, departmentIds: [] } };
        };
        if (featureSettings.featureSubmissions === false) {
            return res.status(503).send('Resource submissions are temporarily disabled by the developer.');
        }

        // Two pages share this file: one link at a time, or a whole file (server.js sets req.resourceTab for /team/admin/import).
        const importTab = req.resourceTab === 'import';
        let message = ''; let importedLinks = [];
        let messageType = '';
        if (req.method === 'POST') {
            const audience = audienceOf(req.body);
            if (req.body?.action === 'bulk-import') {
                const rows = Array.isArray(req.bulkRows) ? req.bulkRows : [];
                const entries = [];
                const invalidRows = [];
                const defaultSemester = req.body?.defaultPeriodKind === 'common' ? '0'
                    : req.body?.defaultPeriodKind === 'pre-academic' ? '9'
                        : String(req.body?.defaultSemester || '');
                // A batch column in the file wins over the default box; a value that cannot be read makes that row invalid
                // (it is never silently replaced by the default).
                const batchOf = (own, fallback) => { const read = readBatch(own); return !read.ok || read.value ? read : readBatch(fallback); };
                rows.forEach((row, index) => {
                    const batch = batchOf(row.batch, req.body?.defaultBatch);
                    const picture = readSubjectImage(row.picture);
                    const categoryCell = String(row.category ?? '').trim();
                    const semesterCell = String(row.semester ?? '').trim();
                    const parsedSemester = semesterCell ? readSemesterInput(semesterCell) : null;
                    const entry = {
                        category: categoryCell || String(req.body?.defaultCategory || ''),
                        semester: semesterCell
                            ? parsedSemester === null ? '' : String(parsedSemester)
                            : defaultSemester,
                        title: row.title,
                        batch: batch.ok ? batch.value : null,
                        subjectImageUrl: picture.ok ? picture.value : '',
                        link: {
                            type: resolveResourcePlatform(row.url, LINK_TYPES.includes(row.linkType) ? row.linkType : 'default'),
                            label: row.label,
                            url: row.url
                        }
                    };
                    if (!batch.ok) invalidRows.push(`Row ${index + 2}: the batch can use letters, numbers, spaces and / - . only, up to ${MAX_BATCH_LENGTH} characters.`);
                    else if (!picture.ok) invalidRows.push(`Row ${index + 2}: ${picture.error}`);
                    else if (categories.some(category => category.slug === entry.category)
                        && readPeriod(entry.semester) !== null
                        && entry.title && entry.link.label && isValidUrl(entry.link.url)
                        && audience.ok) entries.push(entry);
                    else invalidRows.push(`Row ${index + 2}: invalid category, semester, title, label, URL, or visibility.`);
                });
                const result = entries.length
                    ? await store.bulkSaveResources(entries, audience.visibility, { by: await adminUsername(store) || 'admin', role: 'import' })
                    : { imported: 0, failed: 0, errors: [] };
                if (result.imported && store.setSubjectImage) {
                    const seenPictures = new Set();
                    for (const entry of entries) {
                        if (!entry.subjectImageUrl) continue;
                        const picKey = `${entry.category}\u0000${entry.semester}\u0000${String(entry.title).trim().toLowerCase()}`;
                        if (seenPictures.has(picKey)) continue;
                        seenPictures.add(picKey);
                        await store.setSubjectImage(entry.category, entry.semester, String(entry.title).trim(), entry.subjectImageUrl);
                    }
                }
                result.failed += invalidRows.length;
                result.errors = [...invalidRows, ...(result.errors || [])].slice(0, 25);
                if (!rows.length) {
                    result.failed = 1;
                    result.errors = [req.bulkTooManyRows
                        ? 'Imports are limited to 2,000 resource rows. Split this file into smaller imports and try again.'
                        : 'No rows were found. Use the documented column names and secure HTTPS URLs.'];
                }
                if (result.imported) importedLinks = entries.map(entry => entry.link.url);
                message = `Bulk import complete: ${result.imported} imported, ${result.failed} failed.${result.errors?.length ? ' ' + result.errors.join(' ') : ''}`;
                messageType = result.failed ? 'error' : 'success';
            }
            const { pageClass, semNumber, title, label, url } = req.body || {};
            const linkType = resolveResourcePlatform(url, req.body?.linkType);
            const submittedSemester = req.body?.periodKind === 'common' ? '0'
                : req.body?.periodKind === 'pre-academic' ? '9'
                    : semNumber;
            const parsedSemester = readPeriod(String(submittedSemester ?? ''));
            const resolvedPeriod = parsedSemester === null ? null : String(parsedSemester);
            const batchRead = readBatch(req.body?.batch);
            // The picture of the subject (S-08), optional: an address wins over the sample; empty leaves the subject's picture as it is.
            const imageRead = readSubjectImage(String(req.body?.subjectImageUrl || '').trim() || String(req.body?.subjectImageSample || ''));
            const validSubmission = categories.some(category => category.slug === pageClass)
                && resolvedPeriod !== null
                && typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 160
                && LINK_TYPES.includes(linkType)
                && typeof label === 'string' && label.trim().length > 0 && label.trim().length <= 120
                && isValidUrl(url)
                && batchRead.ok
                && imageRead.ok
                && audience.ok;

            if (req.body?.action === 'bulk-import') {
                // The bulk form is handled above; do not also validate its single-link fields.
            } else if (!validSubmission) {
                message = !batchRead.ok ? batchRead.error : !imageRead.ok ? imageRead.error : 'Please complete all fields with valid information.';
                messageType = 'error';
            } else if (await store.saveResource(pageClass, resolvedPeriod, {
                title: title.trim(),
                link: { type: linkType, label: label.trim(), url: url.trim() },
                batch: batchRead.value
            }, audience.visibility, { by: await adminUsername(store) || 'admin', role: 'admin' })) {
                if (imageRead.value && typeof resolvedPeriod === 'string') await store.setSubjectImage?.(pageClass, resolvedPeriod, title.trim(), imageRead.value);
                message = 'Resource saved. Access was updated for the selected access groups without duplicating the link.';
                messageType = 'success';
            }
        }

        if (req.method === 'POST' && messageType === 'success') {
            const bulk = req.body?.action === 'bulk-import';
            await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'resource_added', actor: await adminUsername(store) || 'admin', subject: bulk ? 'bulk import' : String(req.body?.title || '').slice(0, 80) || null, detail: message.slice(0, 400) }));
        }

        // Keep what the admin typed when a save did not go through, so nothing has to be typed twice.
        const kept = req.method === 'POST' && messageType === 'error' && req.body?.action !== 'bulk-import' ? (req.body || {}) : {};
        const keptDepartments = new Set(normalizeDepartmentIds(kept.departmentIds));
        const keptCourses = new Set(cleanIdList(kept.degreeCourseIds).map(String));
        const keptUniversities = new Set(normalizeDepartmentIds(kept.universityIds));
        const keptFaculties = new Set(normalizeDepartmentIds(kept.facultyIds));
        const keptMode = ['public', 'admin', 'university', 'faculty', 'course'].includes(kept.visibilityMode)
            && (kept.visibilityMode !== 'course' || courses.length) ? kept.visibilityMode : 'selected';
        const keptScope = ['semester', 'pre-academic', 'common'].includes(kept.periodKind) ? kept.periodKind
            : String(kept.semNumber) === '9' ? 'pre-academic'
                : String(kept.semNumber) === '0' ? 'common' : 'semester';
        const keptDefaultScope = ['semester', 'pre-academic', 'common'].includes(kept.defaultPeriodKind) ? kept.defaultPeriodKind
            : String(kept.defaultSemester) === '9' ? 'pre-academic'
                : String(kept.defaultSemester) === '0' ? 'common' : 'semester';
        const categoryOptions = (selected) => categories.map(category => `<option value="${escapeHtml(category.slug)}" data-semester-wise="${category.semester_wise !== false ? 'true' : 'false'}"${category.slug === selected ? ' selected' : ''}>${escapeHtml(category.label)}</option>`).join('');
        const semesterOptions = selected => {
            const period = readPeriod(String(selected ?? ''), { common: false, pre: false });
            const validSemesterCode = period !== null && (period <= 8 || period >= 10);
            return periodOptions(validSemesterCode ? period : '1', { common: false, pre: false, last: semesterLimit });
        };
        const linkTypeOptions = [['yt', 'YouTube video / playlist'], ['telegram', 'Telegram group / channel'], ['drive', 'Google Drive file / folder'], ['whatsapp', 'WhatsApp group'], ['default', 'Other website']]
            .map(([value, text]) => `<option value="${value}"${value === (kept.linkType || 'default') ? ' selected' : ''}>${text}</option>`).join('');
        // Departments grouped by faculty, so a long list is easy to scan; each group can be ticked or cleared at once.
        const groups = new Map();
        departments.forEach(department => {
            const key = `${department.university}\u0000${department.faculty}`;
            if (!groups.has(key)) groups.set(key, { university: department.university, faculty: department.faculty, items: [] });
            groups.get(key).items.push(department);
        });
        const departmentPicker = (preselected) => departments.length
            ? `<div class="admin-dept-tools">
                    <label>Search departments<input type="search" data-dept-filter placeholder="Search departments or degree courses..." autocomplete="off"></label>
                    <span class="admin-dept-count" data-dept-count aria-live="polite"></span>
                </div>
                <div class="admin-audience-grid admin-dept-scroll" data-dept-scroll>
                    <div class="admin-selected-chips" data-selected-dept-chips aria-label="Selected departments" aria-live="polite" hidden></div>
                    ${[...groups.values()].map(group => `<details class="admin-dept-group" data-dept-group open>
                    <summary>${escapeHtml(group.faculty)} <small>${escapeHtml(group.university)}</small></summary>
                    <div class="admin-dept-group-actions"><button class="admin-link-button" type="button" data-pick="all">Select all</button><button class="admin-link-button" type="button" data-pick="none">Clear</button></div>
                    ${group.items.map(department => `<label class="admin-choice" data-dept-item data-name="${escapeHtml(department.name.toLowerCase())}"><input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}" data-label="${escapeHtml(department.name)}"${preselected.has(String(department.id)) ? ' checked' : ''}><span>${escapeHtml(department.name)}</span></label>`).join('')}
                </details>`).join('')}
                </div>`
            : '<p class="admin-empty-state">No active departments yet. Add one in Universities &amp; links first.</p>';
        const universityPicker = () => activeUniversities.length
            ? activeUniversities.map(u => `<label class="admin-choice"><input type="checkbox" name="universityIds" value="${escapeHtml(String(u.id))}" data-label="${escapeHtml(u.name)}"${keptUniversities.has(String(u.id)) ? ' checked' : ''}><span>${escapeHtml(u.name)}</span></label>`).join('')
            : '<p class="admin-empty-state">No active universities yet.</p>';
        const facultyPicker = () => activeFaculties.length
            ? activeFaculties.map(f => `<label class="admin-choice"><input type="checkbox" name="facultyIds" value="${escapeHtml(String(f.id))}" data-label="${escapeHtml(f.name)}"${keptFaculties.has(String(f.id)) ? ' checked' : ''}><span>${escapeHtml(f.name)}${f.university ? ` (${escapeHtml(f.university)})` : ''}</span></label>`).join('')
            : '<p class="admin-empty-state">No active faculties yet.</p>';
        // Six choices: common, only admin, university, faculty, selected departments, or (where applicable) selected degree courses.
        const presetOwner = await adminUsername(store);
        const visibilityFieldset = (legend, publicText, { mode, departments: preselected, courses: preselectedCourses, presets = false }) => `<fieldset class="admin-visibility">
                <legend>${legend}</legend>
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="public"${mode === 'public' ? ' checked' : ''}><span title="${publicText}">All registered students</span></label>
                ${activeUniversities.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="university"${mode === 'university' ? ' checked' : ''}><span>Whole university</span></label><div class="admin-university-choices" hidden>${universityPicker()}</div>` : ''}
                ${activeFaculties.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="faculty"${mode === 'faculty' ? ' checked' : ''}><span>Whole faculty</span></label><div class="admin-faculty-choices" hidden>${facultyPicker()}</div>` : ''}
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="selected"${mode === 'selected' ? ' checked' : ''}><span>Departments</span></label>
                <div class="admin-audience-trigger" data-audience-trigger="selected" hidden><button class="admin-secondary-button" type="button" data-open-audience="selected">Choose departments</button><span data-audience-selection-summary="selected"></span></div>
                ${courses.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="course"${mode === 'course' ? ' checked' : ''}><span>Degree courses</span></label>
                <div class="admin-audience-trigger" data-audience-trigger="course" hidden><button class="admin-secondary-button" type="button" data-open-audience="course">Choose degree courses</button><span data-audience-selection-summary="course"></span></div>` : ''}
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="admin"${mode === 'admin' ? ' checked' : ''}><span>Admin only</span></label>
                <dialog class="admin-audience-dialog" data-audience-dialog aria-labelledby="audienceDialogTitle">
                    <div class="admin-audience-dialog-head">
                        <div><h3 id="audienceDialogTitle">Configure access</h3><p>Search and select the departments or degree courses that can view these resources.</p></div>
                        <button class="admin-link-button" type="button" data-audience-cancel aria-label="Close access selector">Close</button>
                    </div>
                    <div class="admin-audience-dialog-body">
                        <div class="admin-department-choices" hidden>${departmentPicker(preselected)}</div>
                        ${courses.length ? renderCoursePicker(courses, preselectedCourses) : ''}
                    </div>
                    <div class="admin-audience-dialog-actions">
                        <p class="admin-audience-validation" data-audience-validation role="status" aria-live="polite"></p>
                        <button class="admin-secondary-button" type="button" data-audience-cancel>Cancel</button>
                        <button class="admin-secondary-button" type="button" data-audience-back>← Back</button>
                        <button class="admin-secondary-button" type="button" data-audience-apply>Apply Selection</button>
                        <button class="admin-button" type="button" data-audience-next>${importTab ? 'Continue' : 'Next Step →'}</button>
                    </div>
                </dialog>
                ${presets ? `<details class="resource-presets"><summary>Saved access presets</summary><div class="admin-audience-presets" data-audience-presets data-preset-owner="${escapeHtml(String(presetOwner || ''))}">
                    <label for="audiencePreset">Saved access presets</label>
                    <div><select id="audiencePreset" data-preset-select aria-label="Choose a saved access preset"><option value="">Choose a preset</option></select><button class="admin-secondary-button" type="button" data-preset-apply disabled>Use preset</button><button class="admin-secondary-button" type="button" data-preset-delete disabled>Delete preset</button></div>
                    <div><input type="text" data-preset-name maxlength="60" placeholder="e.g. IT &amp; Engineering Sem 1" aria-label="Preset name"><button class="admin-link-button" type="button" data-preset-save>Save current selection</button></div>
                    <p class="admin-field-hint" data-preset-status role="status" aria-live="polite">Presets store access selections only in this browser.</p>
                </div></details>` : ''}
            </fieldset>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Add learning resource')}
<link href="/css/admin-resource-entry.css" rel="stylesheet">
${importTab ? '<link href="/css/admin-resource-import.css" rel="stylesheet">' : ''}
<link href="/css/admin-resource-wizard.css" rel="stylesheet">
<link href="/css/library-cards.css" rel="stylesheet">
</head>
<body>
    ${adminTopbar('submit')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-form-container admin-add-resource">
        ${importTab
            ? pageHeader({ title: 'Add learning resources', intro: 'Import many links at once from a CSV or Excel file. Only secure https:// links are accepted.' })
            : pageHeader({ title: 'Add learning resources', intro: 'Four short steps. Students see the link in their library straight away. Only secure https:// links are accepted.' })}
        ${sectionTabs('resources', importTab ? 'import' : 'single', {}, { noLoading: true })}
        ${message ? `<div class="admin-alert ${messageType}" role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</div>` : ''}${mapImportedCard(importedLinks)}
        ${importTab ? `        <section class="admin-bulk-import" aria-labelledby="bulkTitle">
            <h2 id="bulkTitle">Import a file</h2>
            <p class="admin-import-intro">Bring your learning links into one place. Review every row before importing; only secure HTTPS addresses are accepted.</p>
            <form method="POST" action="/team/admin/import" enctype="multipart/form-data" data-bulk-import-form>
                <input type="hidden" name="action" value="bulk-import">
                <nav class="admin-import-stepper" aria-label="Import progress" data-import-stepper>
                    <ol>
                        <li class="is-current" data-step-indicator="1"><span>1</span><strong>Setup</strong></li>
                        <li data-step-indicator="2"><span>2</span><strong>Check rows</strong></li>
                        <li data-step-indicator="3"><span>3</span><strong>Confirm</strong></li>
                    </ol>
                </nav>
                <section class="admin-import-step" data-import-step="1" aria-labelledby="importStepOne">
<article class="admin-import-card" aria-label="Access">
<div class="admin-import-card-head"><div><p class="admin-import-kicker">1 · ACCESS</p><h3>Who can see these links?</h3></div></div>
                        ${visibilityFieldset('Who can see the imported links?', 'Public — all registered students', { mode: 'selected', departments: new Set(), courses: new Set(), presets: true })}
</article>
                    <article class="admin-import-card" aria-labelledby="importStepOne">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">2 · FILE</p><h3 id="importStepOne">Import source</h3><p>One link per row.</p></div>
                            <a class="admin-secondary-button" href="/team/admin/import?template=csv" download>CSV template ↓</a></div>
                        <div class="admin-import-source-tabs" role="tablist" aria-label="Choose an import source">
                            <button type="button" role="tab" aria-selected="true" aria-controls="source-file" data-source-tab="file">File upload</button>
                            <button type="button" role="tab" aria-selected="false" aria-controls="source-cloud" data-source-tab="cloud">Cloud sheet</button>
                            <button type="button" role="tab" aria-selected="false" aria-controls="source-paste" data-source-tab="paste">Paste rows</button>
                        </div>
                        <div class="admin-import-source-panel" id="source-file" role="tabpanel" data-source-panel="file">
                            <div class="admin-form-group admin-upload-group">
                                <label class="admin-upload-zone" for="bulkFile" data-upload-zone>
                                    <span class="admin-upload-icon" aria-hidden="true">↑</span>
                                    <strong>Drop your file here, or browse</strong>
                                    <span>Choose a CSV or .xlsx workbook from your device</span>
                                    <small>Maximum 5 MB · 2,000 links · HTTPS URLs only</small>
                                </label>
                                <input class="admin-upload-input" id="bulkFile" type="file" name="file" accept=".csv,.xlsx" aria-describedby="bulkFileHelp bulkFileFeedback" required>
                                <p class="admin-field-hint" id="bulkFileHelp">Save older .xls files as .xlsx or CSV. Import starts only after confirmation.</p>
                            </div>
                        </div>
                        <div class="admin-import-source-panel" id="source-cloud" role="tabpanel" data-source-panel="cloud" hidden>
                            <label class="admin-import-source-label" for="cloudSheetUrl">Public Google Sheets or OneDrive share URL</label>
                            <div class="admin-cloud-row"><input id="cloudSheetUrl" type="url" inputmode="url" autocomplete="url" placeholder="https://docs.google.com/spreadsheets/d/…" data-cloud-url><button class="admin-secondary-button" type="button" data-cloud-load>Load sheet</button></div>
                            <p class="admin-field-hint">The sheet must be publicly shared and allow CSV export. Only Google Sheets and OneDrive links are accepted; links are fetched from your browser.</p>
                        </div>
                        <div class="admin-import-source-panel" id="source-paste" role="tabpanel" data-source-panel="paste" hidden>
                            <label class="admin-import-source-label" for="pastedRows">Paste cells copied from Excel or Sheets</label>
                            <textarea id="pastedRows" rows="6" placeholder="title&#9;label&#9;url&#10;Engineering Maths&#9;Lecture notes&#9;https://example.edu/notes" data-paste-rows></textarea>
                            <div><button class="admin-secondary-button" type="button" data-paste-load>Use pasted rows</button><span class="admin-field-hint">Include a header row with title, label and url.</span></div>
                        </div>
                        <div class="admin-upload-feedback" id="bulkFileFeedback" data-upload-feedback role="status" aria-live="polite" tabindex="-1" hidden></div>
                        <div class="admin-column-guide">
                            <div><strong>Required</strong><span class="admin-column-pill">title</span><span class="admin-column-pill">label</span><span class="admin-column-pill">url</span></div>
                            <details><summary>Optional columns</summary><div><span class="admin-column-pill">category</span><span class="admin-column-pill">semester</span><span class="admin-column-pill">linkType</span><span class="admin-column-pill">batch</span><span class="admin-column-pill">picture</span></div></details>
                        </div>
                    </article>
                    <article class="admin-import-card" aria-labelledby="defaultSettingsTitle">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">3 · DEFAULT SCOPE</p><h3 id="defaultSettingsTitle">Defaults for empty cells</h3><p>Values in the file take priority.</p></div></div>
                        <p class="admin-field-hint" data-audience-first role="status">Configure access first</p>
<fieldset class="admin-scope-picker" data-default-scope-picker>
                            <legend>Applies to</legend>
                            <div class="admin-scope-options">
                                <label class="admin-scope-choice"><input type="radio" name="defaultPeriodKind" value="semester"${keptDefaultScope === 'semester' ? ' checked' : ''}><span><strong>A semester</strong><small>For a semester in the selected degree plan</small></span></label>
                                <label class="admin-scope-choice"><input type="radio" name="defaultPeriodKind" value="pre-academic"${keptDefaultScope === 'pre-academic' ? ' checked' : ''}><span><strong>Pre-academic</strong><small>For orientation &amp; pre-academic resources</small></span></label>
                                <label class="admin-scope-choice"><input type="radio" name="defaultPeriodKind" value="common"${keptDefaultScope === 'common' ? ' checked' : ''}><span><strong>Common</strong><small>For all semesters / general degree resources</small></span></label>
                            </div>
                        </fieldset>
                        <div class="admin-step-grid">
                            <div class="admin-form-group"><label for="defaultCategory">Default category <span title="Used only when a row's category cell is blank." aria-label="Used only when a row's category cell is blank.">ⓘ</span></label>
                                <select id="defaultCategory" name="defaultCategory">${categoryOptions('')}</select></div>
                            <div class="admin-form-group" data-default-semester-picker${keptDefaultScope !== 'semester' ? ' hidden' : ''}><label for="defaultSemester">Default semester <span title="Used only when a row's semester cell is blank." aria-label="Used only when a row's semester cell is blank.">ⓘ</span></label>
                                <select id="defaultSemester" name="defaultSemester" aria-describedby="defaultSemesterHelp"${keptDefaultScope === 'semester' ? '' : ' disabled'}>${semesterOptions(kept.defaultSemester)}</select>
                                <input type="hidden" name="defaultSemester" data-default-fixed-semester value="${keptDefaultScope === 'common' ? '0' : '9'}"${keptDefaultScope === 'semester' ? ' disabled' : ''}>
                                <p class="admin-field-hint" id="defaultSemesterHelp" data-default-semester-caption aria-live="polite">Used only when a row's semester is blank.</p></div>
                            <div class="admin-form-group"><label for="defaultBatch">Default batch (optional) <span title="Used only when a row's batch cell is blank." aria-label="Used only when a row's batch cell is blank.">ⓘ</span></label>
                                <input id="defaultBatch" type="text" name="defaultBatch" maxlength="20" autocomplete="off" placeholder="For example: 20/21 or 24"></div>
                        </div>
                    </article>
                </section>
                <section class="admin-import-step" data-import-step="2" aria-labelledby="importStepTwo" hidden>
                    <article class="admin-import-card" aria-labelledby="importStepTwo">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">STEP 2 · REVIEW</p><h3 id="importStepTwo">Preview &amp; fix errors</h3><p>Click a cell to edit it. Duplicate URLs and rows missing required fields need attention before import.</p></div>
                            <div class="admin-preview-actions"><label class="admin-error-filter"><input type="checkbox" data-errors-only> Show errors only</label>
                                <button class="admin-secondary-button" type="button" data-export-errors disabled>Download error rows</button>
                                <button class="admin-secondary-button" type="button" data-student-preview>Preview as student</button>
                                <button class="admin-secondary-button" type="button" data-preview-fullscreen>Expand table</button></div></div>
                        <div class="admin-column-mapping" data-column-mapping hidden></div>
                        <div class="admin-preview-tools">
                            <label><span>Find in</span><select data-replace-field><option value="title">Title</option><option value="label">Button label</option><option value="url">URL</option></select></label>
                            <label><span>Find</span><input type="text" data-replace-find></label>
                            <label><span>Replace with</span><input type="text" data-replace-value></label>
                            <button class="admin-secondary-button" type="button" data-replace-all disabled>Replace all</button>
                            <label><span>Duplicate URLs</span><select data-duplicate-mode><option value="update">Update matching resource</option><option value="skip">Skip repeats in this file</option><option value="allow">Keep separate resource rows</option></select></label>
                            <label class="admin-auto-tag"><input type="checkbox" data-auto-tag checked> Suggest link type from URL</label>
                        </div>
                        <div class="admin-import-counts" data-preview-counts aria-live="polite"></div>
                        <button class="admin-secondary-button" type="button" data-first-issue hidden>Fix first issue</button>
                        <div class="admin-preview-table-wrap">
                            <table class="admin-preview-table"><caption class="admin-sr-only">Imported learning resource rows and validation results</caption><thead><tr><th scope="col">Row</th><th scope="col">Title</th><th scope="col">Button label</th><th scope="col">URL</th><th scope="col">Validation</th><th scope="col"><span class="admin-sr-only">Row actions</span></th></tr></thead>
                                <tbody data-preview-rows></tbody></table>
                        </div>
                        <p class="admin-empty-state" data-preview-empty hidden>No rows match this filter.</p>
                        <dialog class="admin-student-dialog" data-student-dialog aria-labelledby="studentDialogTitle">
                            <div class="admin-student-dialog-head"><h4 id="studentDialogTitle">Student preview</h4><button type="button" class="admin-link-button" data-student-dialog-close>Close</button></div>
                            <p data-student-preview-meta></p><div data-student-card-preview></div><p data-student-preview-audience></p>
                        </dialog>
                    </article>
                </section>
                <section class="admin-import-step" data-import-step="3" aria-labelledby="importStepThree" hidden>
                    <article class="admin-import-card" aria-labelledby="importStepThree">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">STEP 3 · CONFIRM</p><h3 id="importStepThree">Access settings</h3><p>Every imported resource will use these access settings. You can save department or course selections as a preset.</p></div></div>
                        <div class="admin-import-confirm" data-import-confirm aria-live="polite" tabindex="-1"></div>
                    </article>
                </section>
                <div class="admin-import-footer" data-import-footer>
                    <p class="admin-import-quick-summary" data-import-summary aria-live="polite">Choose a file to see the import summary.</p>
                    <div><a class="admin-secondary-button" href="/team/admin/dashboard">Cancel</a>
                        <button class="admin-secondary-button" type="button" data-import-back hidden>Back</button>
                        <button class="admin-button" type="button" data-import-next disabled>Preview file</button>
                        <button class="admin-button" type="submit" data-import-submit hidden disabled>Import links</button></div>
                </div>
            </form>
        </section>` : `        <form method="POST" action="/team/admin/submit" id="resourceForm">
            <nav class="admin-resource-progress" aria-label="Resource form progress" data-form-progress>
                <div class="admin-resource-progress-head"><strong>Quick setup</strong><span data-progress-count aria-live="polite">0 of 4 steps ready</span></div>
                <ol>
                    ${[['stepWho', 'Access'], ['stepWhat', 'Scope'], ['stepLink', 'Link details'], ['stepSave', 'Review']].map(([id, label], index) => `<li data-progress-item="${index + 1}"><a href="#${id}"><span class="admin-progress-number">${index + 1}</span><span class="admin-progress-label">${label}</span><span class="admin-progress-state" data-progress-state>To do</span></a></li>`).join('')}
                </ol>
            </nav>
            <section class="admin-step" data-wizard-step="1" aria-labelledby="stepWho">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">1</span><h2 id="stepWho">Who can see it?</h2></div>
                ${visibilityFieldset('Configure access', 'Public — all registered students, including other universities', { mode: keptMode, departments: keptDepartments, courses: keptCourses, presets: true })}
            </section>
            <section class="admin-step" data-wizard-step="2" aria-labelledby="stepWhat" hidden>
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">2</span><h2 id="stepWhat">Category and study period</h2></div>
                <p class="admin-field-hint" data-audience-first role="status" hidden>Configure access first</p>
                <fieldset class="admin-scope-picker" data-resource-scope-picker>
                    <legend>Applies to</legend>
                    <div class="admin-scope-options">
                        <label class="admin-scope-choice"><input type="radio" name="periodKind" value="semester"${keptScope === 'semester' ? ' checked' : ''}><span><strong>A semester</strong><small>For a semester in the selected degree plan</small></span></label>
                        <label class="admin-scope-choice"><input type="radio" name="periodKind" value="pre-academic"${keptScope === 'pre-academic' ? ' checked' : ''}><span><strong>Pre-academic</strong><small>For orientation &amp; pre-academic resources</small></span></label>
                        <label class="admin-scope-choice"><input type="radio" name="periodKind" value="common"${keptScope === 'common' ? ' checked' : ''}><span><strong>Common</strong><small>For all semesters / general degree resources</small></span></label>
                    </div>
                </fieldset>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="pageClass">Category</label>
                        <select id="pageClass" name="pageClass" required>${categoryOptions(kept.pageClass)}</select></div>
                    <div class="admin-form-group" data-semester-picker${keptScope !== 'semester' ? ' hidden' : ''}><label for="semNumber">Semester</label>
                        <select id="semNumber" name="semNumber" aria-describedby="semesterCaption"${keptScope === 'semester' ? ' required' : ' disabled'}>${semesterOptions(kept.semNumber)}</select>
                        <input type="hidden" name="semNumber" data-fixed-semester value="${keptScope === 'common' ? '0' : '9'}"${keptScope === 'semester' ? ' disabled' : ''}>
                        <p class="admin-field-hint" id="semesterCaption" data-semester-caption aria-live="polite">Appears in the Semester 1 tab for semester-specific subjects and resources.</p></div>
                    <div class="admin-form-group"><label for="batch">Batch (optional)</label>
                        <input id="batch" type="text" name="batch" maxlength="20" autocomplete="off" placeholder="For example: 20/21 or 24" value="${escapeHtml(kept.batch || '')}">
                        <p class="admin-field-hint">Which batch is this for? Students see it beside the link, and you can filter by it.</p></div>
                </div>
            </section>
            <section class="admin-step" data-wizard-step="3" aria-labelledby="stepLink" hidden>
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">3</span><h2 id="stepLink">Link details</h2></div>
                <div class="admin-form-group"><label for="title">Subject or title</label>
                    <input id="title" type="text" name="title" maxlength="160" placeholder="For example: Mathematics for IT (IT1101)" value="${escapeHtml(kept.title || '')}" required></div>
                <div class="admin-form-group"><label for="url">Full link address</label>
                    <input id="url" aria-describedby="resourceUrlHint" type="url" name="url" maxlength="2048" inputmode="url" placeholder="https://..." value="${escapeHtml(kept.url || '')}" required>
                    <p class="admin-field-hint" id="resourceUrlHint" role="status">Paste a full HTTPS link to detect its platform.</p></div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="linkType">Link type</label>
                        <select id="linkType" name="linkType" required>${linkTypeOptions}</select><p class="admin-field-hint" data-platform-status role="status"></p></div>
                    <div class="admin-form-group"><label for="label">Button label</label>
                        <input id="label" type="text" name="label" maxlength="120" placeholder="Open resource" value="${escapeHtml(kept.label || '')}" required>
                        <button class="admin-link-button" type="button" data-suggest-label hidden></button></div>
                </div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="subjectImageSample">Cover image (optional)</label>
                        <select id="subjectImageSample" name="subjectImageSample"><option value="">Automatic cover</option>${SAMPLE_PICTURES.map(item => `<option value="${escapeHtml(item.value)}"${item.value === kept.subjectImageSample ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}</select></div>
                    <div class="admin-form-group"><label for="subjectImageUrl">Custom image URL (optional)</label>
                        <input id="subjectImageUrl" aria-describedby="coverUrlHint" type="url" name="subjectImageUrl" maxlength="2048" inputmode="url" placeholder="https://..." autocomplete="off" value="${escapeHtml(kept.subjectImageUrl || '')}">
                        <p class="admin-field-hint" id="coverUrlHint" role="status">A custom URL overrides the sample. Leave both blank to keep an existing cover.</p></div>
                </div>
            </section>
            <section class="admin-step admin-step-last" data-wizard-step="4" aria-labelledby="stepSave" hidden>
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">4</span><h2 id="stepSave">Check and save</h2></div>
                <div class="admin-review-grid">
                    <article class="admin-student-preview" aria-label="Student card preview">
                        <span class="admin-preview-badge">STUDENT PREVIEW</span>
                        <p class="admin-student-preview-meta" data-preview-meta>Category · Semester</p>
                        <div data-student-card-preview></div>
                    </article>
                    <aside class="admin-review-summary" aria-label="Access and readiness summary">
                        <h3>Access &amp; readiness</h3>
                        <p class="admin-review-status is-warning" data-review-status role="status" aria-live="polite">Missing information · Complete the required fields before saving.</p>
                        <p class="admin-summary" id="resourceSummary" role="status" aria-live="polite" data-preview-audience>Will appear under the selected category and semester for the selected access groups.</p>
                        <ul class="admin-review-checklist" aria-label="Resource checklist">
                            <li data-review-item="0"><span class="admin-review-check" aria-hidden="true"></span><span><strong>Step 1: Access selection</strong><small data-review-detail>Choose who can see this resource</small></span><a href="#stepWho" data-review-edit="0">Edit</a><span class="admin-review-state" data-review-state>To do</span></li>
                            <li data-review-item="1"><span class="admin-review-check" aria-hidden="true"></span><span><strong>Step 2: Scope &amp; category</strong><small data-review-detail>Choose a category and scope</small></span><a href="#stepWhat" data-review-edit="1">Edit</a><span class="admin-review-state" data-review-state>To do</span></li>
                            <li data-review-item="2"><span class="admin-review-check" aria-hidden="true"></span><span><strong>Step 3: Resource title &amp; URL</strong><small data-review-detail>Add the resource title and a secure link</small></span><a href="#stepLink" data-review-edit="2">Edit</a><span class="admin-review-state" data-review-state>To do</span></li>
                            <li data-review-item="3"><span class="admin-review-check" aria-hidden="true"></span><span><strong>Step 4: Student preview</strong><small data-review-detail>Review the student card before saving</small></span><a href="#stepSave" data-review-edit="3">Review</a><span class="admin-review-state" data-review-state>To do</span></li>
                        </ul>
                    </aside>
                </div>
            </section>
            <div class="admin-resource-footer">
                <p class="admin-resource-save-summary" data-resource-save-summary role="status" aria-live="polite">Complete the required fields to save · Access: 0 departments</p>
                <div class="admin-resource-footer-actions">
                    <a class="admin-secondary-button" href="/team/admin/dashboard">Cancel</a>
                    <button class="admin-secondary-button" type="button" data-wizard-back hidden>← Back</button>
                    <button class="admin-button" type="button" data-wizard-next>Next Step →</button>
                    <button class="admin-button" type="submit" data-wizard-save hidden>Save resource</button>
                </div>
            </div>
        </form>`}
    </main>
    <script>
        // Each form with an audience choice controls only its own university, faculty, department and degree-course lists.
        document.querySelectorAll('form').forEach(form => {
            const radios = form.querySelectorAll('input[name="visibilityMode"]');
            const choices = form.querySelector('.admin-department-choices');
            const courseChoices = form.querySelector('.admin-course-choices');
            const uniChoices = form.querySelector('.admin-university-choices');
            const facChoices = form.querySelector('.admin-faculty-choices');
            const audienceDialog = form.querySelector('[data-audience-dialog]');
            const audienceValidation = form.querySelector('[data-audience-validation]');
            if (!radios.length || !choices) return;
            const boxes = (wrap = choices) => wrap ? [...wrap.querySelectorAll('input[type="checkbox"]')] : [];
            // Only the active audience controls are submitted; readiness is checked before moving to the next step.
            const arm = (inputs, active) => {
                inputs.forEach(input => { input.disabled = !active; input.required = false; });
            };
            const count = choices.querySelector('[data-dept-count]');
            const courseCount = courseChoices?.querySelector('[data-course-count]');
            const summary = form.querySelector('#resourceSummary');
            function currentPeriodText() {
                const scope = form.querySelector('[name="periodKind"]:checked')?.value;
                if (scope === 'common') return 'Common';
                if (scope === 'pre-academic') return 'Pre-academic';
                const semester = form.querySelector('#semNumber');
                return semester && semester.selectedOptions[0] ? semester.selectedOptions[0].text : 'Semester';
            }
            function sentence() {
                if (!summary) return;
                const mode = form.querySelector('input[name="visibilityMode"]:checked');
                const category = form.querySelector('#pageClass');
                const where = category ? 'Will appear under ' + category.selectedOptions[0].text + ' · ' + currentPeriodText() + ' for ' : '';
                if (mode && mode.value === 'public') { summary.textContent = where + 'all registered students, from every university.'; return; }
                if (mode && mode.value === 'admin') { summary.textContent = where + 'only admin (hidden from students).'; return; }
                if (mode && (mode.value === 'university' || mode.value === 'faculty' || mode.value === 'course')) {
                    const wrap = mode.value === 'university' ? uniChoices : mode.value === 'faculty' ? facChoices : courseChoices;
                    const picked = boxes(wrap).filter(box => box.checked).map(box => box.dataset.label);
                    if (!picked.length) { summary.textContent = 'Choose at least one ' + mode.value + ', or change who sees it.'; return; }
                    summary.textContent = where + picked.join(', ') + '.';
                    return;
                }
                const names = boxes(choices).filter(box => box.checked).map(box => box.dataset.label);
                if (!names.length) { summary.textContent = 'Choose at least one department, or make it public.'; return; }
                const who = names.length === 1 ? names[0] : names.length === 2 ? names[0] + ' and ' + names[1] : names[0] + ' and ' + (names.length - 1) + ' more departments';
                summary.textContent = where + 'students of ' + who + '.';
            }
            function updateChips(wrap, selector, name) {
                const chips = wrap?.querySelector(selector);
                if (!chips) return;
                const selectedBoxes = boxes(wrap).filter(input => input.checked);
                chips.hidden = !selectedBoxes.length;
                chips.replaceChildren(...selectedBoxes.map(box => {
                    const label = box.dataset.chipLabel || box.dataset.label || name;
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'admin-selected-chip';
                    chip.setAttribute('aria-label', 'Remove ' + label);
                    chip.textContent = label + ' ×';
                    chip.addEventListener('click', () => { box.checked = false; update(); });
                    return chip;
                }));
            }
            function updateAudienceSummary(mode) {
                for (const trigger of form.querySelectorAll('[data-audience-trigger]')) {
                    const active = trigger.dataset.audienceTrigger === mode;
                    trigger.hidden = !active;
                    const wrap = active ? (mode === 'course' ? courseChoices : choices) : null;
                    const selected = boxes(wrap).filter(input => input.checked).map(input => input.dataset.chipLabel || input.dataset.label || 'Selected');
                    const target = trigger.querySelector('[data-audience-selection-summary]');
                    if (target) target.textContent = selected.length
                        ? selected.slice(0, 3).join(' · ') + (selected.length > 3 ? ' · +' + (selected.length - 3) + ' more' : '') + ' (' + selected.length + ' selected)'
                        : 'No selections yet';
                }
            }
            function update() {
                const checked = form.querySelector('input[name="visibilityMode"]:checked')?.value || 'selected';
                choices.hidden = checked !== 'selected';
                if (courseChoices) courseChoices.hidden = checked !== 'course';
                if (uniChoices) uniChoices.hidden = checked !== 'university';
                if (facChoices) facChoices.hidden = checked !== 'faculty';
                arm(boxes(choices), checked === 'selected');
                arm(boxes(courseChoices), checked === 'course');
                arm(boxes(uniChoices), checked === 'university');
                arm(boxes(facChoices), checked === 'faculty');
                if (count) {
                    const selected = boxes(choices).filter(input => input.checked).length;
                    count.textContent = selected + ' ' + (selected === 1 ? 'department' : 'departments') + ' selected';
                }
                if (courseCount) {
                    const selected = boxes(courseChoices).filter(input => input.checked).length;
                    courseCount.textContent = selected + ' ' + (selected === 1 ? 'course' : 'courses') + ' selected';
                }
                updateChips(choices, '[data-selected-dept-chips]', 'department');
                updateChips(courseChoices, '[data-selected-course-chips]', 'course');
                updateAudienceSummary(checked);
                if (audienceValidation) audienceValidation.textContent = '';
                sentence();
            }
            radios.forEach(input => input.addEventListener('change', () => {
                update();
                if (['selected', 'course'].includes(input.value)) openAudienceDialog();
            }));
            [choices, courseChoices, uniChoices, facChoices].filter(Boolean).forEach(w => w.addEventListener('change', update));
            form.addEventListener('change', event => { if (event.target.matches('#pageClass, #semNumber, [name="periodKind"]')) sentence(); });
            choices.addEventListener('click', event => {
                const button = event.target.closest('[data-pick]');
                if (!button) return;
                button.closest('[data-dept-group]').querySelectorAll('input[type="checkbox"]').forEach(box => { box.checked = button.dataset.pick === 'all'; });
                update();
            });
            const filter = choices.querySelector('[data-dept-filter]');
            if (filter) filter.addEventListener('input', () => {
                const query = filter.value.trim().toLowerCase();
                choices.querySelectorAll('[data-dept-item]').forEach(item => { item.hidden = Boolean(query) && !item.dataset.name.includes(query); });
                choices.querySelectorAll('[data-dept-group]').forEach(group => { group.hidden = ![...group.querySelectorAll('[data-dept-item]')].some(item => !item.hidden); });
            });
            const courseFilter = courseChoices?.querySelector('[data-course-filter]');
            if (courseFilter) courseFilter.addEventListener('input', () => {
                const query = courseFilter.value.trim().toLowerCase();
                courseChoices.querySelectorAll('[data-course-item]').forEach(item => { item.hidden = Boolean(query) && !item.dataset.courseName.includes(query); });
                courseChoices.querySelectorAll('[data-course-group]').forEach(group => { group.hidden = ![...group.querySelectorAll('[data-course-item]')].some(item => !item.hidden); });
            });
            let audienceSelectionBeforeOpen = [];
            function activeAudienceChoices() {
                return form.querySelector('input[name="visibilityMode"]:checked')?.value === 'course' ? courseChoices : choices;
            }
            function openAudienceDialog() {
                if (!audienceDialog || audienceDialog.open) return;
                const active = activeAudienceChoices();
                audienceSelectionBeforeOpen = boxes(active).map(input => input.checked);
                if (active) active.hidden = false;
                audienceDialog.showModal();
                active?.querySelector('input[type="search"]')?.focus();
            }
            function closeAudienceDialog({ restore = false } = {}) {
                if (!audienceDialog) return;
                if (restore) boxes(activeAudienceChoices()).forEach((input, index) => { input.checked = Boolean(audienceSelectionBeforeOpen[index]); });
                audienceDialog.close();
                update();
            }
            form.querySelectorAll('[data-open-audience]').forEach(button => button.addEventListener('click', openAudienceDialog));
            form.querySelectorAll('[data-audience-cancel]').forEach(button => button.addEventListener('click', () => closeAudienceDialog({ restore: true })));
            audienceDialog?.addEventListener('cancel', event => { event.preventDefault(); closeAudienceDialog({ restore: true }); });
            form.querySelector('[data-audience-apply]')?.addEventListener('click', () => closeAudienceDialog());
            form.querySelector('[data-audience-back]')?.addEventListener('click', () => {
                closeAudienceDialog();
                if (form.matches('[data-bulk-import-form]')) form.querySelector('[data-import-back]')?.click();
                else form.dispatchEvent(new CustomEvent('admin-resource:set-step', { detail: { step: 0 } }));
            });
            form.querySelector('[data-audience-next]')?.addEventListener('click', () => {
                const active = activeAudienceChoices();
                if (!boxes(active).some(input => input.checked)) {
                    if (audienceValidation) audienceValidation.textContent = 'Select at least one department or degree course to continue.';
                    active?.querySelector('input[type="search"]')?.focus();
                    return;
                }
                closeAudienceDialog();
                if (form.matches('[data-bulk-import-form]')) {
                    const source = form.querySelector('[data-source-tab][aria-selected="true"]');
                    source?.focus({ preventScroll: true });
                    source?.scrollIntoView({ block: 'center' });
                }
                else form.dispatchEvent(new CustomEvent('admin-resource:set-step', { detail: { step: 1 } }));
            });
            update();
        });
        // A sensible suggestion for the button label (only a placeholder, never filled in for you).
        const typeSelect = document.getElementById('linkType');
        const labelInput = document.getElementById('label');
        if (typeSelect && labelInput) {
            const hints = { yt: 'YouTube Playlist 1', telegram: 'Telegram group', drive: 'Notes (Google Drive)', whatsapp: 'WhatsApp group', default: 'Open the link' };
            const hint = () => { labelInput.placeholder = hints[typeSelect.value] || ''; };
            typeSelect.addEventListener('change', hint);
            hint();
        }
    </script>
    <script src="/js/category-icons.js" defer></script>
    <script src="/js/library-card.js" defer></script>
    <div hidden data-term-map="${escapeHtml(JSON.stringify(termMap))}"></div>
    <script type="module" src="/js/admin-term-labels.js"></script>
    <script type="module" src="/js/admin-resource-form.js"></script>
    ${importTab ? '<script type="module" src="/js/admin-resource-import.js"></script>' : ''}<script type="module" src="/js/admin-resource-audience-presets.js"></script>
</body>
</html>`);
    } catch (error) {
        console.error('Admin submit error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'submit', requestId: req.id, message: 'Admin service is unavailable. Please try again later.' }));
    }
}


function normalizeDepartmentIds(value) {
    const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
    return [...new Set(values.filter(item => typeof item === 'string' && /^\d+$/.test(item)))];
}

function isValidUrl(value) {
    if (typeof value !== 'string' || value.length > 2048) return false;
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
}
