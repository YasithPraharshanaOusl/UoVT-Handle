import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { periodOptions, readPeriod } from '../../../lib/library-period.js';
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
        await store.initialize();
        // The three reads do not depend on each other, so they start together (about one wait instead of two).
        // When submissions are switched off the two list reads are simply not used.
        const [featureSettings, departments, categories, degreeRows] = await Promise.all([
            store.getSystemSettings(),
            store.getActiveDepartments(),
            store.getResourceCategories(),
            // A failed course list must not take the page down: the "degree course" choice is then simply not offered.
            typeof store.getAllDegreeCourseRows === 'function'
                ? store.getAllDegreeCourseRows().catch(error => { console.error('Degree course list failed:', error); return []; })
                : []
        ]);
        const courses = pickableDegreeCourses(departments, degreeRows);
        // What the form chose: everybody, selected departments, or selected degree courses (each checked against the real lists).
        const audienceOf = body => {
            const mode = body?.visibilityMode;
            if (mode === 'public') return { ok: true, visibility: { all: true, departmentIds: [] } };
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
                    const entry = {
                        category: categories.some(category => category.slug === row.category)
                            ? row.category : String(req.body?.defaultCategory || ''),
                        semester: readPeriod(row.semester) !== null ? String(readPeriod(row.semester)) : String(req.body?.defaultSemester || ''),
                        title: row.title,
                        batch: batch.ok ? batch.value : null,
                        link: {
                            type: LINK_TYPES.includes(row.linkType) ? row.linkType : 'default',
                            label: row.label,
                            url: row.url
                        }
                    };
                    if (!batch.ok) invalidRows.push(`Row ${index + 2}: the batch can use letters, numbers, spaces and / - . only, up to ${MAX_BATCH_LENGTH} characters.`);
                    else if (categories.some(category => category.slug === entry.category)
                        && readPeriod(entry.semester) !== null
                        && entry.title && entry.link.label && isValidUrl(entry.link.url)
                        && audience.ok) entries.push(entry);
                    else invalidRows.push(`Row ${index + 2}: invalid category, semester, title, label, URL, or visibility.`);
                });
                const result = entries.length
                    ? await store.bulkSaveResources(entries, audience.visibility, { by: await adminUsername(store) || 'admin', role: 'import' })
                    : { imported: 0, failed: 0, errors: [] };
                result.failed += invalidRows.length;
                result.errors = [...invalidRows, ...(result.errors || [])].slice(0, 25);
                if (!rows.length) {
                    result.failed = 1;
                    result.errors = ['No rows were found. Use the documented column names and secure HTTPS URLs.'];
                }
                message = `Bulk import complete: ${result.imported} imported, ${result.failed} failed.${result.errors?.length ? ' ' + result.errors.join(' ') : ''}`;
                messageType = result.failed ? 'error' : 'success';
            }
            const { pageClass, semNumber, title, linkType, label, url } = req.body || {};
            const batchRead = readBatch(req.body?.batch);
            // The picture of the subject (S-08), optional: an address wins over the sample; empty leaves the subject's picture as it is.
            const imageRead = readSubjectImage(String(req.body?.subjectImageUrl || '').trim() || String(req.body?.subjectImageSample || ''));
            const validSubmission = categories.some(category => category.slug === pageClass)
                && readPeriod(String(semNumber)) !== null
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
            } else if (await store.saveResource(pageClass, String(semNumber), {
                title: title.trim(),
                link: { type: linkType, label: label.trim(), url: url.trim() },
                batch: batchRead.value
            }, audience.visibility, { by: await adminUsername(store) || 'admin', role: 'admin' })) {
                if (imageRead.value) await store.setSubjectImage?.(pageClass, String(semNumber), title.trim(), imageRead.value);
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
        const keptMode = ['public', 'course'].includes(kept.visibilityMode) && (kept.visibilityMode === 'public' || courses.length) ? kept.visibilityMode : 'selected';
        const categoryOptions = (selected) => categories.map(category => `<option value="${escapeHtml(category.slug)}"${category.slug === selected ? ' selected' : ''}>${escapeHtml(category.label)}</option>`).join('');
        const semesterOptions = selected => periodOptions(selected || '1'); // Semester 1 unless the admin picks COM (all semesters) or Pre-acd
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
                ${[...groups.values()].map(group => `<fieldset class="admin-dept-group" data-dept-group>
                    <legend>${escapeHtml(group.faculty)} <small>${escapeHtml(group.university)}</small></legend>
                    <div class="admin-dept-group-actions"><button class="admin-link-button" type="button" data-pick="all">Select all</button><button class="admin-link-button" type="button" data-pick="none">Clear</button></div>
                    ${group.items.map(department => `<label class="admin-choice" data-dept-item data-name="${escapeHtml(department.name.toLowerCase())}"><input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}" data-label="${escapeHtml(department.name)}"${preselected.has(String(department.id)) ? ' checked' : ''}><span>${escapeHtml(department.name)}</span></label>`).join('')}
                </fieldset>`).join('')}`
            : '<p class="admin-empty-state">No active departments yet. Add one in Universities &amp; links first.</p>';
        // Three choices: everybody, selected departments, or (only where a department has several degree courses) selected degree courses.
        const visibilityFieldset = (legend, publicText, { mode, departments: preselected, courses: preselectedCourses }) => `<fieldset class="admin-visibility">
                <legend>${legend}</legend>
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="public"${mode === 'public' ? ' checked' : ''}><span>${publicText}</span></label>
                <label class="admin-choice"><input type="radio" name="visibilityMode" value="selected"${mode === 'selected' ? ' checked' : ''}><span>Only selected departments</span></label>
                <div class="admin-department-choices" hidden>${departmentPicker(preselected)}</div>
                ${courses.length ? `<label class="admin-choice"><input type="radio" name="visibilityMode" value="course"${mode === 'course' ? ' checked' : ''}><span>Only selected degree courses</span></label>
                ${renderCoursePicker(courses, preselectedCourses)}` : ''}
            </fieldset>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Add learning resource')}
</head>
<body>
    ${adminTopbar('submit')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-form-container admin-add-resource">
        ${importTab
            ? pageHeader({ title: 'Add learning resources', intro: 'Import many links at once from a CSV or Excel file. Only secure https:// links are accepted.' })
            : pageHeader({ title: 'Add learning resources', intro: 'Four short steps. Students see the link in their library straight away. Only secure https:// links are accepted.' })}
        ${sectionTabs('resources', importTab ? 'import' : 'single')}
        ${message ? `<div class="admin-alert ${messageType}" role="${messageType === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</div>` : ''}
        ${importTab ? `        <section class="admin-bulk-import" aria-labelledby="bulkTitle">
            <h2 id="bulkTitle">Import a file</h2>
            <p>Upload a CSV or Excel file with columns: <code>category, semester, title, linkType, label, url</code> and, if you like, <code>batch</code>. The semester is 1 to 8, <code>COM</code> (common to all semesters) or <code>Pre-acd</code>. Missing category or semester values use the defaults below. Only secure HTTPS links are accepted.</p>
            <form method="POST" action="/team/admin/import" enctype="multipart/form-data">
                <input type="hidden" name="action" value="bulk-import">
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="defaultCategory">Default category</label>
                        <select id="defaultCategory" name="defaultCategory">${categoryOptions('')}</select></div>
                    <div class="admin-form-group"><label for="defaultSemester">Default semester</label>
                        <select id="defaultSemester" name="defaultSemester">${semesterOptions('')}</select></div>
                    <div class="admin-form-group"><label for="defaultBatch">Default batch (optional)</label>
                        <input id="defaultBatch" type="text" name="defaultBatch" maxlength="20" autocomplete="off" placeholder="For example: 20/21 or 24">
                        <p class="admin-field-hint">Used for rows that have no <code>batch</code> column.</p></div>
                </div>
                <div class="admin-form-group"><label for="bulkFile">CSV or Excel file</label>
                    <input id="bulkFile" type="file" name="file" accept=".csv,.xlsx" required></div>
                ${visibilityFieldset('Who can see the imported links?', 'Public — all registered students', { mode: 'selected', departments: new Set(), courses: new Set() })}
                <button class="admin-button" type="submit">Import file</button>
            </form>
        </section>` : `        <form method="POST" action="/team/admin/submit" id="resourceForm">
            <section class="admin-step" aria-labelledby="stepWhat">
                <div class="admin-step-head"><span class="admin-step-num" aria-hidden="true">1</span><h2 id="stepWhat">What is it, and for which semester?</h2></div>
                <div class="admin-step-grid">
                    <div class="admin-form-group"><label for="pageClass">Category</label>
                        <select id="pageClass" name="pageClass" required>${categoryOptions(kept.pageClass)}</select></div>
                    <div class="admin-form-group"><label for="semNumber">Semester</label>
                        <select id="semNumber" name="semNumber" required>${semesterOptions(kept.semNumber)}</select></div>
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
                <button class="admin-button" type="submit">Save resource</button>
            </section>
        </form>`}
    </main>
    <script>
        // Each form with an audience choice controls only its own department and degree-course lists.
        document.querySelectorAll('form').forEach(form => {
            const radios = form.querySelectorAll('input[name="visibilityMode"]');
            const choices = form.querySelector('.admin-department-choices');
            const courseChoices = form.querySelector('.admin-course-choices');
            if (!radios.length || !choices) return;
            const boxes = () => [...choices.querySelectorAll('input[type="checkbox"]')];
            const courseBoxes = () => courseChoices ? [...courseChoices.querySelectorAll('input[type="checkbox"]')] : [];
            // Switch one list on (its boxes are sent, the first one is required while none is ticked) or off.
            const arm = (inputs, active) => {
                const hasSelection = inputs.some(input => input.checked);
                inputs.forEach((input, index) => { input.disabled = !active; input.required = active && index === 0 && !hasSelection; });
            };
            const count = choices.querySelector('[data-dept-count]');
            const summary = form.querySelector('#resourceSummary');
            function sentence() {
                if (!summary) return;
                const mode = form.querySelector('input[name="visibilityMode"]:checked');
                const category = form.querySelector('#pageClass');
                const semester = form.querySelector('#semNumber');
                const where = category && semester ? 'Will appear under ' + category.selectedOptions[0].text + ' → ' + semester.selectedOptions[0].text + ', for ' : '';
                if (mode && mode.value === 'public') { summary.textContent = where + 'all registered students, from every university.'; return; }
                if (mode && mode.value === 'course') {
                    const picked = courseBoxes().filter(box => box.checked).map(box => box.dataset.label);
                    if (!picked.length) { summary.textContent = 'Choose at least one degree course, or make it public.'; return; }
                    const whoCourses = picked.length === 1 ? picked[0] : picked.length === 2 ? picked[0] + ' and ' + picked[1] : picked[0] + ' and ' + (picked.length - 1) + ' more degree courses';
                    summary.textContent = where + 'students of ' + whoCourses + '.';
                    return;
                }
                const names = boxes().filter(box => box.checked).map(box => box.dataset.label);
                if (!names.length) { summary.textContent = 'Choose at least one department, or make it public.'; return; }
                const who = names.length === 1 ? names[0] : names.length === 2 ? names[0] + ' and ' + names[1] : names[0] + ' and ' + (names.length - 1) + ' more departments';
                summary.textContent = where + 'students of ' + who + '.';
            }
            function update() {
                const checked = form.querySelector('input[name="visibilityMode"]:checked');
                const selectedOnly = !checked || checked.value === 'selected';
                const courseOnly = Boolean(checked) && checked.value === 'course';
                choices.hidden = !selectedOnly;
                if (courseChoices) courseChoices.hidden = !courseOnly;
                const inputs = boxes();
                arm(inputs, selectedOnly);
                arm(courseBoxes(), courseOnly);
                if (count) count.textContent = inputs.filter(input => input.checked).length + ' selected';
                sentence();
            }
            radios.forEach(input => input.addEventListener('change', update));
            choices.addEventListener('change', update);
            if (courseChoices) courseChoices.addEventListener('change', update);
            form.addEventListener('change', event => { if (event.target.matches('#pageClass, #semNumber')) sentence(); });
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
