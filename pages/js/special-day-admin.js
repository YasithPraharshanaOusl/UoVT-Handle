// Scoped filters for the authenticated Special-day calendar. Hidden rows still submit.
(() => {
    const form = document.getElementById('sd-admin-form');
    const search = document.getElementById('sd-search');
    const filter = document.getElementById('sd-filter');
    if (!form || !search || !filter) return;
    const rows = [...form.querySelectorAll('[data-sd-event]')];
    const results = document.getElementById('sd-results');
    const saveStatus = document.getElementById('sd-save-status');
    const labels = { active: 'Active now', scheduled: 'Upcoming', completed:'Completed', draft:'Unsaved changes', missing: 'Needs a date', disabled: 'Disabled' };
    const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

    function refresh() {
        const term = search.value.trim().toLowerCase();
        let shown = 0;
        for (const row of rows) {
            const date = row.querySelector('input[type=date]');
            const enabled = row.querySelector('input[name=enabled]').checked;
            const start = row.querySelector('input[name^=start_]').value;
            const end = row.querySelector('input[name^=end_]').value;
            const unchanged = date.value === row.dataset.originalDate && start === row.dataset.originalStart && end === row.dataset.originalEnd;
            const effective = start.slice(0,10) || date.value || row.dataset.fixedDate;
            const saved = unchanged && enabled === (row.dataset.originalEnabled === '1');
            const state = saved ? row.dataset.originalState : !enabled ? 'disabled' : !effective ? 'missing' : 'draft';
            row.dataset.state = state;
            row.querySelector('[data-sd-status]').textContent = labels[state];
            const parsed = effective ? new Date(effective + 'T00:00:00Z') : null;
            row.querySelector('[data-sd-effective]').textContent = unchanged ? row.dataset.windowLabel : start || end ? (start && end ? start.replace('T', ' ') + ' – ' + end.replace('T', ' ') : 'Enter both times') : parsed && Number.isFinite(parsed.getTime()) ? dateFormat.format(parsed) : 'Not configured';
            row.hidden = !row.dataset.name.includes(term) || (filter.value !== 'all' && filter.value !== state);
            if (!row.hidden) shown += 1;
        }
        results.textContent = shown + (shown === 1 ? ' occasion shown' : ' occasions shown') + (shown === 0 ? '. Clear the search or change the filter.' : '');
    }
    search.addEventListener('input', refresh);
    filter.addEventListener('change', refresh);
    form.addEventListener('change', event => {
        if (!event.target.matches('input[type=checkbox],input[type=date],input[type=datetime-local]')) return;
        saveStatus.textContent = 'Unsaved changes. Save settings to apply them and before changing the calendar year.';
        refresh();
    });
    form.addEventListener('click', event => {
        const button = event.target.closest('[data-use-date]');
        if (!button) return;
        const input = button.closest('[data-sd-event]').querySelector('input[type=date]');
        input.value = button.dataset.useDate;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    refresh();
})();

// Avoid duplicate requests while the calendar collector is running.
document.querySelector('[data-calendar-sync-form]')?.addEventListener('submit', event => {
    const button = event.currentTarget.querySelector('button[type=submit]');
    if (button) { button.disabled = true; button.textContent = 'Fetching calendar…'; }
});
