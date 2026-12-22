(() => {
    for (const card of document.querySelectorAll('.trn-review-card')) {
        const source = card.querySelector('[data-review-original]');
        const button = card.querySelector('[data-highlight-selection]');
        const excerpt = card.querySelector('[name="excerpt"]');
        const status = card.querySelector('[data-highlight-status]');
        if (!source || !button || !excerpt || !status) continue;
        button.hidden = false;
        button.addEventListener('click', () => {
            const selected = source.value.slice(source.selectionStart, source.selectionEnd);
            if (!selected.trim() || selected.length > 240) {
                status.textContent = 'Select between 1 and 240 characters of the submitted translation.';
                return;
            }
            excerpt.value = selected;
            status.textContent = 'Selected text flagged. Add a correction note and choose Return with feedback.';
            excerpt.focus();
        });
    }
})();
