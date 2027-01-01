import { renderStudentCardPreview } from './admin-student-card-preview.js';

export function bindResourceStudioCreate(form) {
    const summary = form.querySelector('[data-resource-save-summary]');
    const save = form.querySelector('[data-wizard-save]');
    const title = form.querySelector('#title');
    const category = form.querySelector('#pageClass');
    const semester = form.querySelector('#semNumber');
    const address = form.querySelector('#url');
    const cover = form.querySelector('#subjectImageUrl');
    const batch = form.querySelector('#batch');
    const label = form.querySelector('#label');
    const urlHint = form.querySelector('#resourceUrlHint');
    const coverHint = form.querySelector('#coverUrlHint');
    const batchHint = form.querySelector('#batchHint');
    form.noValidate = true;
    const previewGrid = form.closest('.rs-create-grid');
    const previewDetails = previewGrid?.querySelector('.rs-create-preview-sheet');
    if (previewDetails && window.matchMedia?.('(max-width: 760px)').matches) previewDetails.open = false;

    const safeHttps = value => {
        if (!/^https:\/\/[^/]/i.test(value) || /[\s\u0000-\u001f\u007f"'<>\\]/.test(value)) return false;
        try {
            const url = new URL(value);
            return Boolean(url.hostname && !url.username && !url.password);
        } catch { return false; }
    };

    const selectedMode = () => form.querySelector('[name="visibilityMode"]:checked')?.value || 'selected';
    const selectedScope = () => form.querySelector('[name="periodKind"]:checked')?.value || 'semester';
    function accessSummary() {
        const mode = selectedMode();
        if (mode === 'public') return 'All registered students';
        if (mode === 'admin') return 'Admin only';
        const field = { university: 'universityIds', faculty: 'facultyIds', course: 'degreeCourseIds', selected: 'departmentIds' }[mode];
        const chosen = [...form.querySelectorAll(`[name="${field}"]:checked:not(:disabled)`)];
        if (chosen.length === 1) return chosen[0].dataset.label || chosen[0].value;
        const nouns = { university: 'universities', faculty: 'faculties', course: 'degree courses', selected: 'departments' };
        return chosen.length ? `${chosen.length} ${nouns[mode]}` : 'Choose Access';
    }

    function periodLabel() {
        if (selectedScope() === 'common') return 'Common';
        if (selectedScope() === 'pre-academic') return 'Pre-academic';
        return semester?.selectedOptions[0]?.textContent || 'Semester';
    }

    function updatePreview() {
        const customCover = cover?.value.trim() || '';
        const picture = customCover && safeHttps(customCover)
            ? customCover : form.querySelector('#subjectImageSample')?.value || '';
        for (const preview of form.closest('.rs-create-grid')?.querySelectorAll('[data-student-card-preview]') || []) {
            renderStudentCardPreview(preview, {
                title: title?.value.trim(),
                description: form.querySelector('#description')?.value.trim(),
                picture,
                category: category?.value,
                linkType: form.querySelector('#linkType')?.value,
                label: label?.value.trim(),
                url: address?.value.trim(),
                batch: batch?.value.trim()
            });
        }
        const categoryLabel = category?.selectedOptions[0]?.textContent || 'Category';
        const meta = `${categoryLabel} · ${periodLabel()}`;
        const visibility = selectedMode() === 'admin'
            ? 'Admin only · Hidden from students'
            : `Access · ${accessSummary()}`;
        const preview = form.closest('.rs-create-grid');
        for (const [selector, value] of [
            ['[data-rs-preview-meta]', meta],
            ['[data-rs-preview-access]', visibility],
            ['[data-rs-preview-type]', form.querySelector('#linkType')?.selectedOptions[0]?.textContent || 'Resource type']
        ]) {
            const node = preview?.querySelector(selector);
            if (node) node.textContent = value;
        }
    }

    function accessReady() {
        const mode = selectedMode();
        if (mode === 'public' || mode === 'admin') return true;
        const field = { university: 'universityIds', faculty: 'facultyIds', course: 'degreeCourseIds', selected: 'departmentIds' }[mode];
        return Boolean(field && form.querySelector(`[name="${field}"]:checked:not(:disabled)`));
    }

    function updateConstraints() {
        const httpsMessage = 'Use a complete HTTPS address without spaces or sign-in details.';
        const urlValue = address.value.trim();
        const coverValue = cover.value.trim();
        const batchValue = batch.value.trim();
        address.setCustomValidity(safeHttps(urlValue) ? '' : httpsMessage);
        cover.setCustomValidity(!coverValue || safeHttps(coverValue) ? '' : httpsMessage);
        batch.setCustomValidity(!batchValue || /^[A-Za-z0-9][A-Za-z0-9 ./,&+-]{0,19}$/.test(batchValue)
            ? '' : 'Use letters, numbers, spaces and / - . only, up to 20 characters.');
        address.setAttribute('aria-invalid', String(Boolean(urlValue && !safeHttps(urlValue))));
        cover.setAttribute('aria-invalid', String(Boolean(coverValue && !safeHttps(coverValue))));
        batch.setAttribute('aria-invalid', String(Boolean(batchValue && !/^[A-Za-z0-9][A-Za-z0-9 ./,&+-]{0,19}$/.test(batchValue))));
        if (urlHint) urlHint.textContent = urlValue && !safeHttps(urlValue)
            ? httpsMessage : 'Paste a full HTTPS link to detect its platform.';
        if (coverHint) coverHint.textContent = coverValue && !safeHttps(coverValue)
            ? httpsMessage : 'A custom URL overrides the sample. The live preview shows the selected cover.';
        if (batchHint) batchHint.textContent = batchValue && !/^[A-Za-z0-9][A-Za-z0-9 ./,&+-]{0,19}$/.test(batchValue)
            ? 'Use letters, numbers, spaces and / - . only, up to 20 characters.'
            : 'Which batch is this for? Students see it beside the link, and you can filter by it.';
    }

    function refreshSummary() {
        if (!summary) return;
        updateConstraints();
        const message = !accessReady() ? 'Choose at least one Access group.'
            : !category?.value ? 'Choose a category and academic scope.'
                : !title?.value.trim() ? 'Add a resource title.'
                    : !address?.value.trim() ? 'Add a secure HTTPS resource link.'
                        : !address.validity.valid ? address.validationMessage
                        : !label?.value.trim() ? 'Add a button label.'
                            : !cover.validity.valid ? cover.validationMessage
                                : !batch.validity.valid ? batch.validationMessage
                                    : 'Ready to add · Access: ' + accessSummary();
        summary.textContent = message;
    }

    function validate() {
        if (!accessReady()) {
            const mode = selectedMode();
            const selectionButton = form.querySelector(`[data-open-audience="${mode}"]`);
            const radio = form.querySelector(`[name="visibilityMode"][value="${mode}"]`);
            if (summary) {
                summary.textContent = mode === 'selected' || mode === 'course'
                    ? 'Choose at least one department or degree course.'
                    : 'Choose at least one university or faculty.';
                summary.focus();
            }
            (selectionButton || radio)?.focus();
            return false;
        }

        updateConstraints();
        const placements = form.querySelector('[data-resource-studio-placement]');
        const invalid = [...form.elements].find(control => !placements?.contains(control) && !control.checkValidity());
        if (invalid) {
            invalid.reportValidity();
            invalid.focus();
            return false;
        }
        return true;
    }

    form.addEventListener('input', () => { updatePreview(); refreshSummary(); });
    form.addEventListener('change', () => { updatePreview(); refreshSummary(); });
    form.addEventListener('submit', event => {
        if (event.defaultPrevented) return;
        if (!validate()) {
            event.preventDefault();
            return;
        }
        if (save) {
            save.disabled = true;
            save.textContent = 'Saving resource…';
        }
        if (summary) summary.textContent = 'Saving resource with the selected Access and placements…';
    });

    updatePreview();
    refreshSummary();
}
