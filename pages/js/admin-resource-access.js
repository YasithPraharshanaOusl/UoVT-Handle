// Shared by the standalone entry, bulk import and Studio dialog.
export function bindResourceAccess(form) {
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
        // Programmatic selection, chip removal and Cancel must also update the wizard.
        form.dispatchEvent(new CustomEvent('admin-resource:access'));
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
    // A sensible suggestion for the button label (only a placeholder, never filled in for you).
    const typeSelect = form.querySelector('#linkType');
    const labelInput = form.querySelector('#label');
    if (typeSelect && labelInput) {
        const hints = { yt: 'YouTube Playlist 1', telegram: 'Telegram group', drive: 'Notes (Google Drive)', whatsapp: 'WhatsApp group', default: 'Open the link' };
        const hint = () => { labelInput.placeholder = hints[typeSelect.value] || ''; };
        typeSelect.addEventListener('change', hint);
        hint();
    }
}
