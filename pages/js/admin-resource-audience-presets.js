(() => {
    const form = document.querySelector('[data-bulk-import-form], #resourceForm');
    if (!form) return;
    const currentMode = () => form.querySelector('[name="visibilityMode"]:checked')?.value || 'selected';
    const presetRoot = form.querySelector('[data-audience-presets]');
    if (presetRoot) {
        const presetSelect = presetRoot.querySelector('[data-preset-select]');
        const presetName = presetRoot.querySelector('[data-preset-name]');
        const presetStatus = presetRoot.querySelector('[data-preset-status]');
        const presetApply = presetRoot.querySelector('[data-preset-apply]');
        const presetDelete = presetRoot.querySelector('[data-preset-delete]');
        const storageKey = 'ullms-resource-audience-presets-v1:' + encodeURIComponent(presetRoot.dataset.presetOwner || '');
        if (!presetRoot.dataset.presetOwner) { presetRoot.hidden = true; return; }
        const fields = { selected: 'departmentIds', course: 'degreeCourseIds', university: 'universityIds', faculty: 'facultyIds' };
        let presets = [];
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
            presets = Array.isArray(saved) ? saved.filter(item => item && typeof item.name === 'string' && Object.hasOwn(fields, item.mode) && Array.isArray(item.ids)) : [];
        } catch {
            presetStatus.textContent = 'Saved presets are unavailable in this browser.';
        }
        const renderPresets = () => {
            presetSelect.replaceChildren(new Option('Choose a preset', ''));
            presets.forEach((preset, index) => presetSelect.add(new Option(preset.name, String(index))));
            presetApply.disabled = presetDelete.disabled = !presetSelect.value;
        };
        const applyPreset = () => {
            const preset = presets[Number(presetSelect.value)];
            if (!presetSelect.value || !preset) return;
            const radio = form.querySelector(`[name="visibilityMode"][value="${preset.mode}"]`);
            if (!radio) {
                presetStatus.textContent = 'This preset is no longer available because its audience type was removed.';
                return;
            }
            const name = fields[preset.mode];
            const inputs = [...form.querySelectorAll(`[name="${name}"]`)];
            const chosen = new Set(preset.ids.map(String));
            const available = new Set(inputs.map(input => input.value));
            if (!chosen.size || [...chosen].some(id => !available.has(id))) {
                presetStatus.textContent = 'Some saved audience selections are no longer available. Choose the audience again.';
                return;
            }
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
            form.querySelectorAll(`[name="${name}"]`).forEach(input => {
                input.checked = chosen.has(input.value);
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });
            presetStatus.textContent = `Applied “${preset.name}”.`;
        };
        renderPresets();
        presetSelect.addEventListener('change', () => {
            presetApply.disabled = presetDelete.disabled = !presetSelect.value;
        });
        presetApply.addEventListener('click', applyPreset);
        presetDelete.addEventListener('click', () => {
            if (!presetSelect.value) return;
            const next = presets.filter((_, index) => index !== Number(presetSelect.value));
            try {
                localStorage.setItem(storageKey, JSON.stringify(next));
                presets = next;
                renderPresets();
                presetStatus.textContent = 'Saved preset deleted.';
            } catch { presetStatus.textContent = 'Preset could not be deleted.'; }
        });
        presetRoot.querySelector('[data-preset-save]')?.addEventListener('click', () => {
            const mode = currentMode();
            if (!Object.hasOwn(fields, mode)) {
                presetStatus.textContent = 'Choose a scoped university, faculty, department or degree course before saving a preset.';
                return;
            }
            const name = presetName.value.trim().slice(0, 60);
            const field = fields[mode];
            const ids = [...form.querySelectorAll(`[name="${field}"]:checked`)].map(input => input.value);
            if (!name || !ids.length) {
                presetStatus.textContent = 'Enter a preset name and select at least one audience.';
                return;
            }
            presets = [...presets.filter(item => item.name.toLowerCase() !== name.toLowerCase()), { name, mode, ids }].slice(-20);
            try {
                localStorage.setItem(storageKey, JSON.stringify(presets));
                presetName.value = '';
                renderPresets();
                presetStatus.textContent = `“${name}” saved in this browser.`;
            } catch {
                presetStatus.textContent = 'The preset could not be saved in this browser.';
            }
        });
    }

})();
