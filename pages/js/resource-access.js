// Resource Studio > Access: filter the degree lists, add and remove place rows, warn about unsaved changes.
const places = document.querySelector('[data-places]');
const dirty = new Set();
const full = new WeakMap();

const warn = event => { event.preventDefault(); event.returnValue = ''; };
const changed = form => {
    if (!form) return;
    dirty.add(form);
    window.addEventListener('beforeunload', warn);
};

// Options are rebuilt, because some phone browsers ignore hidden options.
function filter(box) {
    const select = box.closest('fieldset, form').querySelector('select[name="target"]');
    if (!full.has(select)) full.set(select, [...select.children].map(node => node.cloneNode(true)));
    const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    const chosen = select.value;
    select.replaceChildren(...full.get(select).flatMap(node => {
        if (node.tagName !== 'OPTGROUP') return [node.cloneNode(true)];
        const group = node.cloneNode(false);
        group.append(...[...node.children].filter(option => option.value === chosen
            || words.every(word => `${node.label} ${option.textContent}`.toLowerCase().includes(word))).map(option => option.cloneNode(true)));
        return group.children.length ? [group] : [];
    }));
    select.value = chosen;
}

document.addEventListener('input', event => {
    if (event.target.matches('[data-filter]')) filter(event.target);
    else changed(event.target.closest('[data-guard]'));
});
// Enter in a filter box must not save the form.
document.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('[data-filter]')) event.preventDefault(); });
// Saving one form still warns if the other has unsaved changes.
document.addEventListener('submit', event => {
    dirty.delete(event.target);
    if (!dirty.size) window.removeEventListener('beforeunload', warn);
});

places?.addEventListener('click', event => {
    const button = event.target.closest('[data-add], [data-remove]');
    if (!button) return;
    if (button.hasAttribute('data-remove')) button.closest('fieldset').remove();
    else button.before(places.querySelector('template').content.cloneNode(true));
    changed(places.closest('form'));
});
