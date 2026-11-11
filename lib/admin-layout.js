import { escapeHtml } from './html.js';
import { brand, navigation } from './admin-ui.js';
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
    <link href="/css/admin-calm.css" rel="stylesheet">`;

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
                if (event.key === 'Escape') setOpen(false);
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
