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
