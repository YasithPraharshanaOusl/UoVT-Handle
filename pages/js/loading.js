(function initializeLoadingFeedback() {
    // Fast pages show only the thin top bar (body.is-loading). The full-screen loader appears only when a
    // navigation is still running after SHOW_DELAY, and then stays at least MIN_VISIBLE so it never flickers.
    // When a navigation is still running after SLOW_LIMIT the loader says so and offers Retry (links only) and
    // Cancel, instead of hiding silently or spinning for ever.
    const SHOW_DELAY = 250;
    const MIN_VISIBLE = 400;
    const SLOW_LIMIT = 8000;
    const SLOW_TEXT = 'This is taking longer than usual. Retry or cancel.';
    const WAIT_TEXT = 'This is taking longer than usual. Wait or cancel.';
    const OFFLINE_TEXT = 'You seem to be offline. Check your connection, then retry.';
    const body = document.body;
    const screen = document.getElementById('app-loading-screen');
    const note = screen ? screen.querySelector('[data-loading-note]') : null;
    const actions = screen ? screen.querySelector('[data-loading-actions]') : null;
    const retryButton = screen ? screen.querySelector('[data-loading-retry]') : null;
    const cancelButton = screen ? screen.querySelector('[data-loading-cancel]') : null;
    const progress = screen ? screen.querySelector('i') : null;
    const ARRIVAL_KEY = 'ullms-arrived';
    let delayTimer;
    let slowTimer;
    let hideTimer;
    let shownAt = 0;
    let pendingUrl = '';
    let focusBefore = null;
    const restoreButtons = () => {
        document.querySelectorAll('button[data-loading-submit]').forEach(button => {
            button.disabled = false;
            button.classList.remove('is-submitting');
            button.removeAttribute('aria-busy');
            button.style.minWidth = '';
            button.style.removeProperty('--spinner-color');
            delete button.dataset.loadingSubmit;
        });
    };
    const resetSlowState = () => {
        if (note) note.hidden = true;
        if (actions) actions.hidden = true;
        if (progress) progress.hidden = false;
    };
    const reveal = () => {
        if (!screen) return;
        shownAt = Date.now();
        screen.classList.remove('is-hidden');
    };
    const hide = () => {
        window.clearTimeout(delayTimer);
        window.clearTimeout(slowTimer);
        window.clearTimeout(hideTimer);
        body.classList.remove('is-loading');
        body.removeAttribute('aria-busy');
        restoreButtons();
        pendingUrl = '';
        // The navigation did not happen (cancelled, or handled by another script): nothing arrives, so nothing is announced.
        try { window.sessionStorage.removeItem(ARRIVAL_KEY); } catch (error) { /* ignore */ }
        if (!screen || screen.classList.contains('is-hidden')) return;
        const wait = Math.max(0, MIN_VISIBLE - (Date.now() - shownAt));
        hideTimer = window.setTimeout(() => {
            screen.classList.add('is-hidden');
            resetSlowState();
            if (focusBefore && typeof focusBefore.focus === 'function') focusBefore.focus();
            focusBefore = null;
        }, wait);
    };
    const showSlow = () => {
        if (!screen || !note || !actions) { hide(); return; }
        if (screen.classList.contains('is-hidden')) reveal();
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        note.textContent = offline ? OFFLINE_TEXT : (pendingUrl ? SLOW_TEXT : WAIT_TEXT);
        note.hidden = false;
        actions.hidden = false;
        if (progress) progress.hidden = true;
        if (retryButton) retryButton.hidden = !pendingUrl;
        focusBefore = document.activeElement || null;
        const target = pendingUrl ? retryButton : cancelButton;
        if (target && typeof target.focus === 'function') target.focus();
    };
    // Arrival (LOAD-09). A page the person opened by a click or a form says "Loaded: <title>" in a polite status line
    // and the focus moves to the main area, so a screen reader or keyboard user does not start again at the top.
    // A first visit, a reload, back/forward and a page that already placed the focus (autofocus) are left alone.
    const markArrival = () => {
        try { window.sessionStorage.setItem(ARRIVAL_KEY, '1'); } catch (error) { /* storage blocked: no announcement */ }
    };
    const announceArrival = () => {
        let flagged = false;
        try {
            flagged = window.sessionStorage.getItem(ARRIVAL_KEY) === '1';
            window.sessionStorage.removeItem(ARRIVAL_KEY);
        } catch (error) { return; }
        if (!flagged) return;
        const live = document.createElement('div');
        live.className = 'arrival-status';
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('data-arrival-status', '');
        body.appendChild(live);
        // Two parts, so the translator can translate the fixed word "Loaded:" (the page title is already in the chosen language).
        window.setTimeout(() => {
            const label = document.createElement('span');
            label.textContent = 'Loaded:';
            const name = document.createElement('span');
            name.textContent = ' ' + (document.title || '');
            live.appendChild(label);
            live.appendChild(name);
        }, 100);
        window.setTimeout(() => { if (live.parentNode) live.parentNode.removeChild(live); }, 4000);
        const active = document.activeElement;
        const placed = active && active !== body && active !== document.documentElement;
        const main = document.querySelector('main, [role="main"]');
        if (placed || !main || window.location.hash) return;
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.setAttribute('data-arrival-focus', '');
        main.focus({ preventScroll: true });
    };
    const show = (url) => {
        window.clearTimeout(delayTimer);
        window.clearTimeout(slowTimer);
        window.clearTimeout(hideTimer);
        pendingUrl = url || '';
        markArrival();
        resetSlowState();
        body.classList.add('is-loading');
        body.setAttribute('aria-busy', 'true');
        delayTimer = window.setTimeout(reveal, SHOW_DELAY);
        slowTimer = window.setTimeout(showSlow, SLOW_LIMIT);
    };
    if (retryButton) retryButton.addEventListener('click', () => {
        if (pendingUrl) window.location.assign(pendingUrl);
    });
    if (cancelButton) cancelButton.addEventListener('click', () => {
        if (typeof window.stop === 'function') window.stop();
        hide();
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) {
            // Back/forward cache: the old page returns as it was, so it is not announced again.
            try { window.sessionStorage.removeItem(ARRIVAL_KEY); } catch (error) { /* ignore */ }
            hide();
        }
    });
    announceArrival();
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
            || link.target === '_blank' || link.hasAttribute('download') || link.hasAttribute('data-no-loading')) return;
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin || url.protocol === 'mailto:' || url.protocol === 'tel:') return;
        // Files and data answers (exports, backups, API calls) never replace the page, so they get no loader.
        if (/\/(api|export)(\/|$)/.test(url.pathname)) return;
        if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash !== window.location.hash) return;
        if (url.href === window.location.href) return;
        show(url.href);
        // A script that handles the click after this listener cancels the navigation: then there is nothing to wait for.
        window.setTimeout(() => {
            if (event.defaultPrevented) hide();
        }, 0);
    });
    document.addEventListener('submit', event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        show('');
        const button = event.submitter || form.querySelector('button[type="submit"], button:not([type])');
        if (button) {
            // The button keeps its text and its width; a small ring is drawn over the hidden text (loading.css).
            button.style.minWidth = button.offsetWidth + 'px';
            button.style.setProperty('--spinner-color', window.getComputedStyle(button).color);
            button.classList.add('is-submitting');
            button.setAttribute('aria-busy', 'true');
            button.dataset.loadingSubmit = '1';
            // A button that carries a name/value (Show, Hide, Delete) must stay enabled or the browser leaves its value out of the request.
            if (!button.name) button.disabled = true;
        }
        window.setTimeout(() => {
            if (event.defaultPrevented) hide();
        }, 0);
    });
})();
