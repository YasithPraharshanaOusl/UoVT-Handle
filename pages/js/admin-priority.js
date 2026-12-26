import './admin-link-platform.js';

// Fixed dialogs must not inherit card clipping or local stacking contexts.
for (const dialog of document.querySelectorAll('#admin-main .am-drawer, #admin-main .am-drawer-backdrop')) {
    document.body.append(dialog);
}

for (const root of document.querySelectorAll('[data-p1-views]')) {
    const own = selector => [...root.querySelectorAll(selector)].filter(el => el.closest('[data-p1-views]') === root);
    const tabs = own('[data-p1-tab]');
    const panels = own('[data-p1-view]');
    if (!tabs.length || !panels.length) continue;
    function select(id) {
        if (!panels.some(panel => panel.dataset.p1View === id)) return;
        for (const panel of panels) panel.hidden = panel.dataset.p1View !== id;
        for (const form of own('[data-p1-form]')) form.hidden = !form.dataset.p1Form.split(' ').includes(id);
        for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.p1Tab === id));
        window.dispatchEvent(new Event('resize'));
    }
    for (const tab of tabs) tab.addEventListener('click', () => select(tab.dataset.p1Tab));
    root.addEventListener('invalid', event => {
        const panel = event.target.closest('[data-p1-view]');
        if (panel?.hidden && panels.includes(panel)) select(panel.dataset.p1View);
    }, true);
    root.closest('.am-drawer')?.addEventListener('drawer-filled', () => {
        select(root.dataset.p1Default || tabs[0].dataset.p1Tab);
        const body = root.closest('.am-drawer-body');
        if (body) body.scrollTop = 0;
    });
    select(root.dataset.p1Default || tabs[0].dataset.p1Tab);
}

const siteForm = document.querySelector('[data-site-form], #sd-admin-form');
if (siteForm) {
    let dirty = false;
    const marker = siteForm.querySelector('[data-p1-dirty], #sd-save-status');
    const warnUnsaved = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    const mark = () => {
        if (!dirty) window.addEventListener('beforeunload', warnUnsaved);
        dirty = true; if (marker) marker.textContent = 'Unsaved changes';
    };
    const markField = event => { if (!event.target.matches('#sd-search,#sd-filter')) mark(); };
    siteForm.addEventListener('input', markField);
    siteForm.addEventListener('change', markField);
    siteForm.addEventListener('click', event => {
        if (event.target.closest('[data-add], [data-remove], [data-up], [data-down], [data-toggle], [data-move]')) mark();
    });
    siteForm.addEventListener('submit', event => {
        if (!event.defaultPrevented) { dirty = false; window.removeEventListener('beforeunload', warnUnsaved); }
    });
}

// P2: only filter loaded records; never issue a request or change selection scope.
for (const root of document.querySelectorAll('[data-p2-list]')) {
    const rows = [...root.querySelectorAll('[data-p2-filter-row]')];
    const search = root.querySelector('[data-p2-search]');
    const filter = root.querySelector('[data-p2-filter]');
    const count = root.querySelector('[data-p2-count]');
    const empty = root.querySelector('[data-p2-empty]');
    function update() {
        const query = search.value.trim().toLocaleLowerCase();
        let shown = 0;
        for (const row of rows) {
            const match = (!query || (row.dataset.p2Search || row.textContent).toLocaleLowerCase().includes(query)) &&
                (!filter?.value || row.dataset.p2FilterRow === filter.value);
            row.hidden = !match;
            if (match) shown++;
        }
        count.textContent = shown + ' of ' + rows.length + ' loaded';
        if (empty) empty.hidden = shown !== 0;
    }
    search?.addEventListener('input', update);
    filter?.addEventListener('change', update);
    root.querySelector('[data-p2-clear]')?.addEventListener('click', () => {
        search.value = ''; if (filter) filter.value = ''; update(); search.focus();
    });
    if (search && count) update();
}
for (const image of document.querySelectorAll('[data-p2-thumbnail]')) {
    const fail = () => { image.hidden = true; };
    image.addEventListener('error', fail);
    if (image.complete && !image.naturalWidth) fail();
}
