import { parseCsvTable, normalizeCsvHeader } from './admin-resource-csv.js';

(() => {
    const form = document.getElementById('resourceForm');
    if (form) {
        const progress = form.querySelector('[data-form-progress]');
        const steps = [...form.querySelectorAll('.admin-step')];
        const count = progress?.querySelector('[data-progress-count]');
        const title = form.querySelector('#title');
        const category = form.querySelector('#pageClass');
        const periodKind = () => form.querySelector('[name="periodKind"]:checked')?.value || 'semester';
        const selectedAudience = () => form.querySelector('[name="visibilityMode"]:checked')?.value || '';

        function periodLabel() {
            const kind = periodKind();
            if (kind === 'programme') return 'Whole degree programme';
            const select = form.querySelector(kind === 'year' ? '#studyYear' : '#semNumber');
            return select?.selectedOptions[0]?.textContent || (kind === 'year' ? 'Study year' : 'Semester');
        }

        function updatePreview() {
            const text = (selector, value) => {
                const node = form.querySelector(selector);
                if (node) node.textContent = value;
            };
            const titleText = title?.value.trim() || 'Your resource title';
            const categoryText = category?.selectedOptions[0]?.textContent || 'Category';
            const batch = form.querySelector('#batch')?.value.trim() || '';
            const linkType = form.querySelector('#linkType');
            const label = form.querySelector('#label')?.value.trim() || '';
            const urlValue = form.querySelector('#url')?.value.trim() || '';
            const previewBatch = form.querySelector('[data-preview-batch]');
            const previewLink = form.querySelector('[data-preview-link]');
            const summary = form.querySelector('#resourceSummary')?.textContent.trim() || '';

            text('[data-preview-title]', titleText);
            text('[data-preview-meta]', `${categoryText} · ${periodLabel()}`);
            text('[data-preview-type]', linkType?.selectedOptions[0]?.textContent || 'Resource');
            text('[data-preview-audience]', summary || 'Choose an audience to see who can access this.');
            if (previewBatch) {
                previewBatch.hidden = !batch;
                previewBatch.textContent = batch ? `Batch ${batch}` : '';
            }
            if (previewLink) {
                let host = '';
                try {
                    const parsed = new URL(urlValue);
                    if (parsed.protocol === 'https:') host = parsed.hostname;
                } catch {
                    host = '';
                }
                previewLink.textContent = label || (host ? `Open ${host}` : 'Link button preview');
                previewLink.classList.toggle('is-ready', Boolean(host));
            }
        }

        function stepReady(index) {
            if (index === 0) {
                const period = periodKind();
                return Boolean(category?.value)
                    && (period === 'programme'
                        || Boolean(form.querySelector(period === 'year' ? '#studyYear' : '#semNumber')?.value));
            }
            if (index === 1) {
                let secureUrl = false;
                try { secureUrl = new URL(form.querySelector('#url')?.value || '').protocol === 'https:'; } catch { secureUrl = false; }
                return Boolean(title?.value.trim())
                    && Boolean(form.querySelector('#label')?.value.trim())
                    && Boolean(form.querySelector('#linkType')?.value)
                    && secureUrl;
            }
            if (index === 2) {
                const mode = selectedAudience();
                if (mode === 'public' || mode === 'admin') return true;
                const wrap = form.querySelector(mode === 'university' ? '.admin-university-choices'
                    : mode === 'faculty' ? '.admin-faculty-choices'
                        : mode === 'course' ? '.admin-course-choices' : '.admin-department-choices');
                return Boolean(mode && wrap && [...wrap.querySelectorAll('input[type="checkbox"]')].some(input => input.checked));
            }
            return steps.slice(0, 3).every((_, stepIndex) => stepReady(stepIndex));
        }

        function updateProgress() {
            if (!progress) return;
            const complete = steps.map((_, index) => stepReady(index));
            const readyCount = complete.slice(0, 3).filter(Boolean).length;
            if (count) count.textContent = `${readyCount} of 3 steps ready`;
            progress.querySelectorAll('[data-progress-item]').forEach((item, index) => {
                const ready = complete[index];
                item.classList.toggle('is-ready', ready);
                item.querySelector('[data-progress-state]').textContent = ready ? 'Ready' : 'To do';
                if (index === complete.findIndex(value => !value)) item.querySelector('a').setAttribute('aria-current', 'step');
                else item.querySelector('a').removeAttribute('aria-current');
            });
        }

        const refresh = () => { updatePreview(); updateProgress(); };
        form.addEventListener('input', refresh);
        form.addEventListener('change', refresh);
        refresh();
    }

    const fileInput = document.getElementById('bulkFile');
    if (!fileInput) return;

    const zone = document.querySelector('[data-upload-zone]');
    const feedback = document.querySelector('[data-upload-feedback]');
    const submit = document.querySelector('[data-import-submit]');
    const MAX_BYTES = 5 * 1024 * 1024;
    const MAX_ROWS = 2000;
    let reviewGeneration = 0;

    function showFeedback(file, { errors = [], warnings = [], summary = '' } = {}) {
        if (!feedback) return;
        feedback.replaceChildren();
        feedback.hidden = false;
        feedback.classList.toggle('has-errors', errors.length > 0);
        feedback.classList.toggle('has-warnings', !errors.length && warnings.length > 0);
        const heading = document.createElement('strong');
        heading.textContent = file ? `${file.name} · ${formatBytes(file.size)}` : 'No file selected';
        feedback.append(heading);
        if (summary) {
            const detail = document.createElement('p');
            detail.textContent = summary;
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

    function setSubmitState(disabled, text) {
        if (!submit) return;
        submit.disabled = disabled;
        submit.textContent = text;
    }

    async function reviewFile() {
        const generation = ++reviewGeneration;
        const file = fileInput.files?.[0];
        fileInput.removeAttribute('aria-invalid');
        if (!file) {
            if (feedback) feedback.hidden = true;
            setSubmitState(true, 'Choose a file to continue');
            return;
        }

        const extension = file.name.split('.').pop().toLowerCase();
        const errors = [];
        const warnings = [];
        if (!['csv', 'xlsx'].includes(extension)) errors.push('Choose a .csv or .xlsx file. Older .xls files are not supported.');
        if (file.size > MAX_BYTES) errors.push('This file is over the 5 MB limit.');
        if (!file.size) errors.push('This file is empty.');
        if (errors.length) {
            fileInput.setAttribute('aria-invalid', 'true');
            showFeedback(file, { errors });
            setSubmitState(true, 'Fix the file to continue');
            return;
        }

        let summary = extension === 'xlsx'
            ? 'Excel file ready. Its rows and links will be checked when you import it.'
            : 'Checking CSV headers and rows…';
        showFeedback(file, { summary });
        setSubmitState(extension === 'csv', extension === 'csv' ? 'Checking file…' : 'Import file');

        if (extension === 'csv') {
            try {
                const contents = await file.text();
                if (generation !== reviewGeneration || fileInput.files?.[0] !== file) return;
                const rows = parseCsvTable(contents.replace(/^\ufeff/, ''));
                if (!rows || !rows.length) errors.push('The CSV is empty or has an unfinished quoted field.');
                else if (rows.length === 1) errors.push('Add at least one resource row below the header.');
                else {
                    const headers = rows[0].slice(0, 12).map(normalizeCsvHeader);
                    const has = (...names) => names.some(name => headers.includes(name));
                    const missing = [];
                    if (!has('title', 'subject')) missing.push('title');
                    if (!has('label', 'linklabel')) missing.push('label');
                    if (!has('url', 'linkurl')) missing.push('url');
                    if (missing.length) errors.push(`Add the required ${missing.join(', ')} column${missing.length === 1 ? '' : 's'} to the header.`);
                    const allRows = rows.slice(1);
                    const blankRows = allRows.filter(cells => !cells.some(value => value.trim())).length;
                    const resourceRows = allRows.filter(cells => cells.some(value => value.trim()));
                    if (!resourceRows.length) errors.push('Add at least one resource row below the header.');
                    if (blankRows) warnings.push(`${blankRows} blank row${blankRows === 1 ? '' : 's'} will be reported as invalid. Remove empty lines before importing.`);
                    if (resourceRows.length > MAX_ROWS) errors.push(`This file has more than ${MAX_ROWS.toLocaleString()} resource rows.`);
                    const indexOf = (...names) => headers.findIndex(header => names.includes(header));
                    const titleIndex = indexOf('title', 'subject');
                    const labelIndex = indexOf('label', 'linklabel');
                    const urlIndex = indexOf('url', 'linkurl');
                    let needsReview = 0;
                    resourceRows.forEach(cells => {
                        const titleValue = cells[titleIndex]?.trim();
                        const labelValue = cells[labelIndex]?.trim();
                        const urlValue = cells[urlIndex]?.trim();
                        let secure = false;
                        try { secure = new URL(urlValue || '').protocol === 'https:'; } catch { secure = false; }
                        if (!titleValue || !labelValue || !secure) needsReview += 1;
                    });
                    if (needsReview) warnings.push(`${needsReview} row${needsReview === 1 ? '' : 's'} need a title, button label, and secure HTTPS address.`);
                    summary = `${resourceRows.length.toLocaleString()} resource row${resourceRows.length === 1 ? '' : 's'} found. Required headers: title, label, url.`;
                }
            } catch {
                if (generation !== reviewGeneration || fileInput.files?.[0] !== file) return;
                errors.push('The CSV could not be read. Try saving it as UTF-8 CSV and choose it again.');
            }
            if (errors.length) fileInput.setAttribute('aria-invalid', 'true');
            showFeedback(file, { errors, warnings, summary });
            setSubmitState(errors.length > 0, errors.length ? 'Fix the file to continue' : 'Import file');
        }
    }

    fileInput.addEventListener('change', reviewFile);
    reviewFile();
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
                setSubmitState(true, 'Choose file with the file picker');
            }
        });
    }
    document.querySelector('.admin-bulk-import form')?.addEventListener('submit', event => {
        if (submit?.disabled) {
            event.preventDefault();
            feedback?.focus();
        }
    });
})();
