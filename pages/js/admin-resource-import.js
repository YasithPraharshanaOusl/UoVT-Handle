import { detectResourcePlatform } from './resource-link-platform.js';
import { parseCsvTable } from './admin-resource-csv.js';
import { renderStudentCardPreview } from './admin-student-card-preview.js';
(() => {
    const form = document.querySelector('[data-bulk-import-form]');
    const fileInput = document.getElementById('bulkFile');
    if (!form || !fileInput) return;
    const zone = form.querySelector('[data-upload-zone]');
    const feedback = form.querySelector('[data-upload-feedback]');
    const previewBody = form.querySelector('[data-preview-rows]');
    const previewCounts = form.querySelector('[data-preview-counts]');
    const previewEmpty = form.querySelector('[data-preview-empty]');
    const summary = form.querySelector('[data-import-summary]');
    const nextButton = form.querySelector('[data-import-next]');
    const backButton = form.querySelector('[data-import-back]');
    const submit = form.querySelector('[data-import-submit]');
    const mappingPanel = form.querySelector('[data-column-mapping]');
    const cloudUrl = form.querySelector('[data-cloud-url]');
    const cloudLoad = form.querySelector('[data-cloud-load]');
    const pastedRows = form.querySelector('[data-paste-rows]');
    const pasteLoad = form.querySelector('[data-paste-load]');
    const errorExport = form.querySelector('[data-export-errors]');
    const state = { rows: [], file: null, headerErrors: [], step: 1, generation: 0, dirty: false, headers: [], matrix: [], mapping: {}, history: [] };
    const MAX_BYTES = 5 * 1024 * 1024;
    const MAX_ROWS = 2000;
    const CSV_FIELDS = ['category', 'semester', 'title', 'linkType', 'label', 'url', 'batch', 'picture'];
    const REQUIRED_FIELDS = ['title', 'label', 'url'];
    const FIELD_LABELS = { category: 'Category', semester: 'Semester', title: 'Title', linkType: 'Link type', label: 'Button label', url: 'URL', batch: 'Batch', picture: 'Picture' };
    const FIELD_ALIASES = {
        category: ['category'], semester: ['semester'], title: ['title', 'subject', 'subjecttitle', 'resourcetitle'],
        linkType: ['linktype', 'type'], label: ['label', 'linklabel', 'buttonlabel'], url: ['url', 'linkurl', 'website', 'webaddress', 'hyperlink'],
        batch: ['batch'], picture: ['picture', 'subjectimageurl', 'image', 'imageurl']
    };
    const normalizeHeader = value => String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    const autoTagType = value => detectResourcePlatform(value) || '';
    const fixIssue = form.querySelector('[data-first-issue]');
    let source = 'file';
    let cloudRequest = 0;
    fixIssue.addEventListener('click', () => {
        const field = state.headerErrors[0];
        const first = previewBody.querySelector('tr.is-invalid');
        const target = field ? mappingPanel.querySelector(`[data-map-field="${field}"]`)
            : first?.querySelector('[aria-invalid="true"]') || first?.querySelector('input');
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'center', inline: 'nearest' });
    });
    function mappingIssues() {
        return REQUIRED_FIELDS.filter(field => !Number.isInteger(state.mapping[field]));
    }
    function applyMapping() {
        state.history.length = 0;
        state.headerErrors = mappingIssues();
        state.autoTagged = false;
        state.rows = state.matrix.slice(1).map((cells, index) => {
            const row = { sourceRow: index + 2 };
            for (const field of CSV_FIELDS) {
                const column = state.mapping[field];
                row[field] = Number.isInteger(column) ? String(cells[column] ?? '').trim() : '';
            }
            if (!row.linkType && form.querySelector('[data-auto-tag]')?.checked) {
                row.linkType = autoTagType(row.url);
                state.autoTagged ||= Boolean(row.linkType);
            }
            return row;
        });
        if (state.rows.length > MAX_ROWS) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString()} resource rows.`);
    }
    function setMatrix(matrix, { compatibleUpload = false } = {}) {
        if (!Array.isArray(matrix) || matrix.length < 2) throw new Error('Add at least one resource row below the header.');
        state.matrix = matrix.slice(0, MAX_ROWS + 2).map(row => Array.isArray(row) ? row.slice(0, 12).map(value => String(value ?? '').trim().slice(0, 2000)) : []);
        state.headers = state.matrix[0].map(value => String(value ?? '').trim());
        state.mapping = Object.fromEntries(CSV_FIELDS.map(field => {
            const aliases = FIELD_ALIASES[field];
            const index = state.headers.findIndex(header => aliases.includes(normalizeHeader(header)));
            return [field, index < 0 ? null : index];
        }));
        applyMapping();
        const backendAliases = {
            ...FIELD_ALIASES,
            url: ['url', 'linkurl'],
            title: ['title', 'subject'],
            label: ['label', 'linklabel']
        };
        const schemaCompatible = CSV_FIELDS.every(field => {
            const column = state.mapping[field];
            return !Number.isInteger(column) || backendAliases[field].includes(normalizeHeader(state.headers[column]));
        });
        state.dirty = !compatibleUpload || !schemaCompatible || state.autoTagged;
        renderMapping();
    }
    function renderMapping() {
        if (!mappingPanel) return;
        mappingPanel.replaceChildren();
        mappingPanel.hidden = !state.headers.length;
        if (!state.headers.length) return;
        const heading = document.createElement('strong');
        heading.textContent = 'Map columns';
        const description = document.createElement('p');
        description.textContent = 'Check the automatic matches. Required fields need a source column.';
        mappingPanel.append(heading, description);
        const grid = document.createElement('div');
        grid.className = 'admin-column-map-grid';
        CSV_FIELDS.forEach(field => {
            const label = document.createElement('label');
            label.textContent = `${FIELD_LABELS[field]}${REQUIRED_FIELDS.includes(field) ? ' *' : ''}`;
            const select = document.createElement('select');
            select.dataset.mapField = field;
            select.setAttribute('aria-label', `Map ${FIELD_LABELS[field]} column`);
            select.add(new Option('Not mapped', ''));
            state.headers.forEach((header, index) => select.add(new Option(`${index + 1}. ${header || '(blank header)'}`, String(index))));
            if (Number.isInteger(state.mapping[field])) select.value = String(state.mapping[field]);
            label.append(select);
            grid.append(label);
        });
        mappingPanel.append(grid);
        mappingPanel.hidden = false;
        mappingPanel.querySelectorAll('[data-map-field]').forEach(select => select.addEventListener('change', () => {
            state.mapping[select.dataset.mapField] = select.value === '' ? null : Number(select.value);
            state.dirty = true;
            // Remapping a column must preserve edits to other columns and removed rows.
            const field = select.dataset.mapField;
            state.headerErrors = mappingIssues();
            state.history.length = 0;
            for (const row of state.rows) {
                const cells = state.matrix[row.sourceRow - 1];
                row[field] = select.value === '' ? '' : cells[Number(select.value)] || '';
                if (field === 'url' && state.mapping.linkType === null && form.querySelector('[data-auto-tag]').checked) row.linkType = autoTagType(row.url);
            }
            renderPreview();
        }));
    }
    function showFeedback(file, { errors = [], warnings = [], summary: detailText = '' } = {}) {
        if (!feedback) return;
        feedback.replaceChildren();
        feedback.hidden = false;
        feedback.classList.toggle('has-errors', errors.length > 0);
        feedback.classList.toggle('has-warnings', !errors.length && warnings.length > 0);
        const heading = document.createElement('strong');
        heading.textContent = file ? `${file.name} · ${formatBytes(file.size)}` : 'No file selected';
        feedback.append(heading);
        if (detailText) {
            const detail = document.createElement('p');
            detail.textContent = detailText;
            feedback.append(detail);
        }
        for (const [kind, messages] of [['error', errors], ['warning', warnings]]) {
            if (!messages.length) continue;
            const list = document.createElement('ul');
            list.setAttribute('aria-label', kind === 'error' ? 'File errors' : 'File review notes');
            messages.forEach(message => {
                const item = document.createElement('li');
                item.textContent = message;
                list.append(item);
            });
            feedback.append(list);
        }
    }
    function formatBytes(bytes) {
        return bytes < 1024 * 1024
            ? `${Math.max(1, Math.round(bytes / 1024))} KB`
            : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    const defaultPeriodKind = () => form.querySelector('[name="defaultPeriodKind"]:checked')?.value || 'semester';
    function defaultSemesterValue() {
        const scope = defaultPeriodKind();
        return scope === 'common' ? '0'
            : scope === 'pre-academic' ? '9'
                : form.querySelector('#defaultSemester')?.value || '';
    }
    function updateDefaultScopeSelection() {
        const scope = defaultPeriodKind();
        const picker = form.querySelector('[data-default-semester-picker]');
        const select = form.querySelector('#defaultSemester');
        const fixed = form.querySelector('[data-default-fixed-semester]');
        const needsSemester = scope === 'semester';
        if (picker) picker.hidden = !needsSemester;
        if (select) select.disabled = !needsSemester;
        if (fixed) {
            fixed.disabled = needsSemester;
            fixed.value = scope === 'common' ? '0' : '9';
        }
    }
    function updateDefaultSemesterCaption() {
        updateDefaultScopeSelection();
        const caption = form.querySelector('[data-default-semester-caption]');
        if (!caption) return;
        const scope = defaultPeriodKind();
        const label = form.querySelector('#defaultSemester')?.selectedOptions[0]?.textContent || 'the selected semester';
        const destination = scope === 'common' ? 'the Common tab'
            : scope === 'pre-academic' ? 'the Pre-academic tab'
                : `the ${label} tab`;
        caption.textContent = `Used only when a row's semester is blank; those resources appear in ${destination}.`;
    }
    function audienceSelection() {
        const mode = form.querySelector('[name="visibilityMode"]:checked')?.value || 'selected';
        const selector = mode === 'course' ? '[name="degreeCourseIds"]'
            : mode === 'university' ? '[name="universityIds"]'
                : mode === 'faculty' ? '[name="facultyIds"]' : '[name="departmentIds"]';
        const selected = [...form.querySelectorAll(`${selector}:checked`)];
        const count = selected.length;
        const labels = {
            public: 'All registered students',
            admin: 'Admin only',
            selected: `${count} ${count === 1 ? 'Department' : 'Departments'}`,
            course: `${count} ${count === 1 ? 'Course' : 'Courses'}`,
            university: `${count} ${count === 1 ? 'University' : 'Universities'}`,
            faculty: `${count} ${count === 1 ? 'Faculty' : 'Faculties'}`
        };
        const global = ['public', 'admin'].includes(mode);
        const names = global ? '' : selected.map(input => input.dataset.label || input.closest('label')?.textContent.trim()).join(', ');
        return { count, label: labels[mode] || 'Choose audience', names, ready: global || count > 0 };
    }
    function validateRows() {
        const seenUrls = new Set();
        const defaultBatch = form.querySelector('#defaultBatch')?.value.trim() || '';
        return state.rows.map(row => {
            const errors = [];
            const warnings = [];
            const title = String(row.title || '').trim();
            const label = String(row.label || '').trim();
            if (!title) errors.push('Missing title');
            else if (title.length > 160) errors.push('Title exceeds 160 characters');
            if (!label) errors.push('Missing label');
            else if (label.length > 120) errors.push('Button label exceeds 120 characters');
            let secure = false;
            try {
                const url = new URL(String(row.url || '').trim());
                secure = url.protocol === 'https:' && String(row.url || '').trim().length <= 2048;
            } catch { secure = false; }
            if (!secure) errors.push('HTTPS URL required');
            const batch = String(row.batch || '').trim() ? String(row.batch).replace(/\s+/g, ' ').trim() : defaultBatch;
            if (batch && (!/^[A-Za-z0-9][A-Za-z0-9 ./,&+-]*$/.test(batch) || batch.length > 20)) errors.push('Invalid batch');
            const picture = String(row.picture || '').trim();
            const samplePictures = ['/subject-images/book.svg', '/subject-images/code.svg', '/subject-images/math.svg', '/subject-images/science.svg', '/subject-images/network.svg', '/subject-images/design.svg'];
            if (picture && !samplePictures.includes(picture)) {
                let validPicture = false;
                try {
                    const imageUrl = new URL(picture);
                    validPicture = /^https:\/\/[^/]/i.test(picture) && imageUrl.protocol === 'https:' && Boolean(imageUrl.hostname) && !imageUrl.username && !imageUrl.password && picture.length <= 2048 && !/[\s\u0000-\u001f\u007f"'<>\\]/.test(picture);
                } catch { validPicture = false; }
                if (!validPicture) errors.push('Invalid picture URL');
            }
            const duplicateKey = String(row.url || '').trim().replace(/\/+$/, '').toLowerCase();
            const duplicate = Boolean(duplicateKey && seenUrls.has(duplicateKey));
            if (duplicate) warnings.push(form.querySelector('[data-duplicate-mode]')?.value === 'skip'
                ? 'Duplicate URL · skipped on import'
                : 'Duplicate URL · exact matches update existing resources');
            if (duplicateKey) seenUrls.add(duplicateKey);
            return { errors, warnings, duplicate, valid: errors.length === 0 };
        });
    }
    function updateSummary(results = validateRows()) {
        const duplicateMode = form.querySelector('[data-duplicate-mode]')?.value || 'update';
        const duplicatesSkipped = duplicateMode === 'skip' ? results.filter(result => result.duplicate && result.valid).length : 0;
        const valid = results.filter(result => result.valid).length - duplicatesSkipped;
        const invalid = results.filter(result => !result.valid).length;
        const audience = audienceSelection();
        const fileReady = source === 'file' && state.rows.length > 0;
        const needsMapping = state.headerErrors.length > 0;
        fixIssue.hidden = !needsMapping && !invalid;
        fixIssue.textContent = needsMapping ? 'Map ' + FIELD_LABELS[state.headerErrors[0]] + ' column' : 'Fix first issue';
        if (previewCounts) {
            previewCounts.textContent = `${valid.toLocaleString()} ready to import · ${invalid.toLocaleString()} need attention` +
                (duplicatesSkipped ? ` · ${duplicatesSkipped.toLocaleString()} duplicate${duplicatesSkipped === 1 ? '' : 's'} will be skipped` : '') +
                ` · ${state.rows.length.toLocaleString()} total`;
        }
        if (summary) {
            const fileText = fileReady
                ? `${valid.toLocaleString()} valid link${valid === 1 ? '' : 's'}${invalid ? ` · ${invalid} need${invalid === 1 ? 's' : ''} fixing` : ''}` +
                    (duplicatesSkipped ? ` · ${duplicatesSkipped} duplicate${duplicatesSkipped === 1 ? '' : 's'} skipped` : '')
                : '';
            const instruction = source === 'cloud' ? 'Load a cloud sheet' : source === 'paste' ? 'Paste and load rows'
                : !audience.ready ? 'Choose an audience to continue' : !fileReady ? 'Choose a CSV or Excel file'
                    : needsMapping ? 'Map missing columns in Check rows' : fileText;
            summary.textContent = audience.ready ? instruction + ' · ' + audience.label : instruction;
        }
        const confirm = form.querySelector('[data-import-confirm]');
        if (confirm && state.step === 3) {
            const file = state.file?.name || '';
            const visibility = audience.names || audience.label;
            confirm.textContent = [file, `${valid.toLocaleString()} valid link${valid === 1 ? '' : 's'} · ${visibility}`,
                duplicatesSkipped ? duplicatesSkipped + ' repeated URLs skipped' : ''].filter(Boolean).join('\n');
        }
        if (submit) submit.disabled = !fileReady || state.headerErrors.length > 0 || invalid > 0 || !audience.ready;
        const scopePicker = form.querySelector('[data-default-scope-picker]');
        if (scopePicker) scopePicker.disabled = !audience.ready;
        const firstHint = form.querySelector('[data-audience-first]');
        if (firstHint) firstHint.hidden = audience.ready;
        if (nextButton && state.step === 1) nextButton.disabled = !fileReady || !audience.ready;
        if (nextButton && state.step === 2) nextButton.disabled = !fileReady || !audience.ready || needsMapping || invalid > 0;
        return results;
    }
    function renderValidation(results = validateRows()) {
        if (!previewBody) return;
        [...previewBody.rows].forEach((tableRow, index) => {
            const result = results[index];
            if (!result) return;
            tableRow.classList.toggle('is-invalid', result.errors.length > 0);
            tableRow.classList.toggle('is-warning', !result.errors.length && result.warnings.length > 0);
            tableRow.hidden = Boolean(form.querySelector('[data-errors-only]')?.checked && result.valid);
            tableRow.querySelectorAll('[data-preview-field]').forEach(input => {
                const issue = input.dataset.previewField === 'title' ? result.errors.some(error => ['Missing title', 'Title exceeds 160 characters'].includes(error))
                    : input.dataset.previewField === 'label' ? result.errors.some(error => ['Missing label', 'Button label exceeds 120 characters'].includes(error))
                        : result.errors.includes('HTTPS URL required');
                if (issue) input.setAttribute('aria-invalid', 'true');
                else input.removeAttribute('aria-invalid');
            });
            const status = tableRow.querySelector('[data-row-status]');
            status.textContent = [...result.errors, ...result.warnings].join(' · ') || 'Ready';
            status.classList.toggle('is-valid', result.valid);
            status.classList.toggle('is-invalid', !result.valid);
            status.classList.toggle('is-warning', result.warnings.length > 0);
        });
        if (previewEmpty) previewEmpty.hidden = [...previewBody.rows].some(row => !row.hidden);
        if (errorExport) errorExport.disabled = !results.some(result => !result.valid);
        updateSummary(results);
    }
    function createPreviewRow(row, index) {
        const tr = document.createElement('tr');
        tr.dataset.previewIndex = String(index);
        const rowNumber = document.createElement('th');
        rowNumber.scope = 'row';
        rowNumber.textContent = String(row.sourceRow || index + 2);
        tr.append(rowNumber);
        for (const [field, label] of [['title', 'title'], ['label', 'button label'], ['url', 'URL']]) {
            const td = document.createElement('td');
            const input = document.createElement('input');
            input.type = 'text';
            input.value = String(row[field] || '');
            input.maxLength = field === 'title' ? 160 : field === 'label' ? 120 : 2048;
            input.dataset.previewField = field;
            input.setAttribute('aria-label', `Edit row ${row.sourceRow || index + 2} ${label}`);
            input.autocomplete = 'off';
            td.append(input);
            tr.append(td);
        }
        const statusCell = document.createElement('td');
        const status = document.createElement('span');
        status.dataset.rowStatus = '';
        statusCell.append(status);
        tr.append(statusCell);
        const actions = document.createElement('td');
        const remove = document.createElement('button');
        remove.className = 'admin-link-button';
        remove.type = 'button';
        remove.dataset.removeRow = '';
        remove.setAttribute('aria-label', `Remove row ${row.sourceRow || index + 2}`);
        remove.textContent = 'Remove';
        actions.append(remove);
        tr.append(actions);
        return tr;
    }
    function renderPreview() {
        if (!previewBody) return;
        previewBody.replaceChildren(...state.rows.map(createPreviewRow));
        renderValidation();
    }
    function parseCsv(contents) {
        const matrix = parseCsvTable(contents.replace(/^\ufeff/, ''));
        if (!matrix?.length) throw new Error('The CSV is empty or has an unfinished quoted field.');
        setMatrix(matrix, { compatibleUpload: true });
    }
    async function parseExcel(file, generation) {
        const payload = new FormData();
        payload.append('file', file);
        const response = await fetch('/team/admin/import/preview', {
            method: 'POST',
            body: payload,
            credentials: 'same-origin',
            headers: { Accept: 'application/json' }
        });
        const result = await response.json();
        if (generation !== state.generation || fileInput.files?.[0] !== file) return;
        if (!response.ok) throw new Error(result.error || 'The Excel file could not be read.');
        if (result.tooManyRows) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString()} resource rows.`);
        setMatrix(result.matrix, { compatibleUpload: true });
    }
    function setStep(step) {
        const changed = state.step !== step;
        state.step = step;
        form.querySelectorAll('[data-import-step]').forEach(section => { section.hidden = Number(section.dataset.importStep) !== step; });
        form.querySelectorAll('[data-step-indicator]').forEach(item => {
            const number = Number(item.dataset.stepIndicator);
            item.classList.toggle('is-current', number === step);
            item.classList.toggle('is-complete', number < step);
            if (number === step) item.setAttribute('aria-current', 'step');
            else item.removeAttribute('aria-current');
        });
        if (backButton) backButton.hidden = step === 1;
        if (nextButton) {
            nextButton.hidden = step === 3;
            nextButton.textContent = step === 1 ? 'Preview file' : 'Continue to confirm';
        }
        if (submit) submit.hidden = step !== 3;
        const heading = form.querySelector(`[data-import-step="${step}"] h3`);
        if (heading && changed) {
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
            window.scrollTo({ top: 0, behavior: 'auto' });
        }
        updateSummary();
    }
    function csvCell(value) {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }
    function pushHistory(change) {
        state.history.push(change);
        if (state.history.length > 100) state.history.shift();
    }
    function undoLastChange() {
        const change = state.history.pop();
        if (!change) return;
        if (change.kind === 'edit') {
            state.rows[change.index][change.field] = change.value;
            const input = previewBody.querySelector(`[data-preview-index="${change.index}"] [data-preview-field="${change.field}"]`);
            if (input) input.value = change.value;
        } else if (change.kind === 'remove') {
            state.rows.splice(change.index, 0, change.row);
        } else if (change.kind === 'replace') {
            change.changes.forEach(item => { state.rows[item.index][item.field] = item.value; });
        }
        state.dirty = true;
        renderPreview();
    }
    function exportErrorRows() {
        const results = validateRows();
        const invalidRows = state.rows.filter((row, index) => !results[index].valid);
        const csv = [CSV_FIELDS.join(','), ...invalidRows.map(row => CSV_FIELDS.map(field => csvCell(row[field])).join(','))].join('\r\n');
        const objectUrl = URL.createObjectURL(new Blob([`\ufeff${csv}\r\n`], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = 'resource-import-errors.csv';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    }
    function openStudentPreview() {
        const index = validateRows().findIndex(result => result.valid);
        if (index < 0) {
            showFeedback(state.file, { errors: ['Fix at least one row before opening a student preview.'] });
            return;
        }
        const row = state.rows[index];
        const dialog = form.querySelector('[data-student-dialog]');
        const semester = String(row.semester || defaultSemesterValue());
        const periodLabel = ['0', 'com', 'common', 'common (all semesters)'].includes(semester.trim().toLowerCase())
            ? 'Common (all semesters)'
            : ['9', 'pre', 'pre-acd', 'pre-academic'].includes(semester.trim().toLowerCase())
                ? 'Pre-academic'
                : /^\d{1,2}$/.test(semester.trim()) ? `${form.dataset.termLabel || 'Semester'} ${semester.trim()}`
                    : form.querySelector('#defaultSemester')?.selectedOptions[0]?.textContent || 'Semester';
        dialog.querySelector('[data-student-preview-meta]').textContent = `${row.category || form.querySelector('#defaultCategory')?.selectedOptions[0]?.textContent || 'Category'} • ${periodLabel}`;
        renderStudentCardPreview(dialog.querySelector('[data-student-card-preview]'), row);
        dialog.querySelector('[data-student-preview-audience]').textContent = `Audience: ${audienceSelection().label}`;
        dialog.showModal();
    }
    function attachReviewedFile() {
        if (!state.dirty) return true;
        const contents = [CSV_FIELDS.map(csvCell).join(','), ...state.rows.map(row => CSV_FIELDS.map(field => csvCell(row[field])).join(','))].join('\r\n');
        const reviewed = new File([`\ufeff${contents}\r\n`], state.file.name.replace(/\.(xlsx|csv)$/i, '') + '-reviewed.csv', { type: 'text/csv' });
        if (reviewed.size > MAX_BYTES) {
            showFeedback(state.file, { errors: ['The reviewed CSV is over the 5 MB limit. Remove rows or shorten cell values, then try again.'] });
            return false;
        }
        try {
            const transfer = new DataTransfer();
            transfer.items.add(reviewed);
            fileInput.files = transfer.files;
            return true;
        } catch {
            showFeedback(state.file, { errors: ['Your browser could not prepare the reviewed file. Use a recent browser and try again.'] });
            return false;
        }
    }
    async function reviewFile() {
        const generation = ++state.generation;
        const file = fileInput.files?.[0];
        state.history.length = 0;
        form.querySelector('[data-errors-only]').checked = false;
        state.file = file || null;
        state.rows = [];
        state.headerErrors = [];
        state.headers = [];
        state.matrix = [];
        state.mapping = {};
        state.dirty = false;
        renderMapping();
        fileInput.removeAttribute('aria-invalid');
        updateSummary();
        if (!file) {
            if (feedback) feedback.hidden = true;
            if (nextButton) nextButton.disabled = true;
            renderPreview();
            return;
        }
        const extension = file.name.split('.').pop().toLowerCase();
        const errors = [];
        if (!['csv', 'xlsx'].includes(extension)) errors.push('Choose a .csv or .xlsx file. Older .xls files are not supported.');
        if (file.size > MAX_BYTES) errors.push('This file is over the 5 MB limit.');
        if (!file.size) errors.push('This file is empty.');
        if (errors.length) {
            fileInput.setAttribute('aria-invalid', 'true');
            showFeedback(file, { errors });
            updateSummary();
            return;
        }
        showFeedback(file, { summary: extension === 'csv' ? 'Reading CSV rows…' : 'Securely reading Excel rows…' });
        try {
            if (extension === 'csv') {
                const contents = await file.text();
                if (generation !== state.generation || fileInput.files?.[0] !== file) return;
                parseCsv(contents);
            } else {
                await parseExcel(file, generation);
            }
            if (generation !== state.generation || fileInput.files?.[0] !== file) return;
            if (state.rows.length > MAX_ROWS) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString()} resource rows.`);
            showFeedback(file, { summary: `${state.rows.length.toLocaleString()} resource rows found. Required headers: title, label, url. Check every row before importing.` });
            renderPreview();
        } catch (error) {
            if (generation !== state.generation || fileInput.files?.[0] !== file) return;
            state.rows = [];
            fileInput.setAttribute('aria-invalid', 'true');
            showFeedback(file, { errors: [error.message || 'The file could not be read. Try saving it again and choose it once more.'] });
            renderPreview();
        }
        updateSummary();
    }
    function attachSourceFile(file) {
        try {
            const transfer = new DataTransfer();
            transfer.items.add(file);
            fileInput.files = transfer.files;
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        } catch {
            showFeedback(file, { errors: ['Your browser could not attach this source. Choose a file with the file picker instead.'] });
            return false;
        }
    }
    function sourceCsv(matrix, name) {
        if (!Array.isArray(matrix) || matrix.length < 2) throw new Error('Add a header row and at least one resource row.');
        if (matrix.length - 1 > MAX_ROWS) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString()} resource rows.`);
        const content = matrix.map(row => row.map(csvCell).join(',')).join('\r\n');
        const file = new File([`\ufeff${content}\r\n`], name, { type: 'text/csv' });
        if (file.size > MAX_BYTES) throw new Error('This source is over the 5 MB limit.');
        if (attachSourceFile(file)) form.querySelector('[data-source-tab="file"]').click();
    }
    function pastedMatrix(text) {
        const value = text.trim();
        if (!value) throw new Error('Paste a header row and at least one resource row.');
        if (value.includes('\t')) return value.split(/\r?\n/).map(line => line.split('\t'));
        const matrix = parseCsvTable(value);
        if (!matrix) throw new Error('The pasted CSV has an unfinished quoted field.');
        return matrix;
    }
    function cloudExportUrl(value) {
        let url;
        try { url = new URL(value.trim()); } catch { throw new Error('Enter a valid Google Sheets or OneDrive URL.'); }
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Cloud sheets must use a secure HTTPS share link.');
        if (url.hostname === 'docs.google.com') {
            const match = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
            if (!match) throw new Error('Use a Google Sheets share URL, not a document or Drive file link.');
            const exportUrl = new URL(`/spreadsheets/d/${match[1]}/export?format=csv`, 'https://docs.google.com');
            const gid = url.searchParams.get('gid');
            if (gid && /^\d+$/.test(gid)) exportUrl.searchParams.set('gid', gid);
            return exportUrl;
        }
        if (url.hostname === '1drv.ms' || url.hostname === 'onedrive.live.com') {
            url.searchParams.set('download', '1');
            return url;
        }
        throw new Error('For privacy, only Google Sheets and OneDrive share URLs can be fetched.');
    }
    async function loadCloudSheet() {
        if (!cloudUrl?.value.trim()) {
            showFeedback(null, { errors: ['Paste a public Google Sheets or OneDrive share URL first.'] });
            return;
        }
        if (cloudLoad.disabled) return;
        const request = ++cloudRequest;
        cloudLoad.disabled = true;
        cloudLoad.textContent = 'Loading…';
        try {
            const url = cloudExportUrl(cloudUrl.value);
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), 15000);
            let response;
            try {
                response = await fetch(url, { credentials: 'omit', mode: 'cors', redirect: 'follow', signal: controller.signal });
            } finally {
                window.clearTimeout(timeout);
            }
            if (!response.ok) throw new Error('The sheet could not be downloaded. Check that sharing is public and the link allows CSV export.');
            const type = response.headers.get('content-type') || '';
            if (/text\/html/i.test(type)) throw new Error('The share link returned a web page, not CSV. Publish or export the sheet as CSV.');
            const contents = await response.text();
            if (request !== cloudRequest) return;
            if (new Blob([contents]).size > MAX_BYTES) throw new Error('The exported sheet is over the 5 MB limit.');
            sourceCsv(parseCsvTable(contents.replace(/^\ufeff/, '')), 'cloud-sheet.csv');
        } catch (error) {
            if (request !== cloudRequest) return;
            showFeedback(null, { errors: [error.name === 'AbortError' ? 'The cloud sheet request timed out. Try exporting it as CSV and upload it instead.' : error.message || 'The sheet could not be loaded from this browser. Download it as CSV and upload it instead.'] });
        } finally {
            cloudLoad.disabled = false;
            cloudLoad.textContent = 'Load sheet';
        }
    }
    form.querySelectorAll('[data-source-tab]').forEach((tab, index, tabs) => {
        tab.addEventListener('click', () => {
            if (source === tab.dataset.sourceTab) return;
            cloudRequest++;
            source = tab.dataset.sourceTab;
            cloudUrl.disabled = source !== 'cloud';
            if (source !== 'file') feedback.hidden = true;
            else if (state.file && state.rows.length) showFeedback(state.file, { summary: state.rows.length + ' rows loaded.' });
            else if (!state.file) feedback.hidden = true;
            updateSummary();
            tabs.forEach(item => item.setAttribute('aria-selected', String(item === tab)));
            form.querySelectorAll('[data-source-panel]').forEach(panel => { panel.hidden = panel.dataset.sourcePanel !== tab.dataset.sourceTab; });
        });
        tab.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const direction = event.key === 'ArrowRight' ? 1 : -1;
            tabs[(index + direction + tabs.length) % tabs.length].focus();
            tabs[(index + direction + tabs.length) % tabs.length].click();
        });
    });
    cloudUrl?.addEventListener('input', () => { cloudRequest++; });
    cloudLoad?.addEventListener('click', loadCloudSheet);
    cloudUrl?.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); loadCloudSheet(); } });
    pasteLoad?.addEventListener('click', () => {
        try { sourceCsv(pastedMatrix(pastedRows.value), 'pasted-resources.csv'); }
        catch (error) { showFeedback(null, { errors: [error.message] }); }
    });
    fileInput.addEventListener('change', reviewFile);
    if (zone) {
        ['dragenter', 'dragover'].forEach(eventName => zone.addEventListener(eventName, event => {
            event.preventDefault();
            zone.classList.add('is-dragging');
        }));
        ['dragleave', 'drop'].forEach(eventName => zone.addEventListener(eventName, event => {
            event.preventDefault();
            zone.classList.remove('is-dragging');
        }));
        zone.addEventListener('drop', event => {
            const file = event.dataTransfer?.files?.[0];
            if (!file) return;
            try {
                const transfer = new DataTransfer();
                transfer.items.add(file);
                fileInput.files = transfer.files;
                fileInput.dispatchEvent(new Event('change', { bubbles: true }));
            } catch {
                showFeedback(file, { errors: ['Your browser could not attach the dropped file. Choose it with the file picker instead.'] });
                fileInput.setAttribute('aria-invalid', 'true');
                updateSummary();
            }
        });
    }
    nextButton?.addEventListener('click', () => {
        updateSummary();
        if (nextButton.disabled) return;
        setStep(state.step === 1 ? 2 : 3);
    });
    backButton?.addEventListener('click', () => setStep(Math.max(1, state.step - 1)));
    form.querySelector('[data-errors-only]')?.addEventListener('change', () => renderValidation());
    previewBody?.addEventListener('focusin', event => {
        const input = event.target.closest('[data-preview-field]');
        if (input) input.dataset.initialValue = input.value;
    });
    previewBody?.addEventListener('input', event => {
        const input = event.target.closest('[data-preview-field]');
        const rowElement = input?.closest('[data-preview-index]');
        if (!input || !rowElement) return;
        const index = Number(rowElement.dataset.previewIndex);
        const field = input.dataset.previewField;
        const previous = state.rows[index][field];
        if (previous !== input.value) pushHistory({ kind: 'edit', index, field, value: previous });
        state.rows[index][field] = input.value;
        if (field === 'url' && !state.rows[index].linkType && form.querySelector('[data-auto-tag]')?.checked) {
            state.rows[index].linkType = autoTagType(input.value);
        }
        state.dirty = true;
        renderValidation();
    });
    previewBody?.addEventListener('click', event => {
        const button = event.target.closest('[data-remove-row]');
        const row = button?.closest('[data-preview-index]');
        if (!row) return;
        const index = Number(row.dataset.previewIndex);
        pushHistory({ kind: 'remove', index, row: state.rows[index] });
        state.rows.splice(index, 1);
        state.dirty = true;
        renderPreview();
    });
    form.addEventListener('keydown', event => {
        if (state.step === 2 && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            undoLastChange();
            return;
        }
        const input = event.target.closest?.('[data-preview-field]');
        if (!input) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            input.blur();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            const index = Number(input.closest('[data-preview-index]').dataset.previewIndex);
            const field = input.dataset.previewField;
            input.value = input.dataset.initialValue ?? state.rows[index][field];
            state.rows[index][field] = input.value;
            renderValidation();
            input.blur();
        }
    });
    form.querySelector('[data-replace-all]')?.addEventListener('click', () => {
        const field = form.querySelector('[data-replace-field]').value;
        const find = form.querySelector('[data-replace-find]').value;
        const replacement = form.querySelector('[data-replace-value]').value;
        if (!find) return;
        const changes = [];
        state.rows.forEach((row, index) => {
            if (!String(row[field] || '').includes(find)) return;
            changes.push({ index, field, value: row[field] });
            row[field] = String(row[field]).split(find).join(replacement);
        });
        if (changes.length) {
            pushHistory({ kind: 'replace', changes });
            state.dirty = true;
            renderPreview();
        }
    });
    form.querySelectorAll('[data-replace-find], [data-replace-field]').forEach(input => input.addEventListener('input', () => {
        form.querySelector('[data-replace-all]').disabled = !form.querySelector('[data-replace-find]').value.trim();
    }));
    form.querySelector('[data-duplicate-mode]')?.addEventListener('change', () => renderValidation());
    form.querySelector('[data-auto-tag]')?.addEventListener('change', () => {
        if (!form.querySelector('[data-auto-tag]').checked) return;
        state.rows.forEach(row => {
            if (!row.linkType) {
                row.linkType = autoTagType(row.url);
                state.dirty ||= Boolean(row.linkType);
            }
        });
        renderPreview();
    });
    errorExport?.addEventListener('click', exportErrorRows);
    form.querySelector('[data-student-preview]')?.addEventListener('click', openStudentPreview);
    form.querySelector('[data-student-dialog-close]')?.addEventListener('click', () => form.querySelector('[data-student-dialog]').close());
    form.querySelector('[data-preview-fullscreen]')?.addEventListener('click', async event => {
        const wrap = form.querySelector('.admin-preview-table-wrap');
        try {
            if (document.fullscreenElement === wrap) await document.exitFullscreen();
            else await wrap.requestFullscreen();
        } catch {
            showFeedback(state.file, { errors: ['Full-screen table view is not available in this browser.'] });
        }
        event.currentTarget.textContent = document.fullscreenElement === wrap ? 'Exit expanded table' : 'Expand table';
    });
    document.addEventListener('fullscreenchange', () => {
        const button = form.querySelector('[data-preview-fullscreen]');
        if (button) button.textContent = document.fullscreenElement ? 'Exit expanded table' : 'Expand table';
    });
    form.querySelector('#defaultBatch')?.addEventListener('input', () => renderValidation());
    form.addEventListener('change', event => {
        if (event.target.matches('[name="visibilityMode"], [name="departmentIds"], [name="degreeCourseIds"], [name="universityIds"], [name="facultyIds"]')) updateSummary();
        if (event.target.matches('#defaultSemester, [name="defaultPeriodKind"]')) updateDefaultSemesterCaption();
    });
    form.addEventListener('submit', event => {
        if (state.step !== 3 || event.submitter !== submit || source !== 'file') {
            event.preventDefault();
            return;
        }
        if (form.querySelector('[data-duplicate-mode]')?.value === 'skip') {
            const duplicateRows = validateRows();
            if (duplicateRows.some(result => result.duplicate && result.valid)) {
                state.rows = state.rows.filter((_, index) => !duplicateRows[index].duplicate || !duplicateRows[index].valid);
                state.dirty = true;
                renderPreview();
            }
        }
        const results = validateRows();
        if (!state.rows.length || state.headerErrors.length || results.some(result => !result.valid) || !audienceSelection().ready || !attachReviewedFile()) {
            event.preventDefault();
            setStep(1);
            feedback?.focus();
        }
    });
    setStep(1);
    updateDefaultSemesterCaption();
})();
