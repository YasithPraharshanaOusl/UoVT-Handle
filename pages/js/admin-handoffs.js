(() => {
    'use strict';

    document.querySelectorAll('textarea[data-count]').forEach(box => {
        const limit = Number(box.getAttribute('maxlength')) || 1000;
        const counter = document.createElement('p');
        counter.className = 'hnd-count';
        counter.setAttribute('aria-live', 'polite');
        box.insertAdjacentElement('afterend', counter);
        const update = () => {
            counter.textContent = `${box.value.length} / ${limit}`;
            counter.classList.toggle('is-near', box.value.length >= limit * 0.9);
        };
        box.addEventListener('input', update);
        box.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && box.form && box.value.trim()) {
                event.preventDefault();
                box.form.requestSubmit();
            }
        });
        update();
    });

    document.querySelectorAll('[data-quick]').forEach(wrap => {
        const select = wrap.querySelector('select[data-quick-for]');
        const box = select && document.getElementById(select.getAttribute('data-quick-for'));
        if (!select || !box) return;
        wrap.hidden = false;
        select.addEventListener('change', () => {
            if (!select.value) return;
            const limit = Number(box.getAttribute('maxlength')) || 1000;
            const joined = box.value.trim() ? `${box.value.trimEnd()}\n\n${select.value}` : select.value;
            box.value = joined.slice(0, limit);
            box.dispatchEvent(new Event('input', { bubbles: true }));
            box.focus();
            select.value = '';
        });
    });

    document.querySelectorAll('main form[method="POST"]').forEach(form => {
        form.addEventListener('submit', event => {
            if (form.dataset.submitting === 'true') {
                event.preventDefault();
                return;
            }
            form.dataset.submitting = 'true';
            const button = form.querySelector('button[type="submit"]');
            if (!button) return;
            setTimeout(() => {
                button.disabled = true;
                button.setAttribute('aria-busy', 'true');
            }, 0);
        });
    });

    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        document.querySelectorAll('main form[method="POST"]').forEach(form => {
            delete form.dataset.submitting;
            form.querySelectorAll('button[disabled][aria-busy]').forEach(button => {
                button.disabled = false;
                button.removeAttribute('aria-busy');
            });
        });
    });

    document.querySelectorAll('form[data-auto-submit] select').forEach(select => {
        select.addEventListener('change', () => select.form?.requestSubmit());
    });
})();
