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
    // Back/forward cache can restore a locked button; unlock it.
    window.addEventListener('pageshow', () => document.querySelectorAll('button[type=submit]:disabled').forEach(b => { if (!b.closest('#replyForm')) b.disabled = false; }));

    const flash = document.querySelector('.admin-alert.success');
    if (flash) setTimeout(() => { flash.style.transition = 'opacity .4s'; flash.style.opacity = '0'; setTimeout(() => flash.remove(), 450); }, 5000);

    function label(iso) {
        const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
        if (s < 60) return 'just now';
        if (s < 3600) return Math.floor(s / 60) + ' min';
        if (s < 86400) return Math.floor(s / 3600) + ' h';
        return Math.floor(s / 86400) + ' d';
    }
    window.teamRefreshTimes = (root = document) => root.querySelectorAll('time[data-at]').forEach(node => { if (node.dataset.at) node.textContent = label(node.dataset.at); });
    setInterval(() => { if (!document.hidden) window.teamRefreshTimes(); }, 30000);
})();
