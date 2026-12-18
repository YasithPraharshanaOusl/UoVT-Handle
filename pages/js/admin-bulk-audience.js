// The "Change who sees these links" side panel of the admin's Resource links page (the markup is drawn by lib/admin-links-bulk.js, the
// ticking of rows and "select all N matching" by pages/js/admin-shell.js). This script does four small things:
//   - shows only the part of the form that fits the chosen change (Move, Add, Remove, Replace),
//   - lets the admin search each list of places and tick all that are shown,
//   - writes one plain sentence that says what will happen, and the same sentence is the last question before saving,
//   - checks that places were ticked, so a mistake is caught before anything is sent.
// Plain script, no libraries. Everything that comes from the page is written with textContent.
(() => {
    'use strict';
    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const links = n => (n === 1 ? '1 link' : n.toLocaleString('en-GB') + ' links');
    // "A", "A and B", "A, B and C", "A, B, C and 4 more"
    const join = items => {
        if (items.length <= 1) return items[0] || '';
        if (items.length <= 3) return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
        return items.slice(0, 3).join(', ') + ' and ' + (items.length - 3) + ' more';
    };

    function init(form) {
        const root = form.closest('[data-bulk]') || document;
        const kindRadios = $$('input[name="change"]', form);
        const modeRadios = $$('input[name="replaceMode"]', form);
        const summary = $('[data-bulk-summary]', form);
        const problem = $('[data-bulk-error]', form);
        const applyCount = $('[data-bulk-apply-count]');
        const kind = () => (kindRadios.find(radio => radio.checked) || { value: 'move' }).value;
        const mode = () => (modeRadios.find(radio => radio.checked) || { value: 'public' }).value;
        const matching = () => { const input = $('[data-bulk-matching-input]', form); return Boolean(input && input.value === '1'); };
        const count = () => (matching() ? Number(root.dataset.bulkTotal) || 0 : $$('[data-bulk-row]', root).filter(box => box.checked).length);
        const ticked = side => $$('[data-places="' + side + '"] input[type="checkbox"]:checked', form);
        const labelsOf = side => ticked(side).map(box => box.dataset.label || box.value);

        // The sentence. It is shown under the form and used as the question before the change is saved.
        const describe = () => {
            const n = count();
            const from = labelsOf('from');
            const to = labelsOf('to');
            if (!n) return 'Tick the links you want to change first.';
            switch (kind()) {
                case 'move':
                    return from.length && to.length
                        ? 'Of the ' + links(n) + ' ticked, the ones set for ' + join(from) + ' will be set for ' + join(to) + ' instead. The ones that are not set for ' + (from.length === 1 ? 'that place' : 'any of those places') + ' stay as they are.'
                        : 'Tick the places the links are set for now (From), and the places to move them to (To).';
                case 'add':
                    return to.length ? 'The ' + links(n) + ' ticked that are set for particular places will also be shown to ' + join(to) + '. Links shown to everyone, or to admin only, stay as they are.' : 'Tick the places to also show the links to.';
                case 'remove':
                    return from.length ? 'Stop showing ' + links(n) + ' to ' + join(from) + '. A link that would be left with nobody able to see it stays as it is.' : 'Tick the places to stop showing the links to.';
                default:
                    if (mode() === 'public') return 'Show ' + links(n) + ' to everyone. Who sees them now is forgotten.';
                    if (mode() === 'admin') return 'Hide ' + links(n) + ' from students: only admin will see them. Who sees them now is forgotten.';
                    return to.length ? 'Show ' + links(n) + ' only to ' + join(to) + '. Who sees them now is forgotten.' : 'Tick the places that can see the links.';
            }
        };

        // What is missing before this can be saved ('' when nothing).
        const missing = () => {
            const wants = kind();
            if (!count()) return 'Tick at least one link first.';
            if ((wants === 'move' || wants === 'remove') && !ticked('from').length) return wants === 'move' ? 'Tick the places the links are set for now (From).' : 'Tick the places to stop showing the links to.';
            if ((wants === 'move' || wants === 'add' || (wants === 'replace' && mode() === 'selected')) && !ticked('to').length) return wants === 'move' ? 'Tick the places to move the links to (To).' : 'Tick at least one place that can see the links.';
            return '';
        };

        const sync = () => {
            const wants = kind();
            $$('[data-show-for]', form).forEach(node => {
                let show = node.dataset.showFor.split(' ').indexOf(wants) !== -1;
                if (show && wants === 'replace' && node.hasAttribute('data-needs-places') && mode() !== 'selected') show = false;
                node.hidden = !show;
                // What is hidden is not sent.
                $$('input, select, textarea', node).forEach(field => { field.disabled = !show; });
            });
            $$('[data-places-title]', form).forEach(node => { const text = node.dataset[wants + 'Text']; if (text) node.textContent = text; });
            $$('[data-places-kind]', form).forEach(details => {
                const boxes = $$('input[type="checkbox"]', details);
                const badge = $('[data-places-count]', details);
                if (!boxes.length || !badge) return;
                const on = boxes.filter(box => box.checked).length;
                badge.textContent = on ? on + ' ticked' : String(boxes.length);
            });
            $$('[data-places]', form).forEach(box => {
                const out = $('[data-places-chosen]', box);
                if (!out) return;
                const names = $$('input[type="checkbox"]:checked', box).map(input => (input.dataset.label || input.value) + ' (' + (input.dataset.kind || '') + ')');
                out.textContent = names.length ? 'Ticked: ' + join(names) : 'Nothing ticked yet.';
            });
            if (applyCount) applyCount.textContent = links(count());
            if (summary) summary.textContent = describe();
        };

        form.addEventListener('change', () => { if (problem) problem.hidden = true; sync(); });
        form.addEventListener('input', event => {
            const search = event.target.closest && event.target.closest('[data-places-search]');
            if (!search) return;
            const query = search.value.trim().toLowerCase();
            const details = search.closest('[data-places-kind]');
            $$('[data-places-item]', details).forEach(item => { item.hidden = Boolean(query) && (item.dataset.text || '').indexOf(query) === -1; });
        });
        // Enter in a search box must not send the form.
        form.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.closest && event.target.closest('[data-places-search]')) event.preventDefault(); });
        form.addEventListener('click', event => {
            const all = event.target.closest && event.target.closest('[data-places-all]');
            if (!all) return;
            const boxes = $$('[data-places-item]', all.closest('[data-places-kind]')).filter(item => !item.hidden).map(item => $('input[type="checkbox"]', item));
            const everyTicked = boxes.length > 0 && boxes.every(box => box.checked);
            boxes.forEach(box => { box.checked = !everyTicked; });
            sync();
        });
        form.addEventListener('submit', event => {
            if (event.defaultPrevented) return;
            const lack = missing();
            if (lack) {
                event.preventDefault();
                if (problem) { problem.textContent = lack; problem.hidden = false; }
                return;
            }
            if (problem) problem.hidden = true;
            form.dataset.confirm = describe(); // the question the browser asks before it is sent (see initConfirm in admin-shell.js)
        });
        // The count follows the ticks of the list, and is read again when the panel opens.
        root.addEventListener('bulk-change', sync);
        document.addEventListener('click', event => {
            if (event.target.closest && event.target.closest('[data-drawer-open="bulk-audience-drawer"]')) { if (problem) problem.hidden = true; sync(); }
        });
        sync();
    }

    const start = () => { $$('form[data-bulk-audience]').forEach(init); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
