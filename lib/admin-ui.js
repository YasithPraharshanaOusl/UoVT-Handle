import { escapeHtml } from './html.js';
import { getUiConfig } from './ui-config.js';

export const ADMIN_GROUPS = [
    { id: 'overview', label: 'Overview' },
    { id: 'people', label: 'People' },
    { id: 'content', label: 'Content' },
    { id: 'communication', label: 'Communication' },
    { id: 'system', label: 'System' }
];

export const ADMIN_LINKS = [
    { id: 'dashboard', group: 'overview', href: '/team/admin/dashboard', label: 'Overview', icon: 'dashboard' },
    { id: 'users', group: 'people', href: '/team/admin/users', label: 'Students', icon: 'users' },
    { id: 'representatives', group: 'people', href: '/team/admin/representatives', label: 'Representatives', icon: 'users' },
    { id: 'submit', group: 'content', href: '/team/admin/submit', label: 'Add resource', icon: 'plus' },
    { id: 'settings', group: 'content', href: '/team/admin/settings', label: 'Universities & links', icon: 'sliders' },
    { id: 'site', group: 'content', href: '/team/admin/site', label: 'Site pages', icon: 'globe' },
    { id: 'translator', group: 'content', href: '/team/admin/translator', label: 'Translator', icon: 'languages' },
    { id: 'collaboration', group: 'communication', href: '/team/admin/collaboration', label: 'Developer messages', icon: 'message' },
    { id: 'chatcontrol', group: 'communication', href: '/team/admin/chat-control', label: 'Support chat', icon: 'message' },
    { id: 'support', group: 'communication', href: '/team/support/handoffs', label: 'Support requests', icon: 'message' },
    { id: 'storage', group: 'system', href: '/team/admin/storage', label: 'Data & storage', icon: 'database' },
    { id: 'sessions', group: 'system', href: '/team/admin/sessions', label: 'Active sessions', icon: 'activity' },
    { id: 'account', group: 'system', href: '/team/admin/account', label: 'My sign-in', icon: 'sliders' }
];

const ICONS = {
    dashboard: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="5" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="5" x="3" y="16" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
    languages: '<path d="m5 8 4 8M3 16l4-8 4 8M4 13h6M13 5h8M17 5c0 6-2 10-6 13M14 12h6"/>',
    message: '<path d="M21 11.5a8.38 8.38 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'
};

export function icon(name, size = 18) {
    const paths = ICONS[name] || ICONS.activity;
    return `<svg class="admin-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

function navLink(link, active) {
    const badge = ['collaboration', 'support'].includes(link.id)
        ? `<b class="admin-nav-count" data-nav-badge="${link.id}" aria-label="New ${link.label}" hidden></b>`
        : '';
    return `<a href="${link.href}"${link.id === active ? ' class="active" aria-current="page"' : ''}>${icon(link.icon, 18)}<span>${escapeHtml(link.label)}</span>${badge}</a>`;
}

// Links in five calm groups. The Overview stands alone, so it has no label of its own.
export function navigation(active) {
    return ADMIN_GROUPS.map(group => {
        const links = ADMIN_LINKS.filter(link => link.group === group.id).map(link => navLink(link, active)).join('');
        const label = group.id === 'overview' ? '' : `<p class="admin-nav-label">${escapeHtml(group.label)}</p>`;
        return `<div class="admin-nav-group" data-nav-group="${group.id}">${label}${links}</div>`;
    }).join('');
}

export function brand() {
    const { shortName, mark, adminLabel } = getUiConfig();
    return `<span class="admin-brand-mark" aria-hidden="true">${escapeHtml(mark)}</span><span>${escapeHtml(shortName)} <small>${escapeHtml(adminLabel)}</small></span>`;
}
