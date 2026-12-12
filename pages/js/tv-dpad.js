// Global Smart TV & D-pad navigation across public, auth (sign-in / sign-up), and student pages.
(function setupGlobalDpad() {
    if (typeof document === 'undefined' || !document.body || typeof document.addEventListener !== 'function') return;
    const FOCUS_KEY = 'ullms-focus-mode';
    const TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|WebOS|BRAVIA|GoogleTV|Android TV|AFT[A-Z0-9]|NetCast|Viera|Hisense|Roku|Xbox|PlayStation|HbbTV|CE-HTML|CrKey|OMI\/|MIBOX|SHIELD|Large Screen/i;

    function isSmartTv() {
        if (typeof navigator !== 'undefined' && TV_UA.test(navigator.userAgent || '')) return true;
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            try { return window.matchMedia('(hover: none) and (pointer: none) and (min-width: 800px)').matches; } catch (error) { return false; }
        }
        return false;
    }

    let savedFocus = null;
    try { savedFocus = sessionStorage.getItem(FOCUS_KEY); } catch (error) { /* storage blocked */ }
    let focusMode = (savedFocus === '1' || savedFocus === '0') ? (savedFocus === '1') : isSmartTv();

    function syncFocusClass() {
        document.body.classList.toggle('is-tv-focus', focusMode);
    }

    function setFocusMode(next) {
        focusMode = !!next;
        try { sessionStorage.setItem(FOCUS_KEY, focusMode ? '1' : '0'); } catch (error) { /* storage blocked */ }
        syncFocusClass();
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('ullms-focus-change', { detail: { focusMode } }));
        }
    }

    function moveSpatialFocus(direction) {
        if (typeof document.querySelectorAll !== 'function') return false;
        const overlay = typeof document.querySelector === 'function'
            ? document.querySelector('#libraryDetails:not([hidden]), #bellPanel:not([hidden]), .site-preference-panel:not([hidden]), .support-panel:not([hidden]), .student-shortcuts-shade:not([hidden])')
            : null;
        const baseSelector = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary';
        const selector = overlay
            ? baseSelector
            : [
                '.portal-content',
                '.student-auth-layout',
                '.auth-container',
                '.page-content',
                '.hero',
                'main',
                '.navbar',
                '.site-footer'
            ].map(root => baseSelector.split(', ').map(part => root + ' ' + part).join(', ')).join(', ');
        const scope = overlay || document;
        const seen = new Set();
        const nodes = [...scope.querySelectorAll(selector)].filter(el => {
            if (seen.has(el)) return false;
            seen.add(el);
            if (!overlay && el.closest && el.closest('.bell-panel, .site-preference-panel, .support-panel, .site-preference-controls')) return false;
            if (typeof el.getBoundingClientRect !== 'function') return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        });
        if (!nodes.length) return false;

        const current = document.activeElement;
        if (!nodes.includes(current)) {
            const preferred = nodes.find(el => !el.closest || !el.closest('.navbar, .site-footer')) || nodes[0];
            preferred.focus();
            if (typeof preferred.scrollIntoView === 'function') preferred.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            return true;
        }

        const from = current.getBoundingClientRect();
        const fRight = from.right ?? (from.left + from.width);
        const fBottom = from.bottom ?? (from.top + from.height);
        const fx = from.left + from.width / 2;
        const fy = from.top + from.height / 2;
        const horiz = direction === 'ArrowLeft' || direction === 'ArrowRight';
        let best = null;
        let bestScore = Infinity;

        for (const el of nodes) {
            if (el === current) continue;
            const r = el.getBoundingClientRect();
            const rRight = r.right ?? (r.left + r.width);
            const rBottom = r.bottom ?? (r.top + r.height);
            const tx = r.left + r.width / 2;
            const ty = r.top + r.height / 2;
            let primary = 0;
            let cross = 0;
            if (horiz) {
                const sameRow = rBottom > from.top + 4 && r.top < fBottom - 4;
                if (!sameRow) continue;
                if (direction === 'ArrowRight' && r.left < from.left + 4 && tx <= fx + 4) continue;
                if (direction === 'ArrowLeft' && rRight > fRight - 4 && tx >= fx - 4) continue;
                primary = Math.abs(tx - fx);
                cross = Math.abs(ty - fy);
            } else {
                if (direction === 'ArrowDown' && r.top < fBottom - 4) continue;
                if (direction === 'ArrowUp' && rBottom > from.top + 4) continue;
                primary = direction === 'ArrowDown' ? Math.max(0, r.top - fBottom) : Math.max(0, from.top - rBottom);
                const overlap = rRight > from.left && r.left < fRight;
                cross = overlap ? 0 : Math.min(Math.abs(r.left - fRight), Math.abs(from.left - rRight));
            }
            const score = horiz ? (primary + cross * 2) : (primary * 4 + cross);
            if (score < bestScore) { bestScore = score; best = el; }
        }
        if (best) {
            best.focus();
            if (typeof best.scrollIntoView === 'function') best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            return true;
        }
        return false;
    }

    let activeSelectOpen = false;
    document.addEventListener('change', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = false;
    });
    document.addEventListener('blur', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = false;
    }, true);
    document.addEventListener('mousedown', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = true;
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') activeSelectOpen = false;
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

        const target = event.target;
        const tag = target?.tagName;
        const inputType = tag === 'INPUT' ? String(target.type || 'text').toLowerCase() : '';
        const textInput = (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(inputType))
            || tag === 'TEXTAREA' || target?.isContentEditable;

        if (tag === 'INPUT' && inputType === 'checkbox' && event.key === 'Enter') {
            event.preventDefault();
            target.checked = !target.checked;
            if (typeof target.dispatchEvent === 'function' && typeof Event === 'function') {
                target.dispatchEvent(new Event('change', { bubbles: true }));
            }
            return;
        }

        if (tag === 'SELECT' && (event.key === 'Enter' || event.key === ' ')) {
            activeSelectOpen = true;
            return;
        }

        const arrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key);
        const insideInteractiveZone = target && typeof target.closest === 'function'
            && !!target.closest('.student-auth-layout, .auth-container, .site-preference-panel, .support-panel, .hero');

        if (arrow && (focusMode || insideInteractiveZone)) {
            const allowFromTextInput = tag === 'INPUT' && textInput && (event.key === 'ArrowUp' || event.key === 'ArrowDown');
            const allowFromSelect = tag === 'SELECT' && !activeSelectOpen;
            if ((!textInput && tag !== 'SELECT') || allowFromTextInput || allowFromSelect) {
                if (moveSpatialFocus(event.key)) {
                    event.preventDefault();
                }
            }
            return;
        }

        if (!textInput && tag !== 'SELECT' && (event.key === 'f' || event.key === 'F') && !document.getElementById('menuCategories')) {
            event.preventDefault();
            setFocusMode(!focusMode);
        }
    });

    if (typeof window !== 'undefined') {
        window.ullmsDpad = { isSmartTv, moveSpatialFocus, getFocusMode: () => focusMode, setFocusMode };
        if (typeof window.addEventListener === 'function') {
            window.addEventListener('ullms-focus-change', event => {
                if (event && event.detail && typeof event.detail.focusMode === 'boolean') {
                    focusMode = event.detail.focusMode;
                    syncFocusClass();
                }
            });
        }
    }
    syncFocusClass();
})();
