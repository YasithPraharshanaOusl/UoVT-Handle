(function initializeLoadingFeedback() {
    const body = document.body;
    const screen = document.getElementById('app-loading-screen');
    let safetyTimer;
    const restoreButtons = () => {
        document.querySelectorAll('button[data-loading-label]').forEach(button => {
            button.disabled = false;
            button.textContent = button.dataset.loadingLabel;
            delete button.dataset.loadingLabel;
        });
    };
    const hide = () => {
        window.clearTimeout(safetyTimer);
        body.classList.remove('is-loading');
        if (screen) screen.classList.add('is-hidden');
        restoreButtons();
    };
    const show = () => {
        window.clearTimeout(safetyTimer);
        body.classList.add('is-loading');
        if (screen) screen.classList.remove('is-hidden');
        safetyTimer = window.setTimeout(hide, 8000);
    };
    window.addEventListener('DOMContentLoaded', () => window.requestAnimationFrame(hide), { once: true });
    window.addEventListener('load', hide, { once: true });
    window.addEventListener('pageshow', event => {
        if (event.persisted) hide();
    });
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
            || link.target === '_blank' || link.hasAttribute('download')) return;
        const url = new URL(link.href, window.location.href);
        if (url.origin !== window.location.origin || url.protocol === 'mailto:' || url.protocol === 'tel:') return;
        if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash !== window.location.hash) return;
        if (url.href !== window.location.href) show();
    });
    document.addEventListener('submit', event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        show();
        const button = form.querySelector('button[type="submit"], button:not([type])');
        if (button) {
            button.disabled = true;
            button.dataset.loadingLabel = button.textContent;
            button.textContent = 'Loading…';
        }
        window.setTimeout(() => {
            if (event.defaultPrevented) hide();
        }, 0);
    });
})();
