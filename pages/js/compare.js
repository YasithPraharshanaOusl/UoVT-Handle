(() => {
    const section = document.getElementById('extended-comparison');
    if (!section) return;
    const sequence = '+1234';
    let typed = '';
    let last = 0;
    function reset() { typed = ''; last = 0; }
    function hide() { section.hidden = true; reset(); }
    window.addEventListener('pagehide', hide);
    window.addEventListener('blur', reset);
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="textbox"], dialog, [role="dialog"]')) { reset(); return; }
        if (event.key === 'Escape') { hide(); return; }
        if (event.key.length !== 1) return;
        const now = Date.now();
        if (now - last > 2500) typed = '';
        last = now;
        typed = (typed + event.key).slice(-sequence.length);
        if (typed === sequence) {
            section.hidden = !section.hidden;
            reset();
            if (!section.hidden) section.scrollIntoView({ block: 'start' });
        }
    });
})();
