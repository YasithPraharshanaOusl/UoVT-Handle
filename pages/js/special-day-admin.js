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

    const monthGrid = document.getElementById('sd-months');
    const calendarToggle = document.getElementById('sd-calendar-toggle');
    let month = 'all';
    calendarToggle?.addEventListener('click', () => {
        monthGrid.hidden = !monthGrid.hidden;
        calendarToggle.setAttribute('aria-pressed', String(!monthGrid.hidden));
        if (monthGrid.hidden) month = 'all';
        refresh();
    });
    monthGrid?.addEventListener('click', event => {
        const button = event.target.closest('[data-sd-month]');
        if (!button) return;
        month = button.dataset.sdMonth;
        refresh();
    });
    function refresh() {
        const term = search.value.trim().toLowerCase();
        let shown = 0;
        const counts = new Map();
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
            const key = effective ? effective.slice(5,7) : 'undated';
            const matches = row.dataset.name.includes(term) && (filter.value === 'all' || filter.value === state);
            if (matches) counts.set(key, (counts.get(key) || 0) + 1);
            row.hidden = !matches || (month !== 'all' && month !== key);
            if (!row.hidden) shown += 1;
        }
        monthGrid?.querySelectorAll('[data-sd-month]').forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.sdMonth === month));
            const count = button.querySelector('[data-month-count]');
            if (count) count.textContent = '(' + (counts.get(button.dataset.sdMonth) || 0) + ')';
        });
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
