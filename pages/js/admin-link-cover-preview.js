(function () {
    const drawer = document.getElementById('link-drawer');
    const preview = drawer?.querySelector('[data-link-cover-preview]');
    const form = preview?.closest('form');
    if (!form || !window.ullmsLibraryCard) return;
    let timer;
    const value = name => form.elements.namedItem(name)?.value || '';
    function render() {
        const image = value('subjectImageUrl').trim() || value('subjectImageSample');
        const url = value('linkUrl').trim();
        preview.replaceChildren(window.ullmsLibraryCard.buildSubjectPicture({ image, links: [{ url }] }));
    }
    function queue() { clearTimeout(timer); timer = setTimeout(render, 250); }
    drawer.addEventListener('drawer-filled', queue);
    for (const name of ['linkUrl', 'subjectImageUrl', 'subjectImageSample']) {
        const control = form.elements.namedItem(name);
        control?.addEventListener('input', queue);
        control?.addEventListener('change', queue);
    }
    queue();
})();
