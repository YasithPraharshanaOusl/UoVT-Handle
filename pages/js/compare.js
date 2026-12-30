(() => {
    const root = document.querySelector('[data-platform-comparison]');
    const section = root?.querySelector('#extended-comparison');
    if (!section) return;
    function restoreAnchor() {
        const id = location.hash.slice(1);
        if (['platform-comparison','feature-comparison','platform-overview'].includes(id)) {
            document.getElementById(id)?.scrollIntoView({ block: 'start' });
        }
    }
    document.addEventListener('site-main-ready', restoreAnchor, { once: true });
    const sequence = '+1234';
    let typed = '';
    let last = 0;
    function reset() { typed = ''; last = 0; }
    function hide() { section.hidden = true; reset(); }
    window.addEventListener('pagehide', hide);
    window.addEventListener('blur', reset);
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        if (!(target instanceof Element) || (target !== document.body && target !== document.documentElement && !root.contains(target)) || target.closest('input, textarea, select, button, a, [contenteditable], [role="textbox"], dialog, [role="dialog"]') || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]:not([hidden])')) { reset(); return; }
        if (event.key === 'Escape') { hide(); return; }
        if (event.key.length !== 1) return;
        const now = Date.now();
        if (now - last > 2500) typed = '';
        last = now;
        typed = (typed + event.key).slice(-sequence.length);
        if (typed === sequence) {
            section.hidden = !section.hidden;
            reset();

        }
    });
})();
