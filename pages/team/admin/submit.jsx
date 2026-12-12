import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { periodOptions, readPeriod } from '../../../lib/library-period.js';
import { readStudyYear } from '../../../lib/study-period.js';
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
        let message = '';
        let messageType = '';
        if (req.method === 'POST') {
            const audience = audienceOf(req.body);
            if (req.body?.action === 'bulk-import') {
                const rows = Array.isArray(req.bulkRows) ? req.bulkRows : [];
                const entries = [];
                const invalidRows = [];
                // A batch column in the file wins over the default box; a value that cannot be read makes that row invalid
                // (it is never silently replaced by the default).
                const batchOf = (own, fallback) => { const read = readBatch(own); return !read.ok || read.value ? read : readBatch(fallback); };
                rows.forEach((row, index) => {
                    const batch = batchOf(row.batch, req.body?.defaultBatch);
                    const picture = readSubjectImage(row.picture);
                    const entry = {
                        category: categories.some(category => category.slug === row.category)
                            ? row.category : String(req.body?.defaultCategory || ''),
                        semester: readPeriod(row.semester) !== null ? String(readPeriod(row.semester)) : String(req.body?.defaultSemester || ''),
                        title: row.title,
                        batch: batch.ok ? batch.value : null,
                        subjectImageUrl: picture.ok ? picture.value : '',
                        link: {
                            type: LINK_TYPES.includes(row.linkType) ? row.linkType : 'default',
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
                message = `Bulk import complete: ${result.imported} imported, ${result.failed} failed.${result.errors?.length ? ' ' + result.errors.join(' ') : ''}`;
                messageType = result.failed ? 'error' : 'success';
            }
            const { pageClass, semNumber, studyYear, title, linkType, label, url } = req.body || {};
            const periodKind = ['semester', 'year', 'programme'].includes(req.body?.periodKind) ? req.body.periodKind : 'semester';
            const resolvedPeriod = periodKind === 'programme'
                ? { kind: 'programme' }
                : periodKind === 'year'
                    ? (readStudyYear(studyYear) !== null ? { kind: 'year', year: readStudyYear(studyYear) } : null)
                    : (readPeriod(String(semNumber)) !== null ? String(semNumber) : null);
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
                message = 'Resource saved. Access was updated for the selected audience without duplicating the link.';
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
        const keptPeriodKind = ['semester', 'year', 'programme'].includes(kept.periodKind) ? kept.periodKind : 'semester';
        const categoryOptions = (selected) => categories.map(category => `<option value="${escapeHtml(category.slug)}" data-semester-wise="${category.semester_wise !== false ? 'true' : 'false'}"${category.slug === selected ? ' selected' : ''}>${escapeHtml(category.label)}</option>`).join('');
        const semesterOptions = selected => periodOptions(selected || '1'); // Semester 1 unless the admin picks COM (all semesters) or Pre-acd
        const yearOptions = selected => [1, 2, 3, 4].map(y => `<option value="${y}"${String(y) === String(selected || '1') ? ' selected' : ''}>Year ${y} (semesters ${y * 2 - 1}–${y * 2})</option>`).join('');
        const linkTypeOptions = [['yt', 'YouTube playlist'], ['telegram', 'Telegram group / channel'], ['drive', 'Google Drive notes'], ['whatsapp', 'WhatsApp group'], ['default', 'Other website']]
            .map(([value, text]) => `<option value="${value}"${value === kept.linkType ? ' selected' : ''}>${text}</option>`).join('');
        // Departments grouped by faculty, so a long list is easy to scan; each group can be ticked or cleared at once.
        const groups = new Map();
        departments.forEach(department => {
            const key = `${department.university}\u0000${department.faculty}`;
            if (!groups.has(key)) groups.set(key, { university: department.university, faculty: department.faculty, items: [] });
            groups.get(key).items.push(department);
        });
        const departmentPicker = (preselected) => departments.length
            ? `<div class="admin-dept-tools">
                    <label>Find a department<input type="search" data-dept-filter placeholder="Type a name" autocomplete="off"></label>
                    <span class="admin-dept-count" data-dept-count aria-live="polite"></span>
                </div>
                <div class="admin-dept-scroll" data-dept-scroll>
                    <div class="admin-selected-chips" data-selected-dept-chips aria-label="Selected departments" aria-live="polite" hidden></div>
                    ${[...groups.values()].map(group => `<details class="admin-dept-group" data-dept-group>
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
        const visibilityFieldset = (legend, publicText, { mode, departments: preselected, courses: preselectedCourses, presets = false }) => `<fieldset class="admin-visibility">
                <legend>${legend}</legend>
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="public"${mode === 'public' ? ' checked' : ''}><span>${publicText}</span></label>
                ${activeUniversities.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="university"${mode === 'university' ? ' checked' : ''}><span>Whole university</span></label><div class="admin-university-choices" hidden>${universityPicker()}</div>` : ''}
                ${activeFaculties.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="faculty"${mode === 'faculty' ? ' checked' : ''}><span>Whole faculty</span></label><div class="admin-faculty-choices" hidden>${facultyPicker()}</div>` : ''}
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="selected"${mode === 'selected' ? ' checked' : ''}><span>Only selected departments</span></label>
                <div class="admin-department-choices" hidden>${departmentPicker(preselected)}</div>
                ${courses.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="course"${mode === 'course' ? ' checked' : ''}><span>Only selected degree courses</span></label>
                ${renderCoursePicker(courses, preselectedCourses)}` : ''}
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="admin"${mode === 'admin' ? ' checked' : ''}><span>Only admin (hidden from students)</span></label>
                ${presets ? `<div class="admin-audience-presets" data-audience-presets>
                    <label for="audiencePreset">Saved audience presets</label>
                    <div><select id="audiencePreset" data-preset-select aria-label="Choose a saved audience preset"><option value="">Choose a preset</option></select><button class="admin-secondary-button" type="button" data-preset-apply disabled>Use preset</button></div>
                    <div><input type="text" data-preset-name maxlength="60" placeholder="e.g. IT &amp; Engineering Sem 1" aria-label="Preset name"><button class="admin-link-button" type="button" data-preset-save>Save current selection</button></div>
                    <p class="admin-field-hint" data-preset-status role="status" aria-live="polite">Presets are saved in this browser.</p>
                </div>` : ''}
            </fieldset>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Add learning resource')}
<link href="/css/admin-resource-entry.css" rel="stylesheet">
${importTab ? '<link href="/css/admin-resource-import.css" rel="stylesheet">' : ''}
</head>
<body>
    ${adminTopbar('submit')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-form-container admin-add-resource">
        ${importTab
            ? pageHeader({ title: 'Add learning resources', intro: 'Import many links at once from a CSV or Excel file. Only secure https:// links are accepted.' })
            : pageHeader({ title: 'Add learning resources', intro: 'Four short steps. Students see the link in their library straight away. Only secure https:// links are accepted.' })}
        ${sectionTabs('resources', importTab ? 'import' : 'single', {}, { noLoading: true })}
        ${message ? `<div class="admin-alert ${messageType}" role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</div>` : ''}
        ${importTab ? `        <section class="admin-bulk-import" aria-labelledby="bulkTitle">
            <h2 id="bulkTitle">Import a file</h2>
            <p class="admin-import-intro">Bring your learning links into one place. Review every row before importing; only secure HTTPS addresses are accepted.</p>
            <form method="POST" action="/team/admin/import" enctype="multipart/form-data" data-bulk-import-form>
                <input type="hidden" name="action" value="bulk-import">
                <nav class="admin-import-stepper" aria-label="Import progress" data-import-stepper>
                    <ol>
                        <li class="is-current" data-step-indicator="1"><span>1</span><strong>Upload &amp; Configure</strong></li>
                        <li data-step-indicator="2"><span>2</span><strong>Map, Edit &amp; Validate</strong></li>
                        <li data-step-indicator="3"><span>3</span><strong>Review &amp; Import</strong></li>
                    </ol>
                </nav>
                <section class="admin-import-step" data-import-step="1" aria-labelledby="importStepOne">
                    <article class="admin-import-card" aria-labelledby="importStepOne">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">STEP 1 · FILE</p><h3 id="importStepOne">Template &amp; upload</h3><p>Upload a CSV or Excel workbook with one learning resource per row.</p></div>
                            <a class="admin-secondary-button" href="/team/admin/import?template=csv" download>Download CSV template</a></div>
                        <div class="admin-column-guide">
                            <div><strong>Required</strong><span class="admin-column-pill">title</span><span class="admin-column-pill">label</span><span class="admin-column-pill">url</span></div>
                            <details><summary>Optional columns</summary><div><span class="admin-column-pill">category</span><span class="admin-column-pill">semester</span><span class="admin-column-pill">linkType</span><span class="admin-column-pill">batch</span><span class="admin-column-pill">picture</span></div></details>
                        </div>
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
                                <p class="admin-field-hint" id="bulkFileHelp">Legacy .xls files are not supported; save them as .xlsx or CSV. Files are not imported until you confirm.</p>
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
                    </article>
                    <article class="admin-import-card" aria-labelledby="defaultSettingsTitle">
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">STEP 1 · DEFAULTS</p><h3 id="defaultSettingsTitle">Default fallback settings</h3><p>Applied only when the corresponding CSV or Excel cell is blank.</p></div></div>
                        <div class="admin-step-grid">
                            <div class="admin-form-group"><label for="defaultCategory">Default category <span title="Used only when a row's category cell is blank." aria-label="Used only when a row's category cell is blank.">ⓘ</span></label>
                                <select id="defaultCategory" name="defaultCategory">${categoryOptions('')}</select></div>
                            <div class="admin-form-group"><label for="defaultSemester">Default semester <span title="Used only when a row's semester cell is blank." aria-label="Used only when a row's semester cell is blank.">ⓘ</span></label>
                                <select id="defaultSemester" name="defaultSemester">${semesterOptions('')}</select></div>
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
                        <div class="admin-import-card-head"><div><p class="admin-import-kicker">STEP 3 · VISIBILITY</p><h3 id="importStepThree">Audience &amp; visibility</h3><p>Every imported resource will use this audience. You can save department or course selections as a preset.</p></div></div>
                        ${visibilityFieldset('Who can see the imported links?', 'Public — all registered students', { mode: 'selected', departments: new Set(), courses: new Set(), presets: true })}
                        <div class="admin-import-confirm" data-import-confirm aria-live="polite"></div>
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
                    ${[['stepWhat', 'Scope'], ['stepLink', 'Link details'], ['stepWho', 'Audience'], ['stepSave', 'Review']].map(([id, label], index) => `<li data-progress-item="${index + 1}"><a href="#${id}"><span class="admin-progress-number">${index + 1}</span><span class="admin-progress-label">${label}</span><span class="admin-progress-state" data-progress-state>To do</span></a></li>`).join('')}
                </ol>
            </nav>
            <section class="admin-step" aria-labelledby="stepWhat">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">1</span><h2 id="stepWhat">What is it, and when does it apply?</h2></div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="pageClass">Category</label>
                        <select id="pageClass" name="pageClass" required>${categoryOptions(kept.pageClass)}</select></div>
                    <fieldset class="admin-form-group admin-period-fieldset"><legend>Applies to</legend>
                        <div class="admin-period-options">
                            <label class="admin-period-choice"><input type="radio" name="periodKind" value="semester"${keptPeriodKind === 'semester' ? ' checked' : ''}><span>A semester</span></label>
                            <label class="admin-period-choice"><input type="radio" name="periodKind" value="year"${keptPeriodKind === 'year' ? ' checked' : ''}><span>A whole year <small>2 semesters</small></span></label>
                            <label class="admin-period-choice"><input type="radio" name="periodKind" value="programme"${keptPeriodKind === 'programme' ? ' checked' : ''}><span>Whole degree programme</span></label>
                        </div>
                    </fieldset>
                    <div class="admin-form-group" id="semesterPickerWrap"${keptPeriodKind === 'semester' ? '' : ' hidden'}><label for="semNumber">Semester</label>
                        <select id="semNumber" name="semNumber">${semesterOptions(kept.semNumber)}</select></div>
                    <div class="admin-form-group" id="yearPickerWrap"${keptPeriodKind === 'year' ? '' : ' hidden'}><label for="studyYear">Study year</label>
                        <select id="studyYear" name="studyYear">${yearOptions(kept.studyYear)}</select></div>
                    <div class="admin-form-group"><label for="batch">Batch (optional)</label>
                        <input id="batch" type="text" name="batch" maxlength="20" autocomplete="off" placeholder="For example: 20/21 or 24" value="${escapeHtml(kept.batch || '')}">
                        <p class="admin-field-hint">Which batch is this for? Students see it beside the link, and you can filter by it.</p></div>
                </div>
            </section>
            <section class="admin-step" aria-labelledby="stepLink">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">2</span><h2 id="stepLink">The link</h2></div>
                <div class="admin-form-group"><label for="title">Subject or title</label>
                    <input id="title" type="text" name="title" maxlength="160" placeholder="For example: Mathematics for IT (IT1101)" value="${escapeHtml(kept.title || '')}" required></div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="subjectImageSample">Subject picture (optional)</label>
                        <select id="subjectImageSample" name="subjectImageSample"><option value="">Default picture</option>${SAMPLE_PICTURES.map(item => `<option value="${escapeHtml(item.value)}"${item.value === kept.subjectImageSample ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}</select></div>
                    <div class="admin-form-group"><label for="subjectImageUrl">…or a picture address</label>
                        <input id="subjectImageUrl" type="url" name="subjectImageUrl" maxlength="2048" inputmode="url" placeholder="https://..." autocomplete="off" value="${escapeHtml(kept.subjectImageUrl || '')}">
                        <p class="admin-field-hint">Shown on the subject's card for all its links. An address wins over the sample; empty keeps the picture the subject already has.</p></div>
                </div>
                <div class="admin-form-group"><label for="url">Full link address</label>
                    <input id="url" type="url" name="url" maxlength="2048" inputmode="url" placeholder="https://..." value="${escapeHtml(kept.url || '')}" required>
                    <p class="admin-field-hint">Paste the whole address, starting with https://</p></div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="linkType">Link type</label>
                        <select id="linkType" name="linkType" required>${linkTypeOptions}</select></div>
                    <div class="admin-form-group"><label for="label">Button label</label>
                        <input id="label" type="text" name="label" maxlength="120" placeholder="YouTube Playlist 1" value="${escapeHtml(kept.label || '')}" required>
                        <p class="admin-field-hint">The words on the button students tap.</p></div>
                </div>
            </section>
            <section class="admin-step" aria-labelledby="stepWho">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">3</span><h2 id="stepWho">Who can see it?</h2></div>
                ${visibilityFieldset('Choose the audience', 'Public — all registered students, including other universities', { mode: keptMode, departments: keptDepartments, courses: keptCourses })}
            </section>
            <section class="admin-step admin-step-last" aria-labelledby="stepSave">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">4</span><h2 id="stepSave">Check and save</h2></div>
                <p class="admin-summary" id="resourceSummary" role="status" aria-live="polite">Choose who can see this link.</p>
                <article class="admin-student-preview" aria-label="Student card preview">
                    <p class="admin-student-preview-meta" data-preview-meta>Category · Semester</p>
                    <div data-student-card-preview></div>
                    <p class="admin-student-preview-audience" data-preview-audience>Choose an audience to see who can access this.</p>
                </article>
            </section>
            <div class="admin-resource-footer">
                <p class="admin-resource-save-summary" data-resource-save-summary role="status" aria-live="polite">Complete the required fields to save · Audience: 0 departments</p>
                <button class="admin-button" type="submit">Save resource</button>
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
            const periodRadios = form.querySelectorAll('input[name="periodKind"]');
            const semWrap = form.querySelector('#semesterPickerWrap');
            const yrWrap = form.querySelector('#yearPickerWrap');
            if (!radios.length || !choices) return;
            const boxes = (wrap = choices) => wrap ? [...wrap.querySelectorAll('input[type="checkbox"]')] : [];
            // Switch one list on (its boxes are sent, the first one is required while none is ticked) or off.
            const arm = (inputs, active) => {
                const hasSelection = inputs.some(input => input.checked);
                inputs.forEach((input, index) => { input.disabled = !active; input.required = active && index === 0 && !hasSelection; });
            };
            const count = choices.querySelector('[data-dept-count]');
            const courseCount = courseChoices?.querySelector('[data-course-count]');
            const summary = form.querySelector('#resourceSummary');
            function currentPeriodText() {
                const pKind = form.querySelector('input[name="periodKind"]:checked')?.value || 'semester';
                if (pKind === 'programme') return 'Whole degree programme';
                if (pKind === 'year') {
                    const yr = form.querySelector('#studyYear');
                    return yr && yr.selectedOptions[0] ? yr.selectedOptions[0].text : 'Whole year';
                }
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
            function update() {
                const pKind = form.querySelector('input[name="periodKind"]:checked')?.value || 'semester';
                if (semWrap) semWrap.hidden = pKind !== 'semester';
                if (yrWrap) yrWrap.hidden = pKind !== 'year';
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
                sentence();
            }
            radios.forEach(input => input.addEventListener('change', update));
            periodRadios.forEach(input => input.addEventListener('change', update));
            [choices, courseChoices, uniChoices, facChoices].filter(Boolean).forEach(w => w.addEventListener('change', update));
            form.addEventListener('change', event => { if (event.target.matches('#pageClass, #semNumber, #studyYear')) sentence(); });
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
    <script type="module" src="/js/admin-resource-form.js"></script>
    ${importTab ? '<script type="module" src="/js/admin-resource-import.js"></script><script type="module" src="/js/admin-resource-audience-presets.js"></script>' : ''}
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
