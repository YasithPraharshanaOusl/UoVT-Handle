// Shared helpers for every /team/support page (no dependencies).
// 1) data-confirm on a form asks before submitting  2) forms can't be double-submitted
// 3) success messages fade out  4) "5 min" style times stay fresh without a reload.
(() => {
    document.addEventListener('submit', event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return;
        const question = form.dataset.confirm;
        if (question && !window.confirm(question)) { event.preventDefault(); return; }
        if (form.dataset.noLock !== undefined || form.id === 'replyForm') return;
        const button = event.submitter || form.querySelector('button[type=submit]');
        if (button && !button.name) setTimeout(() => { button.disabled = true; }, 0);
    });
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
        const input = document.getElementById(button.dataset.passwordToggle);
        if (!input) return;
        button.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.textContent = show ? 'Hide' : 'Show';
            button.setAttribute('aria-pressed', String(show));
            button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        });
    });

    // Back/forward cache can restore a locked button; unlock it.
    window.addEventListener('pageshow', () => document.querySelectorAll('button[type=submit]:disabled').forEach(b => { if (!b.closest('#replyForm')) b.disabled = false; }));

    // A non-HttpOnly expiry marker lets the page warn before the server-side staff session ends.
    // The marker is only presentation; the server session remains the authority.
    const expiresAt = Number(document.body?.dataset.supportSessionExpires) || 0;
    const expiryNotice = document.getElementById('teamSessionWarning');
    function checkSessionExpiry() {
        if (!expiresAt) return;
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) {
            window.location.replace('/team/support/login?expired=1');
            return;
        }
        if (remaining <= 5 * 60 * 1000 && expiryNotice) {
            const minutes = Math.max(1, Math.ceil(remaining / 60000));
            expiryNotice.hidden = false;
            expiryNotice.textContent = `Your support session expires in about ${minutes} minute${minutes === 1 ? '' : 's'}. Save your work and sign in again before it ends.`;
        }
    }
    checkSessionExpiry();
    if (expiresAt) setInterval(checkSessionExpiry, 15000);

    const flash = document.querySelector('.admin-alert.success');
    if (flash) setTimeout(() => { flash.style.transition = 'opacity .4s'; flash.style.opacity = '0'; setTimeout(() => flash.remove(), 450); }, 5000);

    function label(iso) {
        const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
        if (s < 60) return 'just now';
        if (s < 3600) return Math.floor(s / 60) + ' min';
        if (s < 86400) return Math.floor(s / 3600) + ' h';
        return Math.floor(s / 86400) + ' d';
    }
    window.teamRefreshTimes = (root = document) => root.querySelectorAll('time[data-at]').forEach(node => {
        if (!node.dataset.at) return;
        if (node.classList.contains('team-local-time')) {
            const date = new Date(node.dataset.at);
            node.textContent = Number.isNaN(date.getTime())
                ? ''
                : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
        } else {
            node.textContent = label(node.dataset.at);
        }
    });
    window.teamRefreshTimes();
    setInterval(() => { if (!document.hidden) window.teamRefreshTimes(); }, 30000);
})();
