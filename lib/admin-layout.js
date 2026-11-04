import { escapeHtml } from './html.js';
import { getUiConfig } from './ui-config.js';

// The menu shown at the top of every admin page. To add a page, add one line here.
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

// Top bar: brand, page menu, "view site" and logout. `active` is the id of the current page.
export function adminTopbar(active) {
    const { shortName, mark, adminLabel } = getUiConfig();
    const links = ADMIN_LINKS.map(link =>
        `<a href="${link.href}"${link.id === active ? ' class="active" aria-current="page"' : ''}>${escapeHtml(link.label)}</a>`).join('');
    return `
    <header class="admin-topbar">
        <div class="admin-topbar-inner">
            <a class="admin-brand" href="/admin/dashboard"><span class="admin-brand-mark" aria-hidden="true">${escapeHtml(mark)}</span><span>${escapeHtml(shortName)} <small>${escapeHtml(adminLabel)}</small></span></a>
            <nav class="admin-topnav" aria-label="Admin pages">${links}</nav>
            <div class="admin-topbar-actions">
                <a class="admin-view-site" href="/" target="_blank" rel="noopener">View site</a>
                <form action="/admin/logout" method="POST"><button class="admin-logout-button" type="submit">Log out</button></form>
            </div>
        </div>
    </header>`;
}
