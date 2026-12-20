import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

const LINKS = [
    ['dashboard', '/team/management/dashboard', 'Overview', '◫'],
    ['staff', '/team/management/staff', 'Support team', '♙'],
    ['representatives', '/team/management/representatives', 'Representatives', '♧'],
    ['permissions', '/team/management/permissions', 'Roles & permissions', '⚿'],
    ['activity', '/team/management/activity', 'Activity log', '◷'],
    ['account', '/team/management/account', 'My account', '◎']
];

export function managementHead(title) {
    return `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(pageTitle(title, { space: 'management' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet">
<link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/admin-a11y.css" rel="stylesheet">
<link href="/css/admin-calm.css" rel="stylesheet"><link href="/css/admin-modern.css" rel="stylesheet">
<link href="/css/management.css" rel="stylesheet"><link href="/css/management-workspace.css" rel="stylesheet">
<script src="/js/management-shell.js" defer></script>`;
}

export function managementTopbar(active, manager, csrfToken = '') {
    const navigation = LINKS.map(([id, href, label, icon]) =>
        `<a class="mw-nav-link${id === active ? ' is-active' : ''}" href="${href}"${id === active ? ' aria-current="page"' : ''}><span class="mw-nav-icon" aria-hidden="true">${icon}</span><span>${label}</span></a>`
    ).join('');
    const token = csrfToken ? `<input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}">` : '';
    const adminLink = manager?.isAdmin ? '<a class="mw-admin-link" href="/team/admin/dashboard">Return to Admin</a>' : '';
    const logout = manager?.isAdmin
        ? '<a class="mw-logout-link" href="/team/admin/dashboard">Admin workspace</a>'
        : `<form method="POST" action="/team/management/logout">${token}<button class="mw-logout-link" type="submit">Log out</button></form>`;
    return `<a class="mw-skip" href="#management-main">Skip to main content</a>
<div id="management-workspace" data-csrf-token="${escapeHtml(csrfToken)}" data-user="${escapeHtml(manager?.username || '')}">
<header class="mw-topbar">
    <button class="mw-menu-toggle" type="button" aria-controls="mw-sidebar" aria-expanded="false" aria-label="Open navigation"><span></span><span></span><span></span></button>
    <a class="mw-brand" href="/team/management/dashboard"><span class="mw-brand-mark">U</span><span>ULLMS<small>MANAGEMENT WORKSPACE</small></span></a>
    <div class="mw-top-actions">${adminLink}<span class="mw-user-chip"><span class="mw-avatar">${escapeHtml((manager?.name || 'M').trim().slice(0,1).toUpperCase())}</span><span>${escapeHtml(manager?.name || 'Manager')}<small>${manager?.isAdmin ? 'Administrator access' : 'System Manager'}</small></span></span>${logout}</div>
</header>
<div class="mw-backdrop" data-mw-close></div>
<aside class="mw-sidebar" id="mw-sidebar" aria-label="Management navigation">
    <div class="mw-sidebar-heading"><span>WORKSPACE MENU</span><button type="button" data-mw-close aria-label="Close navigation">×</button></div>
    <nav class="mw-nav" aria-label="Management pages"><div class="mw-nav-caption">OPERATIONS</div>${navigation}</nav>
    <div class="mw-sidebar-foot"><span class="mw-status-dot"></span><span>Management workspace</span></div>
</aside>
<main id="management-main" class="mw-main" tabindex="-1">`;
}

export function managementEnd() {
    return '</main></div>';
}

export function managementErrorPage(message = 'The Management Workspace is temporarily unavailable.') {
    return `<!doctype html><html lang="en"><head>${managementHead('Workspace unavailable')}</head><body>${managementTopbar('', {name:'Management',username:'',isAdmin:false}, '')}<section class="mgmt-page"><h1>Workspace unavailable</h1><p>${escapeHtml(message)}</p><a class="admin-secondary-button" href="/team/management/login">Return to sign in</a></section>${managementEnd()}</body></html>`;
}
