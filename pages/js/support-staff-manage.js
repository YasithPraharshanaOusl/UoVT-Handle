(() => {
    const root = document;
    let activeDrawer = null;
    let returnFocus = null;
    const eligible = () => [...root.querySelectorAll('#staffBulkForm input[name="ids"]:not(:disabled)')];
    const updateBulk = () => {
        const checks = eligible();
        const selected = checks.filter(input => input.checked).length;
        const bar = root.querySelector('[data-staff-bulkbar]');
        const count = root.querySelector('[data-staff-selected-count]');
        const selectAll = root.querySelector('[data-staff-select-page]');
        if (bar) bar.hidden = selected === 0;
        if (count) count.textContent = String(selected);
        if (selectAll) {
            selectAll.checked = checks.length > 0 && selected === checks.length;
            selectAll.indeterminate = selected > 0 && selected < checks.length;
        }
    };
    const closeDrawer = () => {
        if (!activeDrawer) return;
        activeDrawer.hidden = true;
        const backdrop = root.querySelector('[data-staff-backdrop="' + activeDrawer.id + '"]');
        if (backdrop) backdrop.hidden = true;
        root.body.classList.remove('team-staff-drawer-open');
        const opener = returnFocus;
        opener?.setAttribute('aria-expanded', 'false');
        activeDrawer = null;
        returnFocus = null;
        if (opener?.isConnected) opener.focus();
    };
    root.addEventListener('click', event => {
        const opener = event.target.closest('[data-staff-open]');
        if (opener) {
            const drawer = root.getElementById(opener.dataset.staffOpen);
            if (!drawer) return;
            closeDrawer();
            returnFocus = opener;
            activeDrawer = drawer;
            drawer.hidden = false;
            const backdrop = root.querySelector('[data-staff-backdrop="' + drawer.id + '"]');
            if (backdrop) backdrop.hidden = false;
            root.body.classList.add('team-staff-drawer-open');
            opener.setAttribute('aria-expanded', 'true');
            drawer.querySelector('[data-staff-close]')?.focus();
            return;
        }
        if (event.target.closest('[data-staff-close]') || event.target.matches('[data-staff-backdrop]')) {
            if (returnFocus) returnFocus.setAttribute('aria-expanded', 'false');
            closeDrawer();
            return;
        }
        if (event.target.closest('[data-staff-clear]')) {
            eligible().forEach(input => { input.checked = false; });
            updateBulk();
        }
    });
    root.addEventListener('change', event => {
        if (event.target.matches('[data-staff-select-page]')) {
            eligible().forEach(input => { input.checked = event.target.checked; });
            updateBulk();
        } else if (event.target.matches('#staffBulkForm input[name="ids"]')) updateBulk();
    });
    root.addEventListener('submit', event => {
        const form = event.target.closest('#staffBulkForm');
        if (!form) {
            const submit = event.target.closest('.team-staff-drawer form button[type="submit"]');
            if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
            return;
        }
        const count = eligible().filter(input => input.checked).length;
        const submitter = event.submitter;
        if (!count) {
            event.preventDefault();
            return;
        }
        const action = submitter?.value || '';
        const verb = action === 'remove' ? 'remove' : action === 'block' ? 'block for 7 days' : 'disable';
        if (!root.defaultView.confirm('Are you sure you want to ' + verb + ' ' + count + ' selected account(s)? Your own account and administrator accounts are excluded.')) event.preventDefault();
    });
    root.addEventListener('keydown', event => {
        if (!activeDrawer) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            if (returnFocus) returnFocus.setAttribute('aria-expanded', 'false');
            closeDrawer();
            return;
        }
        if (event.key !== 'Tab') return;
        const items = [...activeDrawer.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => !el.hidden);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && root.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && root.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    updateBulk();
})();