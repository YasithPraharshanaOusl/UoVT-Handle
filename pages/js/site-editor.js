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

// Hide / Show buttons: flip the saved true / false value, the wording, and dim the part that is hidden (its text is kept).
(function () {
    const form = document.querySelector('[data-site-form]');
    if (!form) return;
    form.addEventListener('click', event => {
        const button = event.target.closest('[data-toggle]');
        if (!button) return;
        const scope = button.closest('[data-toggle-scope]');
        const input = scope && scope.querySelector('input[type="hidden"]');
        if (!input) return;
        const on = input.value !== 'true';
        input.value = on ? 'true' : 'false';
        scope.querySelector('[data-toggle-state]').textContent = on ? 'Shown on the page' : 'Hidden from the page';
        button.textContent = (on ? 'Hide ' : 'Show ') + (button.dataset.what || 'this');
        const box = scope.closest('[data-toggle-box]');
        if (box) box.classList.toggle('is-off', !on);
    });
})();

// Text areas grow to fit their text, so long paragraphs are never cut off (they stop growing at 360px and then scroll).
(function () {
    function fit(box) {
        box.style.height = 'auto';
        box.style.height = Math.min(box.scrollHeight + 2, 360) + 'px';
    }
    function fitAll() { document.querySelectorAll('.site-field textarea').forEach(fit); }
    document.addEventListener('input', function (event) {
        if (event.target.matches && event.target.matches('.site-field textarea')) fit(event.target);
    });
    window.addEventListener('load', fitAll);
    window.addEventListener('resize', fitAll);
    // rows added by the "Add step / Add card" buttons
    new MutationObserver(fitAll).observe(document.body, { childList: true, subtree: true });
    fitAll();
})();
