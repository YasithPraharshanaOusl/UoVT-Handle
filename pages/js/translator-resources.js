(() => {
    const root = document.querySelector('.lr-workspace');
    if (!root) return;
    root.addEventListener('submit', event => {
        if (event.submitter?.matches('[data-remove-term]') && !window.confirm('Remove this preferred term from the glossary?')) event.preventDefault();
    });
    const guide = root.querySelector('textarea[name="guide"]');
    const count = root.querySelector('[data-guide-count]');
    const starter = root.querySelector('[data-guide-template]');
    if (guide && starter) {
        starter.hidden = false;
        starter.addEventListener('click', () => {
            if (guide.value.trim() && !window.confirm('Replace the unsaved text with starter guidelines?')) return;
            guide.value = [
                'Tone: Use clear, concise and respectful wording appropriate for a university learning platform.',
                'Terminology: Reuse reviewed glossary terms. Check uncertain academic terms with the language reviewer.',
                'Brand and variables: Keep ULLMS, placeholders, links and meaningful numbers intact.',
                'Writing: Use natural grammar, consistent punctuation and Unicode text. Preserve meaningful joiners and accents.',
                'Review: Check meaning, spelling, context and readability before publishing.'
            ].join('\n\n');
            guide.dispatchEvent(new Event('input'));
            guide.focus();
        });
    }
    if (guide && count) {
        guide.addEventListener('input', () => { count.textContent = guide.value.length.toLocaleString() + ' / 4,000'; });
    }
})();
