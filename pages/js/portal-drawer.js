// Phones and small tablets: the student sidebar becomes a left off-canvas drawer (styles: /css/portal-mobile.css).
// The sidebar markup is not copied or moved, so the menu, Pin Board and Logout stay the ones portal-menu.js draws.
// Without this script the older in-page "Menu" fold keeps working. Loaded after portal-menu.js.
(function () {
    const sidebar = document.querySelector('.portal-sidebar');
    const layout = sidebar && sidebar.parentElement;
    if (!sidebar || !layout || typeof window.matchMedia !== 'function' || !('inert' in HTMLElement.prototype)) return;

    const small = window.matchMedia('(max-width: 900px)');
    const root = document.documentElement;
    const fold = document.getElementById('sidebarFold');

    function button(className, label, text) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = className;
        node.setAttribute('aria-label', label);
        node.textContent = text;
        node.hidden = true;
        return node;
    }

    sidebar.id = sidebar.id || 'portalSidebar';
    const trigger = button('portal-drawer-trigger', 'Open student menu', '☰ Portal menu');
    trigger.setAttribute('aria-controls', sidebar.id);
    trigger.setAttribute('aria-expanded', 'false');
    const closeButton = button('portal-drawer-close', 'Close student menu', '×');
    const backdrop = document.createElement('div');
    backdrop.className = 'portal-drawer-backdrop';
    backdrop.hidden = true;
    sidebar.prepend(closeButton);
    layout.before(trigger);
    layout.append(backdrop);

    let open = false;
    let silenced = []; // the elements this script made inert, so that it never wakes one that something else silenced

    function silence() {
        const others = [...document.body.children].filter(node => node !== layout)
            .concat([...layout.children].filter(node => node !== sidebar && node !== backdrop));
        silenced = others.filter(node => !node.inert && node.tagName !== 'SCRIPT');
        silenced.forEach(node => { node.inert = true; });
    }

    function close(returnFocus) {
        if (!open) return;
        open = false;
        root.classList.remove('portal-drawer-open');
        backdrop.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        sidebar.removeAttribute('role');
        sidebar.removeAttribute('aria-modal');
        sidebar.removeAttribute('aria-label');
        silenced.forEach(node => { node.inert = false; });
        silenced = [];
        if (returnFocus) trigger.focus();
    }

    function show() {
        if (open || !small.matches) return;
        open = true;
        if (fold) fold.open = true;
        root.classList.add('portal-drawer-open');
        backdrop.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        sidebar.setAttribute('role', 'dialog');
        sidebar.setAttribute('aria-modal', 'true');
        sidebar.setAttribute('aria-label', 'Student menu');
        silence();
        closeButton.focus();
    }

    function apply() {
        const wasOpen = open;
        close(false);
        root.classList.toggle('has-portal-drawer', small.matches);
        trigger.hidden = !small.matches;
        closeButton.hidden = !small.matches;
        if (small.matches && fold) fold.open = true; // the drawer holds the whole menu; the older fold button is hidden
        if (wasOpen && !small.matches) sidebar.querySelector('a[href]')?.focus();
    }

    trigger.addEventListener('click', show);
    closeButton.addEventListener('click', () => close(true));
    backdrop.addEventListener('click', () => close(true));
    // Any link (sections, pins, settings) closes the drawer. The learning page changes its list without a new page.
    sidebar.addEventListener('click', event => {
        if (open && event.target.closest && event.target.closest('a[href]')) close(true);
    });
    document.addEventListener('keydown', event => {
        if (open && event.key === 'Escape') { event.preventDefault(); close(true); }
    });
    window.addEventListener('pagehide', () => close(false));
    if (small.addEventListener) small.addEventListener('change', apply);
    else small.addListener(apply);
    apply();
})();
