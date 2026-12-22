import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

const ICONS = {
    dashboard: '<path d="M4 4h6.5v7H4zM13.5 4H20v4.5h-6.5zM13.5 12H20v8h-6.5zM4 14.5h6.5V20H4z"/>',
    staff: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14.4c1.8.8 3 2.7 3 5.6"/>',
    representatives: '<path d="m3 9 9-5 9 5-9 5z"/><path d="M7 11.5V16c0 1.4 2.2 3 5 3s5-1.6 5-3v-4.5M21 9v5"/>',
    permissions: '<path d="M12 3 5 6v5c0 4.4 2.8 8.2 7 10 4.2-1.8 7-5.6 7-10V6z"/><path d="m9 12 2.2 2.2L15 10"/>',
    message: '<path d="M21 11.5a8.38 8.38 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5a8.5 8.5 0 0 1 18 0Z"/>',
    activity: '<path d="M3.5 12h4l2.5-6 4 12 2.5-6h4"/>',
    account: '<circle cx="12" cy="9" r="3.6"/><path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5"/>'
};

export function managementIcon(name, size = 18) {
    const path = ICONS[name] || '';
    return `<svg class="mw-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
}

const LINKS = [
    { id: 'dashboard', href: '/team/management/dashboard', label: 'Overview', icon: 'dashboard', group: 'Operations' },
    { id: 'staff', href: '/team/management/staff', label: 'Support team', icon: 'staff', group: 'Operations' },
    { id: 'representatives', href: '/team/management/representatives', label: 'Representatives', icon: 'representatives', group: 'Operations' },
    { id: 'lecturer-resources', href: '/team/management/lecturer-resources', label: 'Lecturer resources', icon: 'representatives', group: 'Operations' },
    { id: 'moderators', href: '/team/management/moderators', label: 'Moderators', icon: 'staff', group: 'Operations' },
    { id: 'support-room', href: '/team/management/support-room', label: 'Support team chat', icon: 'message', group: 'Operations' },
    { id: 'escalations', href: '/team/management/escalations', label: 'Escalations', icon: 'activity', group: 'Operations' },
    { id: 'permissions', href: '/team/management/permissions', label: 'Roles & permissions', icon: 'permissions', group: 'Governance' },
    { id: 'activity', href: '/team/management/activity', label: 'Activity log', icon: 'activity', group: 'Governance' },
    { id: 'account', href: '/team/management/account', label: 'My account', icon: 'account', group: 'Account' }
];

const NAV_GROUPS = ['Operations', 'Governance', 'Account'];

export function managementHead(title) {
    return `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(pageTitle(title, { space: 'management' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet">
<link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/admin-a11y.css" rel="stylesheet">
<link href="/css/admin-calm.css" rel="stylesheet"><link href="/css/admin-modern.css" rel="stylesheet">
<link href="/css/management.css" rel="stylesheet"><link href="/css/management-workspace.css" rel="stylesheet">
<link href="/css/management-shell.css" rel="stylesheet">
<script src="/js/management-shell.js" defer></script><link href="/css/support-group.css" rel="stylesheet"><script src="/js/support-group.js" defer></script>`;
}

/**
 * Shared content frame for every authenticated Management Workspace page.
 * Keep page-specific content inside this wrapper so width, alignment and
 * vertical rhythm are controlled in one stylesheet.
 */
export function managementPage(content, { id = '', variant = '', className = '' } = {}) {
    const classes = ['mgmt-page', variant ? `mgmt-page--${variant}` : '', className].filter(Boolean).join(' ');
    const idAttribute = id ? ` id="${escapeHtml(id)}"` : '';
    return `<div${idAttribute} class="${escapeHtml(classes)}">${content}</div>`;
}

export function managementTopbar(active, manager, csrfToken = '') {
    const navigation = NAV_GROUPS.map(group => {
        const links = LINKS.filter(link => link.group === group).map(link => {
            const current = link.id === active;
            return `<a class="mw-nav-link${current ? ' is-active' : ''}" href="${link.href}"${current ? ' aria-current="page"' : ''}><span class="mw-nav-icon">${managementIcon(link.icon)}</span><span>${link.label}</span>${link.id === 'support-room' ? '<span class="sg-nav-count" data-support-group-url="/team/management/support-room" hidden></span>' : ''}</a>`;
        }).join('');
        return `<div class="mw-nav-group"><div class="mw-nav-caption">${group}</div>${links}</div>`;
    }).join('');

    const name = String(manager?.name || manager?.username || 'Manager');
    const avatar = name.trim().slice(0, 1).toUpperCase() || 'M';
    const adminLink = manager?.isAdmin ? '<a class="mw-admin-link" href="/team/admin/dashboard">Return to Admin</a>' : '';
    const logout = manager?.isAdmin
        ? ''
        : `<form method="POST" action="/team/management/logout"><button class="mw-logout-link" type="submit">Log out</button></form>`;

    return `<a class="mw-skip" href="#management-main">Skip to main content</a>
<div id="management-workspace" data-csrf-token="${escapeHtml(csrfToken)}" data-user="${escapeHtml(manager?.username || '')}">
    <header class="mw-topbar">
        <button class="mw-menu-toggle" type="button" aria-controls="mw-sidebar" aria-expanded="false" aria-label="Open navigation"><span></span><span></span><span></span></button>
        <a class="mw-brand" href="/team/management/dashboard" aria-label="ULLMS Management Workspace home"><span class="mw-brand-mark" aria-hidden="true">U</span><span>ULLMS<small>Management workspace</small></span></a>
        <div class="mw-top-actions">
            ${adminLink}
            <span class="mw-user-chip"><span class="mw-avatar" aria-hidden="true">${escapeHtml(avatar)}</span><span class="mw-user-copy">${escapeHtml(name)}<small>${manager?.isAdmin ? 'Administrator access' : 'System Manager'}</small></span></span>
            ${logout}
        </div>
    </header>
    <div class="mw-backdrop" data-mw-close></div>
    <aside class="mw-sidebar" id="mw-sidebar" aria-label="Management navigation">
        <div class="mw-sidebar-heading"><span>Workspace navigation</span><button type="button" data-mw-close aria-label="Close navigation">×</button></div>
        <nav class="mw-nav" aria-label="Management pages">${navigation}</nav>
        <div class="mw-sidebar-foot"><span class="mw-status-dot" aria-hidden="true"></span><span>Management workspace</span></div>
    </aside>
    <main id="management-main" class="mw-main" tabindex="-1">`;
}

export function managementEnd() {
    return '</main></div>';
}

export function managementErrorPage(message = 'The Management Workspace is temporarily unavailable.') {
    const body = managementPage(`<section class="mw-content-card"><h1>Workspace unavailable</h1><p>${escapeHtml(message)}</p><a class="admin-secondary-button" href="/team/management/login">Return to sign in</a></section>`);
    return `<!doctype html><html lang="en"><head>${managementHead('Workspace unavailable')}</head><body>${managementTopbar('', { name: 'Management', username: '', isAdmin: false }, '')}${body}${managementEnd()}</body></html>`;
}
