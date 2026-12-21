// Scoped filters for the authenticated Special-day calendar. Hidden rows still submit.
(() => {
    const form = document.getElementById('sd-admin-form');
    const search = document.getElementById('sd-search');
    const filter = document.getElementById('sd-filter');
    if (!form || !search || !filter) return;
    const rows = [...form.querySelectorAll('[data-sd-event]')];
    const results = document.getElementById('sd-results');
    const saveStatus = document.getElementById('sd-save-status');
    const labels = { active: 'Active today', scheduled: 'Scheduled', missing: 'Needs a date', disabled: 'Disabled' };
    const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

    function refresh() {
        const term = search.value.trim().toLowerCase();
        let shown = 0;
        for (const row of rows) {
            const date = row.querySelector('input[type=date]');
            const enabled = row.querySelector('input[name=enabled]').checked;
            const effective = date.value || row.dataset.fixedDate;
            const active = enabled && row.dataset.activeToday === '1' && date.value === row.dataset.originalDate;
            const state = !enabled ? 'disabled' : active ? 'active' : !effective ? 'missing' : 'scheduled';
            row.dataset.state = state;
            row.querySelector('[data-sd-status]').textContent = labels[state];
            const parsed = effective ? new Date(effective + 'T00:00:00Z') : null;
            row.querySelector('[data-sd-effective]').textContent = parsed && Number.isFinite(parsed.getTime()) ? dateFormat.format(parsed) : 'Not configured';
            row.hidden = !row.dataset.name.includes(term) || (filter.value !== 'all' && filter.value !== state);
            if (!row.hidden) shown += 1;
        }
        results.textContent = shown + (shown === 1 ? ' occasion shown' : ' occasions shown') + (shown === 0 ? '. Clear the search or change the filter.' : '');
    }
    search.addEventListener('input', refresh);
    filter.addEventListener('change', refresh);
    form.addEventListener('change', event => {
        if (!event.target.matches('input[type=checkbox],input[type=date]')) return;
        saveStatus.textContent = 'Unsaved changes. Save settings to apply them and before changing the calendar year.';
        refresh();
    });
    refresh();
})();
