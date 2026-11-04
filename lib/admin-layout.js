import { escapeHtml } from './html.js';
import { getUiConfig } from './ui-config.js';

// The menu shown in the admin sidebar. To add a page, add one line here.
const ADMIN_LINKS = [
    { id: 'dashboard', href: '/admin/dashboard', label: 'Overview' },
    { id: 'users', href: '/admin/users', label: 'Students' },
    { id: 'sessions', href: '/admin/sessions', label: 'Active sessions' },
    { id: 'submit', href: '/admin/submit', label: 'Add resource' },
    { id: 'settings', href: '/admin/settings', label: 'Universities & links' },
    { id: 'site', href: '/admin/site', label: 'Site pages' },
    { id: 'translator', href: '/admin/translator', label: 'Translator' },
    { id: 'support', href: '/admin/support', label: 'Support bot' }
];

// <head> lines shared by every admin page.
export const adminHead = (title) => `
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <title>${escapeHtml(title)} - ${escapeHtml(getUiConfig().adminLabel)}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/admin.css" rel="stylesheet">
    <link href="/css/admin-polish.css" rel="stylesheet">`;

// Top bar, responsive sidebar, "view site" and logout. `active` is the id of the current page.
export function adminTopbar(active) {
    const { shortName, mark, adminLabel } = getUiConfig();
    const links = ADMIN_LINKS.map(link =>
        `<a href="${link.href}"${link.id === active ? ' class="active" aria-current="page"' : ''}>${escapeHtml(link.label)}</a>`).join('');
    return `
    <header class="admin-topbar">
        <div class="admin-topbar-inner">
            <button class="admin-sidebar-toggle" type="button" aria-controls="admin-sidebar" aria-expanded="false">
                <span class="admin-sidebar-toggle-icon" aria-hidden="true"><span></span><span></span><span></span></span>
                <span class="admin-sidebar-toggle-label">Menu</span>
            </button>
            <a class="admin-brand" href="/admin/dashboard"><span class="admin-brand-mark" aria-hidden="true">${escapeHtml(mark)}</span><span>${escapeHtml(shortName)} <small>${escapeHtml(adminLabel)}</small></span></a>
            <div class="admin-topbar-actions">
                <a class="admin-view-site" href="/" target="_blank" rel="noopener">View site</a>
                <form action="/admin/logout" method="POST"><button class="admin-logout-button" type="submit">Log out</button></form>
            </div>
        </div>
    </header>
    <div class="dev-main">
    <div class="admin-sidebar-backdrop" data-admin-sidebar-close></div>
    <aside class="admin-sidebar" id="admin-sidebar" aria-label="Admin pages">
        <div class="admin-sidebar-header">
            <span>Admin navigation</span>
            <button class="admin-sidebar-close" type="button" aria-label="Close menu" data-admin-sidebar-close>&times;</button>
        </div>
        <nav class="admin-sidebar-nav">${links}</nav>
    </aside>
    
    <main class="admin-container">
        ${body}
    </main>
    </div>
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
        })();
    </script>`;
}
