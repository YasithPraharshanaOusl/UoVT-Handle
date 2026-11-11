// UXD-09 / ADM-13: keyboard shortcuts on staff pages, listed under "?". Registered once here; never active while typing in a field
// and never with Ctrl, Alt or Meta held (those belong to the browser).
//   ?  show or hide this list     /  jump to the search box (only on pages that have one)     Esc  close the list
//   G then I / D / B  go to Inbox / Dashboard / Bot (SPA-13; only on pages with the support menu, and it clicks that menu link)
(function () {
    const typing = target => Boolean(target) && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    const searchBox = () => document.querySelector('input[type="search"], input[name="q"]');
    const goPages = { i: ['/team/support', 'Inbox'], d: ['/team/support/dashboard', 'Dashboard'], b: ['/team/support/bot', 'Bot and replies'] };
    const supportMenu = () => document.querySelector('nav[aria-label="Support pages"]');
    const goLink = key => document.querySelector('nav[aria-label="Support pages"] a[href="' + goPages[key][0] + '"]');
    let goUntil = 0;
    let panel = null;
    let opener = null;
    const rows = () => {
        const list = [['?', 'Show or hide this list'], ['Esc', 'Close this list']];
        if (searchBox()) list.splice(1, 0, ['/', 'Jump to the search box']);
        if (supportMenu()) Object.keys(goPages).forEach(key => { if (goLink(key)) list.splice(list.length - 1, 0, ['G then ' + key.toUpperCase(), 'Go to ' + goPages[key][1]]); });
        return list;
    };
    function close() {
        if (!panel) return;
        panel.remove();
        panel = null;
        if (opener && typeof opener.focus === 'function') opener.focus();
        opener = null;
    }
    function open() {
        opener = document.activeElement;
        panel = document.createElement('div');
        panel.className = 'staff-shortcuts';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-label', 'Keyboard shortcuts');
        const box = document.createElement('div');
        box.className = 'staff-shortcuts-box';
        const title = document.createElement('h2');
        title.textContent = 'Keyboard shortcuts';
        const list = document.createElement('dl');
        rows().forEach(([key, text]) => {
            const dt = document.createElement('dt');
            const kbd = document.createElement('kbd');
            kbd.textContent = key;
            dt.appendChild(kbd);
            const dd = document.createElement('dd');
            dd.textContent = text;
            list.append(dt, dd);
        });
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'admin-button';
        button.textContent = 'Close';
        button.addEventListener('click', close);
        box.append(title, list, button);
        panel.appendChild(box);
        panel.addEventListener('click', event => { if (event.target === panel) close(); });
        document.body.appendChild(panel);
        button.focus();
    }
    document.addEventListener('keydown', event => {
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.key === 'Escape') { if (panel) { event.preventDefault(); close(); } return; }
        if (typing(event.target)) return;
        if (event.key === '?') { event.preventDefault(); if (panel) close(); else open(); return; }
        if (!panel && supportMenu()) {
            const key = String(event.key).toLowerCase();
            const waiting = goUntil > Date.now();
            goUntil = 0;
            if (waiting && goPages[key]) {
                const link = goLink(key);
                if (link) { event.preventDefault(); link.click(); }
                return;
            }
            if (key === 'g' && !event.shiftKey) { goUntil = Date.now() + 1500; return; }
        }
        if (event.key === '/' && !panel) {
            const box = searchBox();
            if (box) { event.preventDefault(); box.focus(); }
        }
    });
})();
