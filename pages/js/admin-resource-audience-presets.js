(() => {
    const form = document.querySelector('[data-bulk-import-form]');
    if (!form) return;
    const currentMode = () => form.querySelector('[name="visibilityMode"]:checked')?.value || 'selected';
    const presetRoot = form.querySelector('[data-audience-presets]');
    if (presetRoot) {
        const presetSelect = presetRoot.querySelector('[data-preset-select]');
        const presetName = presetRoot.querySelector('[data-preset-name]');
        const presetStatus = presetRoot.querySelector('[data-preset-status]');
        const presetApply = presetRoot.querySelector('[data-preset-apply]');
        const storageKey = 'ullms-resource-audience-presets-v1';
        let presets = [];
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
            presets = Array.isArray(saved) ? saved.filter(item => item && typeof item.name === 'string' && ['selected', 'course'].includes(item.mode) && Array.isArray(item.ids)) : [];
        } catch {
            presetStatus.textContent = 'Saved presets are unavailable in this browser.';
        }
        const renderPresets = () => {
            presetSelect.replaceChildren(new Option('Choose a preset', ''));
            presets.forEach((preset, index) => presetSelect.add(new Option(preset.name, String(index))));
            presetApply.disabled = !presetSelect.value;
        };
        const applyPreset = () => {
            const preset = presets[Number(presetSelect.value)];
            if (!preset) return;
            const radio = form.querySelector(`[name="visibilityMode"][value="${preset.mode}"]`);
            if (!radio) {
                presetStatus.textContent = 'This preset is no longer available because its audience type was removed.';
                return;
            }
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
            const name = preset.mode === 'course' ? 'degreeCourseIds' : 'departmentIds';
            const chosen = new Set(preset.ids.map(String));
            form.querySelectorAll(`[name="${name}"]`).forEach(input => {
                input.checked = chosen.has(input.value);
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });
            presetStatus.textContent = `Applied “${preset.name}”.`;
        };
        renderPresets();
        presetSelect.addEventListener('change', () => {
            presetApply.disabled = !presetSelect.value;
            if (presetSelect.value) applyPreset();
        });
        presetApply.addEventListener('click', applyPreset);
        presetRoot.querySelector('[data-preset-save]')?.addEventListener('click', () => {
            const mode = currentMode();
            if (!['selected', 'course'].includes(mode)) {
                presetStatus.textContent = 'Choose selected departments or degree courses before saving a preset.';
                return;
            }
            const name = presetName.value.trim();
            const field = mode === 'course' ? 'degreeCourseIds' : 'departmentIds';
            const ids = [...form.querySelectorAll(`[name="${field}"]:checked`)].map(input => input.value);
            if (!name || !ids.length) {
                presetStatus.textContent = 'Enter a preset name and select at least one department or course.';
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
