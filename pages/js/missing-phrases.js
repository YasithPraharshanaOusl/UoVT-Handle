// Queue bulk actions: native form submission and server-side authorization remain authoritative.
(function () {
    const form = document.querySelector('form[data-bulk]');
    if (!form) return;
    const boxes = [...form.querySelectorAll('input[name="key"]')];
    const all = form.querySelector('[data-all]');
    const count = form.querySelector('[data-count]');
    const action = form.querySelector('[data-action]');
    const apply = form.querySelector('[data-apply]');
    if (!action || !apply) return;
    const selected = () => boxes.filter(box => box.checked);
    const update = () => {
        const n = selected().length;
        if (count) count.textContent = n + ' selected';
        if (all) { all.checked = boxes.length > 0 && n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; }
        for (const field of form.querySelectorAll('[data-field]')) {
            const visible = field.dataset.field === action.value;
            field.hidden = !visible;
            const input = field.querySelector('input,select');
            input.required = visible;
            input.disabled = !visible;
        }
        apply.disabled = !n || !action.value;
    };
    form.addEventListener('change', event => {
        if (event.target === all) boxes.forEach(box => { box.checked = all.checked; });
        update();
    });
    form.addEventListener('submit', event => {
        const names = selected().map(box => box.closest('tr').querySelector('.mq-phrase strong').textContent);
        const label = action.selectedOptions[0]?.textContent || 'Change';
        if (!names.length || !action.value || !window.confirm(label + ': ' + names.length + ' phrase(s)\n\n' + names.slice(0, 10).join('\n'))) event.preventDefault();
    });
    update();
})();
