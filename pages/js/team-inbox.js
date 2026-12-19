// Inbox: refreshes the list in place (no full page reload, so scroll position and typing are kept).
// Every 20 s while visible, 60 s when the tab is hidden. The tab title shows how many chats wait for staff.
(() => {
    const list = document.getElementById('inboxList');
    if (!list) return;
    const baseTitle = document.title.replace(/^\(\d+\)\s*/, '');
    let busy = false;
    function showCount() {
        const n = Number(list.dataset.count) || 0;
        document.title = (n ? `(${n}) ` : '') + baseTitle;
    }
    async function refresh() {
        if (busy) return;
        busy = true;
        try {
            const response = await fetch(location.pathname + location.search, { credentials: 'same-origin', headers: { Accept: 'text/html' } });
            if (response.redirected && response.url.includes('/login')) { location.href = response.url; return; }
            if (!response.ok) return;
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            const fresh = doc.getElementById('inboxList');
            if (!fresh) return;
            const before = Number(list.dataset.count) || 0;
            list.innerHTML = fresh.innerHTML;
            list.dataset.count = fresh.dataset.count || '0';
            list.dataset.visibleCount = fresh.dataset.visibleCount || '0';
            const visibleCount = Number(list.dataset.visibleCount) || 0;
            const overview = document.querySelector('.team-inbox-overview');
            if (overview) {
                const number = overview.querySelector('strong');
                const label = overview.querySelector('small');
                const noun = visibleCount === 1 ? 'conversation' : 'conversations';
                if (number) number.textContent = String(visibleCount);
                if (label) label.textContent = `${noun} shown`;
                overview.setAttribute('aria-label', `${visibleCount} ${noun} shown`);
            }
            if (window.teamRefreshTimes) window.teamRefreshTimes(list);
            showCount();
            if (Number(list.dataset.count) > before) list.classList.add('flash-new'), setTimeout(() => list.classList.remove('flash-new'), 1500);
        } catch { /* try again next time */ } finally { busy = false; }
    }
    function schedule() { setTimeout(async () => { if (!document.hidden) await refresh(); schedule(); }, document.hidden ? 60000 : 20000); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    showCount();
    schedule();
})();
