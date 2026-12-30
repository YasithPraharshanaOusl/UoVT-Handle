(() => {
    const help = document.getElementById('lr-help');
    const trigger = document.querySelector('[data-open-lr-help]');
    if (trigger && help?.showModal) {
        trigger.hidden = false;
        trigger.addEventListener('click', () => {
            help.showModal();
            help.scrollTop = 0;
        });
        help.querySelector('[data-close-help]').addEventListener('click', () => help.close());
        help.addEventListener('close', () => trigger.focus({ preventScroll:true }));
        const languages = help.querySelectorAll('[data-help-lang]');
        for (const choice of languages) {
            choice.addEventListener('click', () => {
                for (const button of languages) button.setAttribute('aria-pressed', String(button === choice));
                for (const copy of help.querySelectorAll('[data-help-copy]')) copy.hidden = copy.lang !== choice.dataset.helpLang;
            });
        }
    }

    const root = document.querySelector('.lr-workspace');
    if (!root) return;
    const edits = [...root.querySelectorAll('form[method="POST" i]')];
    const changed = form => [...form.elements].some(field => field.defaultValue !== undefined && field.defaultValue !== field.value);
    const warn = event => {
        event.preventDefault();
        event.returnValue = true;
    };
    function track() {
        if (edits.some(changed)) window.addEventListener('beforeunload', warn);
        else window.removeEventListener('beforeunload', warn);
    }
    root.addEventListener('input', track);
    window.addEventListener('pageshow', track);
    root.addEventListener('submit', event => {
        if (event.defaultPrevented || !edits.includes(event.target)) return;
        if (event.submitter?.matches('[data-remove-term]') && !window.confirm('Remove this preferred term from the glossary?')) return event.preventDefault();
        if (edits.some(form => form !== event.target && changed(form)) && !window.confirm('Other unsaved edits will be lost. Continue?')) return event.preventDefault();
        window.removeEventListener('beforeunload', warn);
    });
    const guide = root.querySelector('textarea[name="guide"]');
    if (!guide) return;
    const preview = root.querySelector('[data-preview]');
    const output = root.querySelector('[data-preview-body]');
    const starter = root.querySelector('[data-guide-template]');
    const count = root.querySelector('[data-guide-count]');
    const dirty = root.querySelector('[data-dirty]');
    preview.hidden = false;
    preview.addEventListener('click', () => {
        const show = output.hidden;
        output.textContent = guide.value.trim() || 'No guidelines to preview yet.';
        output.hidden = !show;
        guide.hidden = show;
        if (starter) starter.hidden = show;
        preview.textContent = show ? 'Edit' : 'Preview';
        if (!show) guide.focus();
    });
    const updateGuide = () => {
        count.textContent = guide.value.length.toLocaleString('en') + ' / 4,000';
        dirty.textContent = changed(guide.form) ? 'Unsaved draft' : '';
    };
    guide.addEventListener('input', updateGuide);
    guide.form.addEventListener('submit', event => {
        if (guide.defaultValue.trim() && !guide.value.trim() && !window.confirm('Clear the team’s saved guidelines?')) event.preventDefault();
    });
    if (starter) {
        starter.hidden = false;
        starter.addEventListener('click', () => {
            if (guide.value.trim() && !window.confirm('Replace the unsaved text with starter guidelines?')) return;
            guide.value = (guide.lang === 'si' ? [
                'බොත්තමකින් කරන ක්‍රියාව කෙටියෙන් ලියන්න. උදාහරණයක් ලෙස “Save changes” සඳහා “වෙනස්කම් සුරකින්න” යොදන්න.',
                'එකම අදහස සඳහා කණ්ඩායමේ පද ලැයිස්තුවේ ඇති යෙදුම භාවිත කරන්න.',
                'ULLMS නම, {count} වැනි සලකුණු, අංක සහ සබැඳි වෙනස් නොකරන්න.',
                'පළ කිරීමට පෙර අර්ථය, අක්ෂර වින්‍යාසය සහ කියවීමේ පහසුව පරීක්ෂා කරන්න.'
            ] : [
                'Keep button labels short and make the action clear.',
                'Use the team’s preferred terms consistently.',
                'Keep ULLMS, placeholders like {count}, links and numbers unchanged.',
                'Review the meaning, spelling and readability in context before publishing.'
            ]).join('\n\n');
            guide.dispatchEvent(new Event('input', {bubbles:true}));
            guide.focus();
        });
    }
})();
