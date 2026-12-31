import { ICONS } from './category-icons.js';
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
    { id: 'representatives', group: 'people', href: '/team/admin/representatives', label: 'Representatives', icon: 'badge' },
    { id: 'lecturers', group: 'people', href: '/team/admin/lecturers', label: 'Lecturers', icon: 'cap' },
    { id: 'translators', group: 'people', href: '/team/admin/translators', label: 'Translators', icon: 'languages' },
    { id: 'staff', group: 'people', href: '/team/admin/support-staff', label: 'Support team', icon: 'users' },
    { id: 'managers', group: 'people', href: '/team/admin/managers', label: 'Management accounts', icon: 'badge' },
    { id: 'moderator-escalations', group: 'people', href: '/team/admin/moderator-escalations', label: 'Moderator escalations', icon: 'inbox' },
    { id: 'submit', group: 'content', href: '/team/resource-studio', label: 'Resource Studio', icon: 'folder' },
    { id: 'organization', group: 'content', href: '/team/admin/organization', label: 'Organisation', icon: 'building' },
    { id: 'categories', group: 'content', href: '/team/admin/categories', label: 'Document categories', icon: 'folder' },
    { id: 'links', group: 'content', href: '/team/admin/links', label: 'Resource links', icon: 'link' },
    { id: 'site', group: 'content', href: '/team/admin/site', label: 'Site pages', icon: 'globe' },
    { id: 'special-days', group: 'content', href: '/team/admin/special-days', label: 'Special-day effects', icon: 'globe' },
    { id: 'translator', group: 'content', href: '/team/admin/translations', label: 'Translations', icon: 'languages' },
    { id: 'translation-review', group: 'content', href: '/team/admin/translation-review', label: 'Translation review', icon: 'check' },
    { id: 'team-chat', group: 'communication', href: '/team/admin/chat', label: 'Team Chat', icon: 'message' },
    { id: 'announcements', group: 'communication', href: '/team/admin/announcements', label: 'Announcements', icon: 'megaphone' },
    { id: 'chatcontrol', group: 'communication', href: '/team/admin/chat-control', label: 'Support chat', icon: 'sliders' },
    { id: 'support', group: 'communication', href: '/team/admin/handoffs', label: 'Support requests', icon: 'lifebuoy' },
    { id: 'system', group: 'system', href: '/team/admin/system', label: 'System pause', icon: 'sliders' },
    { id: 'storage', group: 'system', href: '/team/admin/storage', label: 'Data & storage', icon: 'database' },
    { id: 'sessions', group: 'system', href: '/team/admin/sessions', label: 'Active sessions', icon: 'activity' },
    { id: 'audit', group: 'system', href: '/team/admin/audit', label: 'Audit log', icon: 'history' },
    { id: 'trash', group: 'system', href: '/team/admin/trash', label: 'Recycle bin', icon: 'trash' },
    { id: 'account', group: 'system', href: '/team/admin/account', label: 'My sign-in', icon: 'key' }
];



export function icon(name, size = 18) {
    const paths = ICONS[name] || ICONS.activity;
    return `<svg class="admin-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

function navLink(link, active) {
    const badge = link.id === 'support'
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
