(() => {
    const icons = globalThis.ULLMSCategoryIcons;
    if (!icons) return;
    for (const picker of document.querySelectorAll('[data-category-picker]')) {
        const type = picker.querySelector('[name="icon_type"]');
        const value = picker.querySelector('[name="icon_value"]');
        const library = picker.querySelector('[data-icon-library]');
        const search = picker.querySelector('[data-icon-search]');
        const preview = picker.querySelector('[data-icon-preview]');
        const error = picker.querySelector('[data-icon-error]');
        const buttons = [...library.querySelectorAll('[data-icon-key]')];
        function render() {
            library.hidden = type.value !== 'library';
            const choice = icons.validateCategoryIconInput(type.value, value.value);
            value.setCustomValidity(choice ? '' : 'Choose a valid icon for this source.');
            error.textContent = choice ? '' : type.value === 'url' ? 'Enter a valid HTTPS image URL without credentials.' : type.value === 'symbol' ? 'Enter one symbol or emoji.' : 'Select an icon from the library.';
            preview.replaceChildren(icons.createCategoryIcon(choice || {}, { size: 24 }));
            for (const button of buttons) {
                button.setAttribute('aria-pressed', String(type.value === 'library' && button.dataset.iconKey === value.value));
                button.hidden = !((button.dataset.iconKey + ' ' + button.dataset.iconTags + ' ' + button.textContent).toLowerCase().includes(search.value.toLowerCase().trim()));
            }
        }
        type.addEventListener('change', render);
        value.addEventListener('input', render);
        value.addEventListener('change', render);
        search.addEventListener('input', render);
        library.addEventListener('click', event => {
            const button = event.target.closest('[data-icon-key]');
            if (!button) return;
            value.value = button.dataset.iconKey;
            render();
        });
        picker.closest('.am-drawer')?.addEventListener('drawer-filled', () => { search.value = ''; render(); });
        render();
    }
})();
