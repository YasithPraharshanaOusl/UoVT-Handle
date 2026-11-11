import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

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
        const [featureSettings, departments, categories] = await Promise.all([
            store.getSystemSettings(),
            store.getActiveDepartments(),
            store.getResourceCategories()
        ]);
        if (featureSettings.featureSubmissions === false) {
            return res.status(503).send('Resource submissions are temporarily disabled by the developer.');
        }

        let message = '';
        let messageType = '';
        if (req.method === 'POST') {
            if (req.body?.action === 'bulk-import') {
                const departmentIds = normalizeDepartmentIds(req.body?.departmentIds);
                const visibleToAll = req.body?.visibilityMode === 'public';
                const rows = Array.isArray(req.bulkRows) ? req.bulkRows : [];
                const entries = [];
                const invalidRows = [];
                rows.forEach((row, index) => {
                    const entry = {
                        category: categories.some(category => category.slug === row.category)
                            ? row.category : String(req.body?.defaultCategory || ''),
                        semester: /^[1-8]$/.test(row.semester) ? row.semester : String(req.body?.defaultSemester || ''),
                        title: row.title,
                        link: {
                            type: LINK_TYPES.includes(row.linkType) ? row.linkType : 'default',
                            label: row.label,
                            url: row.url
                        }
                    };
                    if (categories.some(category => category.slug === entry.category)
                        && /^[1-8]$/.test(entry.semester)
                        && entry.title && entry.link.label && isValidUrl(entry.link.url)
                        && (visibleToAll || departmentIds.length)) entries.push(entry);
                    else invalidRows.push(`Row ${index + 2}: invalid category, semester, title, label, URL, or visibility.`);
                });
                const result = entries.length
                    ? await store.bulkSaveResources(entries, { all: visibleToAll, departmentIds })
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
            const { pageClass, semNumber, title, linkType, label, url, visibilityMode } = req.body || {};
            const departmentIds = normalizeDepartmentIds(req.body?.departmentIds);
            const visibleToAll = visibilityMode === 'public';
            const validSubmission = categories.some(category => category.slug === pageClass)
                && /^[1-8]$/.test(String(semNumber))
                && typeof title === 'string' && title.trim().length > 0 && title.trim().length <= 160
                && LINK_TYPES.includes(linkType)
                && typeof label === 'string' && label.trim().length > 0 && label.trim().length <= 120
                && isValidUrl(url)
                && (visibleToAll || (
                    visibilityMode === 'selected'
                    && departmentIds.length > 0
                    && departmentIds.every(id => departments.some(department => String(department.id) === id))
                ));

            if (req.body?.action === 'bulk-import') {
                // The bulk form is handled above; do not also validate its single-link fields.
            } else if (!validSubmission) {
                message = 'Please complete all fields with valid information.';
                messageType = 'error';
            } else if (await store.saveResource(pageClass, String(semNumber), {
                title: title.trim(),
                link: { type: linkType, label: label.trim(), url: url.trim() }
            }, { all: visibleToAll, departmentIds })) {
                message = 'Resource saved. Access was updated for the selected departments without duplicating the link.';
                messageType = 'success';
            }
        }

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Add learning resource')}
</head>
<body>
    ${adminTopbar('submit')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-form-container">
        <h1>Add a learning resource</h1>
        <p class="admin-page-intro">Choose who may see the link, then paste the full https:// address. Students see it in their library straight away.</p>
        ${message ? `<div class="admin-alert ${messageType}">${escapeHtml(message)}</div>` : ''}
        <form method="POST" action="/team/admin/submit">
            <div class="admin-form-group">
                <label for="pageClass">Category</label>
                <select id="pageClass" name="pageClass" required>
                    ${categories.map(category => `<option value="${escapeHtml(category.slug)}">${escapeHtml(category.label)}</option>`).join('')}
                </select>
            </div>
            <div class="admin-form-group">
                <label for="semNumber">Semester</label>
                <select id="semNumber" name="semNumber" required>
                    ${Array.from({ length: 8 }, (_, index) => `<option value="${index + 1}">Semester ${index + 1}</option>`).join('')}
                </select>
            </div>
            <div class="admin-form-group">
                <label for="title">Subject or title</label>
                <input id="title" type="text" name="title" maxlength="160" placeholder="For example: Mathematics for IT (IT1101)" required>
            </div>
            <div class="admin-form-group">
                <label for="linkType">Link type</label>
                <select id="linkType" name="linkType" required>
                    <option value="yt">YouTube Playlist</option>
                    <option value="telegram">Telegram Group / Channel</option>
                    <option value="drive">Google Drive Notes</option>
                    <option value="whatsapp">WhatsApp Group</option>
                    <option value="default">Other Website</option>
                </select>
            </div>
            <div class="admin-form-group">
                <label for="label">Button label</label>
                <input id="label" type="text" name="label" maxlength="120" placeholder="YouTube Playlist 1" required>
            </div>
            <div class="admin-form-group">
                <label for="url">Full link address (URL)</label>
                <input id="url" type="url" name="url" maxlength="2048" placeholder="https://..." required>
            </div>
            <fieldset class="admin-visibility">
                <legend>Who can see this link?</legend>
                <label class="admin-choice">
                    <input type="radio" name="visibilityMode" value="public">
                    <span>Public — all registered students, including other universities</span>
                </label>
                <label class="admin-choice">
                    <input type="radio" name="visibilityMode" value="selected" checked>
                    <span>Only selected departments</span>
                </label>
                <div id="departmentChoices" class="admin-department-choices" hidden>
                    ${departments.length
                        ? departments.map((department, index) => `<label class="admin-choice"><input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}" ${index === 0 ? 'checked' : ''}><span>${escapeHtml(department.faculty)} — ${escapeHtml(department.name)}</span></label>`).join('')
                        : '<p>No active departments yet. Add one in Departments &amp; settings first.</p>'}
                </div>
            </fieldset>
            <button class="admin-button" type="submit">Save resource</button>
        </form>
        <section class="admin-bulk-import">
            <h2>Bulk import links</h2>
            <p>Upload a CSV or Excel file with columns: <code>category, semester, title, linkType, label, url</code>. Missing category or semester values use the defaults below. Only secure HTTPS links are accepted.</p>
            <form method="POST" action="/team/admin/submit" enctype="multipart/form-data">
                <input type="hidden" name="action" value="bulk-import">
                <div class="admin-form-group">
                    <label for="defaultCategory">Default category</label>
                    <select id="defaultCategory" name="defaultCategory">${categories.map(category => `<option value="${escapeHtml(category.slug)}">${escapeHtml(category.label)}</option>`).join('')}</select>
                </div>
                <div class="admin-form-group">
                    <label for="defaultSemester">Default semester</label>
                    <select id="defaultSemester" name="defaultSemester">${Array.from({ length: 8 }, (_, index) => `<option value="${index + 1}">Semester ${index + 1}</option>`).join('')}</select>
                </div>
                <div class="admin-form-group">
                    <label for="bulkFile">CSV or Excel file</label>
                    <input id="bulkFile" type="file" name="file" accept=".csv,.xlsx" required>
                </div>
                <fieldset class="admin-visibility">
                    <legend>Bulk link visibility</legend>
                    <label class="admin-choice"><input type="radio" name="visibilityMode" value="public"><span>Public — all registered students</span></label>
                    <label class="admin-choice"><input type="radio" name="visibilityMode" value="selected" checked><span>Only selected departments</span></label>
                    <div class="admin-department-choices">
                        ${departments.map((department, index) => `<label class="admin-choice"><input type="checkbox" name="departmentIds" value="${escapeHtml(String(department.id))}" ${index === 0 ? 'checked' : ''}><span>${escapeHtml(department.faculty)} — ${escapeHtml(department.name)}</span></label>`).join('')}
                    </div>
                </fieldset>
                <button class="admin-button" type="submit">Import file</button>
            </form>
        </section>
    </main>
    <script>
        // Each form with a visibility choice controls only its own department list.
        document.querySelectorAll('form').forEach(form => {
            const radios = form.querySelectorAll('input[name="visibilityMode"]');
            const choices = form.querySelector('.admin-department-choices');
            if (!radios.length || !choices) return;
            function update() {
                const checked = form.querySelector('input[name="visibilityMode"]:checked');
                const selectedOnly = !checked || checked.value === 'selected';
                choices.hidden = !selectedOnly;
                const inputs = [...choices.querySelectorAll('input[type="checkbox"]')];
                const hasSelection = inputs.some(input => input.checked);
                inputs.forEach((input, index) => {
                    input.disabled = !selectedOnly;
                    input.required = selectedOnly && index === 0 && !hasSelection;
                });
            }
            radios.forEach(input => input.addEventListener('change', update));
            choices.addEventListener('change', update);
            update();
        });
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
