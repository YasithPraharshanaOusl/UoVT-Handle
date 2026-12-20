(() => {
    const toggle = document.querySelector('.mw-menu-toggle');
    const sidebar = document.getElementById('mw-sidebar');
    if (!toggle || !sidebar) return;
    const close = () => {
        document.body.classList.remove('mw-sidebar-open');
        toggle.setAttribute('aria-expanded', 'false');
    };
    toggle.addEventListener('click', () => {
        const open = !document.body.classList.contains('mw-sidebar-open');
        document.body.classList.toggle('mw-sidebar-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        if (open) sidebar.querySelector('a')?.focus();
    });
    document.querySelectorAll('[data-mw-close]').forEach(node => node.addEventListener('click', close));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    sidebar.addEventListener('click', event => { if (event.target.closest('a')) close(); });
})();
