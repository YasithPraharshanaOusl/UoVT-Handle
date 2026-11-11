// Home page notices. The page holds no data: this script asks GET /api/announcements and fills the banner.
// Text goes in with textContent (never as HTML). If the API is down or answers nothing, the banner stays hidden.
(function showPublicAnnouncements() {
    const banner = document.getElementById('publicAnnouncements');
    if (!banner || !window.fetch) return;
    const SEVERITIES = ['info', 'success', 'warning', 'critical'];
    fetch('/api/announcements', { headers: { Accept: 'application/json' } })
        .then(response => (response.ok ? response.json() : []))
        .then(items => {
            if (!Array.isArray(items) || !items.length) return;
            for (const item of items.slice(0, 3)) {
                const article = document.createElement('article');
                article.className = 'public-announcement public-announcement-' + (SEVERITIES.includes(item.severity) ? item.severity : 'info');
                const title = document.createElement('strong');
                title.textContent = String(item.title || '');
                const message = document.createElement('p');
                message.textContent = String(item.message || '');
                article.append(title, message);
                banner.appendChild(article);
            }
            banner.hidden = false;
        })
        .catch(() => {});
})();
