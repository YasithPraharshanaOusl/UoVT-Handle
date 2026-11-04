(function initializeLoadingFeedback() {
    const body = document.body;
    const screen = document.getElementById('app-loading-screen');
    const hide = () => {
        body.classList.remove('is-loading');
        if (screen) screen.classList.add('is-hidden');
    };
    const show = () => {
        body.classList.add('is-loading');
        if (screen) screen.classList.remove('is-hidden');
    };
    window.addEventListener('DOMContentLoaded', () => window.requestAnimationFrame(hide), { once: true });
    window.addEventListener('load', hide, { once: true });
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
        const url = new URL(link.href, window.location.href);
        if (url.origin === window.location.origin && url.href !== window.location.href) show();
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
    });
})();
