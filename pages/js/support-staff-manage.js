(() => {
    const root = document;
    let activeDrawer = null;
    let returnFocus = null;
    const eligible = () => [...root.querySelectorAll('#staffBulkForm input[name="ids"]:not(:disabled)')];
    const getBackdrop = drawer => [...root.querySelectorAll('[data-staff-backdrop]')]
        .find(item => item.dataset.staffBackdrop === drawer.id);
    const focusableItems = drawer => [...drawer.querySelectorAll(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])'
    )].filter(item => !item.hidden && item.getClientRects().length > 0);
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
    const hideAfterClose = (drawer, backdrop) => {
        if (drawer.classList.contains('is-open')) return;
        drawer.hidden = true;
        if (backdrop) backdrop.hidden = true;
        if (!activeDrawer) root.body.classList.remove('team-staff-drawer-open');
    };
    const closeDrawer = () => {
        if (!activeDrawer) return;
        const drawer = activeDrawer;
        const backdrop = getBackdrop(drawer);
        drawer.classList.remove('is-open');
        backdrop?.classList.remove('is-open');
        const opener = returnFocus;
        opener?.setAttribute('aria-expanded', 'false');
        activeDrawer = null;
        returnFocus = null;
        if (opener?.isConnected) opener.focus();

        // Keep the portal mounted until the slide-out and backdrop fade finish.
        const finish = event => {
            if (event && (event.target !== drawer || event.propertyName !== 'transform')) return;
            drawer.removeEventListener('transitionend', finish);
            hideAfterClose(drawer, backdrop);
        };
        drawer.addEventListener('transitionend', finish);
        root.defaultView.setTimeout(() => finish(), 280);
    };
    const openDrawer = (drawer, opener) => {
        if (activeDrawer === drawer) return;
        if (activeDrawer) closeDrawer();
        const backdrop = getBackdrop(drawer);
        if (!backdrop) return;
        drawer.hidden = false;
        backdrop.hidden = false;
        activeDrawer = drawer;
        returnFocus = opener;
        root.body.classList.add('team-staff-drawer-open');
        opener.setAttribute('aria-expanded', 'true');

        // A frame lets the hidden portal establish its off-screen position before sliding in.
        root.defaultView.requestAnimationFrame(() => {
            if (activeDrawer !== drawer) return;
            backdrop.classList.add('is-open');
            drawer.classList.add('is-open');
            (drawer.querySelector('[data-staff-close]') || focusableItems(drawer)[0] || drawer).focus();
        });
    };
    root.addEventListener('click', event => {
        const opener = event.target.closest('[data-staff-open]');
        if (opener) {
            const drawer = root.getElementById(opener.dataset.staffOpen);
            if (drawer) openDrawer(drawer, opener);
            return;
        }
        if (event.target.closest('[data-staff-close]') || event.target.closest('[data-staff-backdrop]')) {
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
            closeDrawer();
            return;
        }
        if (event.key !== 'Tab') return;
        const items = focusableItems(activeDrawer);
        if (!items.length) {
            event.preventDefault();
            activeDrawer.focus();
            return;
        }
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && (root.activeElement === first || !activeDrawer.contains(root.activeElement))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (root.activeElement === last || !activeDrawer.contains(root.activeElement))) {
            event.preventDefault();
            first.focus();
        }
    });
    root.addEventListener('focusin', event => {
        if (!activeDrawer || activeDrawer.contains(event.target)) return;
        (focusableItems(activeDrawer)[0] || activeDrawer).focus();
    });
    updateBulk();
})();