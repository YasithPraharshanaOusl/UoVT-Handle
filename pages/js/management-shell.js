(() => {
    const workspace = document.getElementById('management-workspace');
    const toggle = workspace?.querySelector('.mw-menu-toggle');
    const sidebar = workspace?.querySelector('#mw-sidebar');
    const backdrop = workspace?.querySelector('.mw-backdrop');
    if (!workspace || !toggle || !sidebar) return;

    const mobile = window.matchMedia('(max-width: 850px)');
    const close = ({ restoreFocus = false } = {}) => {
        document.body.classList.remove('mw-sidebar-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open navigation');
        if (restoreFocus && mobile.matches) toggle.focus();
    };

    const open = () => {
        if (!mobile.matches) return;
        document.body.classList.add('mw-sidebar-open');
        toggle.setAttribute('aria-expanded', 'true');
        toggle.setAttribute('aria-label', 'Close navigation');
        sidebar.querySelector('.mw-nav-link')?.focus();
    };

    toggle.addEventListener('click', () => {
        const isOpen = document.body.classList.contains('mw-sidebar-open');
        if (isOpen) close();
        else open();
    });

    backdrop?.addEventListener('click', () => close({ restoreFocus: true }));
    sidebar.querySelector('[data-mw-close]')?.addEventListener('click', () => close({ restoreFocus: true }));
    sidebar.addEventListener('click', event => {
        if (event.target.closest('a')) close();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && document.body.classList.contains('mw-sidebar-open')) {
            close({ restoreFocus: true });
        }
    });
    mobile.addEventListener?.('change', event => {
        if (!event.matches) close();
    });
})();
