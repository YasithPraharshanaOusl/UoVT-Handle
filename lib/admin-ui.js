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
    { id: 'submit', group: 'content', href: '/team/admin/submit', label: 'Add resource', icon: 'plus' },
    { id: 'organization', group: 'content', href: '/team/admin/organization', label: 'Organisation', icon: 'building' },
    { id: 'categories', group: 'content', href: '/team/admin/categories', label: 'Document categories', icon: 'folder' },
    { id: 'links', group: 'content', href: '/team/admin/links', label: 'Resource links', icon: 'link' },
    { id: 'site', group: 'content', href: '/team/admin/site', label: 'Site pages', icon: 'globe' },
    { id: 'special-days', group: 'content', href: '/team/admin/special-days', label: 'Special-day effects', icon: 'globe' },
    { id: 'translator', group: 'content', href: '/team/translator/admin', label: 'Translation workspace', icon: 'languages' },
    { id: 'translation-review', group: 'content', href: '/team/admin/translation-review', label: 'Translation review', icon: 'check' },
    { id: 'announcements', group: 'communication', href: '/team/admin/announcements', label: 'Announcements', icon: 'megaphone' },
    { id: 'collaboration', group: 'communication', href: '/team/admin/collaboration', label: 'Developer messages', icon: 'message' },
    { id: 'support-room', group: 'communication', href: '/team/support/room', label: 'Support team chat', icon: 'message' },
    { id: 'chatcontrol', group: 'communication', href: '/team/admin/chat-control', label: 'Support chat', icon: 'sliders' },
    { id: 'support', group: 'communication', href: '/team/admin/handoffs', label: 'Support requests', icon: 'lifebuoy' },
    { id: 'system', group: 'system', href: '/team/admin/system', label: 'System pause', icon: 'sliders' },
    { id: 'storage', group: 'system', href: '/team/admin/storage', label: 'Data & storage', icon: 'database' },
    { id: 'sessions', group: 'system', href: '/team/admin/sessions', label: 'Active sessions', icon: 'activity' },
    { id: 'audit', group: 'system', href: '/team/admin/audit', label: 'Audit log', icon: 'history' },
    { id: 'trash', group: 'system', href: '/team/admin/trash', label: 'Recycle bin', icon: 'trash' },
    { id: 'account', group: 'system', href: '/team/admin/account', label: 'My sign-in', icon: 'key' }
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
    building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M9 13.5h.01M15 13.5h.01"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    badge: '<rect width="18" height="14" x="3" y="5" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 17c.5-1.5 1.7-2 3-2s2.5.5 3 2M15 10h3M15 13h3"/>',
    lifebuoy: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3ZM11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5ZM2 17l10 5 10-5M2 12l10 5 10-5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.16 3.19M1 1l22 22"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'
};

export function icon(name, size = 18) {
    const paths = ICONS[name] || ICONS.activity;
    return `<svg class="admin-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

function navLink(link, active) {
    const badge = ['collaboration', 'support'].includes(link.id)
        ? `<b class="admin-nav-count" data-nav-badge="${link.id}" aria-label="New ${link.label}" hidden></b>`
        : link.id === 'support-room' ? '<span class="sg-nav-count" data-support-group-url="/team/support/room" hidden></span>' : '';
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
