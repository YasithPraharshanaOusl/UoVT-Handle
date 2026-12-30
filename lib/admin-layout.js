import { escapeHtml } from './html.js';
import { brand, navigation, icon } from './admin-ui.js';
import { getUiConfig, pageTitle } from './ui-config.js';

// <head> lines shared by every admin page.
export const adminHead = (title) => `
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <title>${escapeHtml(pageTitle(title, { space: 'admin' }))}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/admin.css" rel="stylesheet">
    <link href="/css/admin-polish.css" rel="stylesheet">
    <link href="/css/admin-a11y.css" rel="stylesheet">
    <link href="/css/admin-calm.css" rel="stylesheet">
    <link href="/css/admin-priority.css" rel="stylesheet">
    <link href="/css/admin-modern.css" rel="stylesheet">
    <script src="/js/admin-shell.js" defer></script>
    <script type="module" src="/js/admin-priority.js"></script>`;

// Top bar, responsive sidebar, "view site" and logout. `active` is the id of the current page.
export function adminTopbar(active) {
    return `
    <a class="admin-skip-link" href="#admin-main">Skip to main content</a>
    <header class="admin-topbar">
        <div class="admin-topbar-inner">
            <button class="admin-sidebar-toggle" type="button" aria-controls="admin-sidebar" aria-expanded="false">
                <span class="admin-sidebar-toggle-icon" aria-hidden="true"><span></span><span></span><span></span></span>
                <span class="admin-sidebar-toggle-label">Menu</span>
            </button>
            <a class="admin-brand" href="/team/admin/dashboard">${brand()}</a>
            <div class="admin-topbar-actions">
                <a class="admin-view-site" href="/" target="_blank" rel="noopener">View site</a>
                <div class="am-bell" data-bell>
                    <button class="am-bell-button" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="am-bell-panel" aria-label="Notifications" data-bell-toggle>
                        ${icon('bell', 20)}<b class="am-bell-count" data-bell-count hidden>0</b>
                    </button>
                    <section class="am-bell-panel" id="am-bell-panel" role="dialog" aria-label="Notifications" hidden data-bell-panel>
                        <header class="am-bell-head"><h2>Notifications</h2><button type="button" class="am-link-button" data-bell-read hidden>Mark all read</button></header>
                        <div class="am-bell-body" data-bell-body aria-live="polite"><p class="am-bell-empty">Loading…</p></div>
                        <footer class="am-bell-foot"><a href="/team/admin/announcements">Announcements</a></footer>
                    </section>
                </div>
                <form action="/team/admin/logout" method="POST"><button class="admin-logout-button" type="submit">Log out</button></form>
            </div>
        </div>
    </header>
    <div class="admin-sidebar-backdrop" data-admin-sidebar-close></div>
    <aside class="admin-sidebar" id="admin-sidebar" aria-label="Admin pages">
        <div class="admin-sidebar-header">
            <span>Admin navigation</span>
            <button class="admin-sidebar-close" type="button" aria-label="Close menu" data-admin-sidebar-close>&times;</button>
        </div>
        <div class="admin-find" hidden>
            <label><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input type="search" aria-label="Find an admin page" placeholder="Find a page…" autocomplete="off"></label>
            <p role="status" hidden></p>
        </div>
        <nav class="admin-sidebar-nav" aria-label="Admin sections">${navigation(active)}</nav>
    </aside>
    <script>
        (() => {
            const toggle = document.querySelector('.admin-sidebar-toggle');
            const sidebar = document.getElementById('admin-sidebar');
            const closeButtons = document.querySelectorAll('[data-admin-sidebar-close]');
            if (!toggle || !sidebar) return;
            const setOpen = (open) => {
                document.body.classList.toggle('admin-sidebar-open', open);
                toggle.setAttribute('aria-expanded', String(open));
                if (open) sidebar.querySelector('a')?.focus();
            };
            toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('admin-sidebar-open')));
            closeButtons.forEach(button => button.addEventListener('click', () => setOpen(false)));
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !event.defaultPrevented && document.body.classList.contains('admin-sidebar-open')) { setOpen(false); toggle.focus(); }
            });
            const countElements = {
                collaboration: sidebar.querySelector('[data-nav-badge="collaboration"]'),
                support: sidebar.querySelector('[data-nav-badge="support"]')
            };
            const refreshCounts = async () => {
                if (document.hidden) return;
                try {
                    const response = await fetch('/team/admin/api/navigation-counts', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
                    if (!response.ok) return;
                    const counts = await response.json();
                    Object.entries(countElements).forEach(([key, element]) => {
                        if (!element) return;
                        if (!Number.isSafeInteger(counts[key]) || counts[key] < 0) return;
                        const count = counts[key];
                        element.textContent = count > 99 ? '99+' : String(count);
                        element.setAttribute('aria-label', count + ' new ' + (key === 'support' ? 'support requests' : 'messages'));
                        element.hidden = count === 0;
                    });
                } catch {
                    // Counts refresh again on the next interval.
                }
            };
            refreshCounts();
            window.setInterval(refreshCounts, 30000);
        })();
    </script>`;
}

// The error state of an admin page: the same shell, one calm card with a plain sentence, Try again, a way back and the
// reference number (the X-Request-Id), so a screenshot leads straight to one log line. Nothing from the error itself is printed.
export function adminErrorPage({ active = 'dashboard', requestId = '', message = 'This page could not be loaded. Please try again in a moment.' } = {}) {
    const id = /^[A-Za-z0-9._-]{4,64}$/.test(String(requestId)) ? String(requestId) : '';
    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Something went wrong')}
</head>
<body>
    ${adminTopbar(active)}
    <main id="admin-main" tabindex="-1" class="admin-container admin-error-state">
        <h1>This page did not load</h1>
        <p class="admin-error-message" role="alert">${escapeHtml(String(message).slice(0, 300))}</p>
        <p class="admin-error-calm">Nothing you did caused this, and nothing was lost.</p>
        <div class="admin-error-actions">
            <button class="admin-button" type="button" data-admin-retry>Try again</button>
            <a class="admin-secondary-button" href="/team/admin/dashboard">Back to Overview</a>
        </div>
        ${id ? `<small class="admin-error-reference">Reference: ${escapeHtml(id)}</small>` : ''}
    </main>
    <script>document.querySelector('[data-admin-retry]')?.addEventListener('click', () => location.reload());</script>
</body>
</html>`;
}
