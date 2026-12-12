(() => {
    const presets = {
        general: [3, 2],
        honours: [4, 2],
        'medicine-5': [5, 2],
        'medicine-6': [6, 2]
    };

    document.querySelectorAll('[data-degree-plan-preset]').forEach(preset => {
        const form = preset.closest('form');
        const years = form?.querySelector('[name="durationYears"]');
        const terms = form?.querySelector('[name="semestersPerYear"]');
        if (!years || !terms) return;

        const syncPreset = () => {
            const match = Object.entries(presets).find(([, [yearCount, termCount]]) =>
                Number(years.value) === yearCount && Number(terms.value) === termCount);
            preset.value = match?.[0] || 'custom';
        };

        preset.addEventListener('change', () => {
            const selected = presets[preset.value];
            if (!selected) return;
            years.value = String(selected[0]);
            terms.value = String(selected[1]);
            years.dispatchEvent(new Event('change', { bubbles: true }));
            terms.dispatchEvent(new Event('change', { bubbles: true }));
        });
        years.addEventListener('change', syncPreset);
        terms.addEventListener('change', syncPreset);
        syncPreset();
    });
})();

// Academic period type: "Custom..." opens its text box; a preset suggests its usual number of periods a year (still editable).
document.querySelectorAll('select[data-term-label]').forEach(select => {
    const form = select.closest('form');
    const sync = () => {
        const row = form?.querySelector('[data-term-custom-row]');
        if (row) row.hidden = select.value !== '__custom__';
    };
    form?.addEventListener('focusin', sync);
    select.addEventListener('change', () => {
        const row = form?.querySelector('[data-term-custom-row]');
        if (row) row.hidden = select.value !== '__custom__';
        const perYear = form?.querySelector('[name="semestersPerYear"]');
        const usual = select.selectedOptions[0]?.dataset.perYear;
        if (perYear && usual) {
            perYear.value = usual;
            perYear.dispatchEvent(new Event('change', { bubbles: true }));
        }
    });
});
