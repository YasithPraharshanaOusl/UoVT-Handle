// Admin > Site pages: add / remove / reorder rows, then number the rows 0..n so the server receives a clean list.
(function () {
    const form = document.querySelector('[data-site-form]');
    if (!form) return;

    function renumber(list) {
        list.querySelectorAll('[data-row]').forEach((row, index) => {
            row.querySelector('[data-row-number]').textContent = '#' + (index + 1);
            row.querySelectorAll('[name]').forEach(field => {
                field.name = field.name.replace(/\[(\d+|__i__)\](?=\[[^\]]+\]$)/, '[' + index + ']');
            });
        });
    }

    form.querySelectorAll('[data-list]').forEach(list => {
        const items = list.querySelector('ol');
        renumber(list);
        list.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button) return;
            const row = button.closest('[data-row]');
            if (button.hasAttribute('data-add')) {
                const html = list.querySelector('[data-template]').innerHTML;
                items.insertAdjacentHTML('beforeend', html);
                items.lastElementChild.querySelector('input,textarea,select')?.focus();
            } else if (button.hasAttribute('data-remove') && row) {
                row.remove();
            } else if (button.dataset.move && row) {
                const direction = Number(button.dataset.move);
                const target = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
                if (target) direction < 0 ? items.insertBefore(row, target) : items.insertBefore(target, row);
            } else return;
            renumber(list);
        });
    });
    form.addEventListener('submit', () => form.querySelectorAll('[data-list]').forEach(renumber));
})();
