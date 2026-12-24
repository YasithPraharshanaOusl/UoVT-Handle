import { escapeHtml } from '../../../lib/html.js';
import { pageTitle } from '../../../lib/ui-config.js';
import { buildRepresentativeUpdates, bellCountLabel } from '../../../lib/representative-updates.js';

const icon = {
    dashboard: '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="4" rx="2"/><rect x="13.5" y="9.5" width="7" height="11" rx="2"/><rect x="3.5" y="12.5" width="7" height="8" rx="2"/></svg>',
    send: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>',
    chat: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 18.5 3.8 21l4.1-1.3a9 9 0 1 0-2.9-1.2Z"/><path d="M8 10h8m-8 4h5"/></svg>'
};

const navItems = [
    { id: 'dashboard', label: 'Dashboard', href: '#dashboard' },
    { id: 'send', label: 'Add resources', href: '#send' },
    { id: 'chat', label: 'Team Chat', href: '/team/representative/chat' }
];

export default function RepresentativeLayout({
    children = '',
    rep = {},
    dashboard = {},
    submissions = [],
    messages = [],
    updatesReadAt = null,
    active = 'dashboard'
} = {}) {
    const name = typeof rep.name === 'string' && rep.name.trim() ? rep.name.trim() : 'Student representative';
    const department = typeof rep.department === 'string' && rep.department.trim() ? rep.department.trim() : 'Your department';
    const initials = name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    const departmentMark = department.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
    const degreeCourse = typeof rep.degreeCourse === 'string' ? rep.degreeCourse.trim() : '';
    const scopeName = degreeCourse ? `${department} · ${degreeCourse}` : department;
    if (rep.status !== 'approved') {
        return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex, nofollow"><title>${escapeHtml(pageTitle('Request access', { space: 'representative' }))}</title><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Nunito:wght@400;500;600;700;800;900&display=swap" rel="stylesheet"><link href="/css/global.css" rel="stylesheet"><link href="/css/representative.css" rel="stylesheet"><link href="/css/representative-auth.css" rel="stylesheet"></head><body class="rep-body"><a class="rep-skip" href="#rep-main">Skip to content</a><main id="rep-main" tabindex="-1" class="rep-content rep-access-content">${children}</main><script src="/js/representative.js" defer></script></body></html>`;
    }
    const item = id => navItems.find(entry => entry.id === id);
    const navigation = navItems.map(entry => `<a class="${entry.id === active ? 'active' : ''}" href="${entry.href}"${entry.id === 'chat' ? '' : ` data-view="${entry.id}"`}${entry.id === active ? ' aria-current="page"' : ''}>${icon[entry.id]}${entry.label}${entry.id === 'send' && dashboard.pending_count ? `<b>${dashboard.pending_count}</b>` : ''}${entry.id === 'chat' && dashboard.unread_count ? '<i aria-label="Unread message"></i>' : ''}</a>`).join('');
    const mobileNavigation = navItems.map(entry => `<a href="${entry.href}" class="${entry.id === active ? 'active' : ''}"${entry.id === 'chat' ? '' : ` data-view="${entry.id}"`}${entry.id === active ? ' aria-current="page"' : ''}>${icon[entry.id]}<span>${entry.id === 'send' ? 'Add' : entry.id === 'chat' ? 'Chat' : 'Dashboard'}</span></a>`).join('');
    const activeItem = item(active) || item('dashboard');
    // The bell: newest first, unread ones marked, and a "Mark all read" that is saved on the account (/api/representative/updates/read).
    const updates = buildRepresentativeUpdates({ submissions, messages, readAt: updatesReadAt, unreadMessages: dashboard.unread_count });
    const updateDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' });
    const updateIcons = { approved: ['mint', icon.dashboard], rejected: ['peach', icon.dashboard], message: ['peach', icon.chat] };
    const notificationItems = updates.items.map(update => {
        const [tone, glyph] = updateIcons[update.kind];
        const externalChat = update.view === 'chat';
        const target = update.view === 'send' ? ` data-send-open="mine" data-mine-start="${update.filter}"` : '';
        const viewAttribute = externalChat ? '' : ` data-view="${update.view}"`;
        return `<a class="rep-update${update.unread ? ' is-unread' : ''}" href="${externalChat ? '/team/representative/chat' : '#' + update.view}"${viewAttribute}${target}><span class="rep-notice-icon ${tone}">${glyph}</span><span class="rep-update-text"><strong>${escapeHtml(update.title)}</strong><small>${escapeHtml(update.detail)}</small><time datetime="${update.at}">${updateDate.format(new Date(update.at))}</time></span>${update.unread ? '<i class="rep-update-dot" aria-hidden="true"></i><span class="sr-only">Unread</span>' : ''}</a>`;
    }).join('');
    const bellLabel = updates.unreadCount ? `Notifications, ${updates.unreadCount} unread` : 'Notifications';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <title>${escapeHtml(pageTitle(item(active)?.label || 'Dashboard', { space: 'representative' }))}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Nunito:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link href="/css/global.css" rel="stylesheet"><link href="/css/representative.css" rel="stylesheet"><link href="/css/representative-calm.css" rel="stylesheet">
</head>
<body class="rep-body">
    <a class="rep-skip" href="#rep-main">Skip to content</a>
    <div class="rep-layout">
        <aside class="rep-sidebar" aria-label="Representative navigation">
            <a class="rep-brand" href="/team"><span class="rep-brand-mark">U</span><span>ULLMS <small>Learning Links</small></span></a>
            <div class="rep-profile"><span class="rep-avatar">${escapeHtml(initials)}</span><span><strong>${escapeHtml(name)}</strong><small>Department representative</small></span></div>
            <p class="rep-nav-label">YOUR WORKSPACE</p>
            <nav class="rep-nav" aria-label="Workspace sections">${navigation}</nav>
            <div class="rep-sidebar-bottom">
                <div class="rep-dept-mini"><span class="rep-dept-icon">${escapeHtml(departmentMark)}</span><span><small>${degreeCourse ? 'YOUR DEGREE COURSE' : 'YOUR DEPARTMENT'}</small><strong title="${escapeHtml(scopeName)}">${escapeHtml(scopeName)}</strong></span></div>
                <a class="rep-account-link" href="/account"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0m-1-12.5 1.2-1.2m-13.4 0 1.2 1.2M12 2.5v1.7"/></svg>Student account</a>
                <a class="rep-back-link" href="/team">← &nbsp;Team workspaces</a>
                <p class="rep-sidebar-note">A little progress adds up <span aria-hidden="true">✦</span></p>
            </div>
        </aside>
        <div class="rep-main-column">
            <header class="rep-topbar">
                <div class="rep-breadcrumb"><span>Representative workspace</span><b>/</b><strong>${escapeHtml(scopeName)}</strong></div>
                <div class="rep-topbar-actions">
                    <span class="rep-semester">${new Date().getFullYear()} / ${new Date().getFullYear() + 1}</span>
                    <div class="rep-notification-wrap"><button class="rep-icon-button rep-notification-button" type="button" aria-label="${bellLabel}" aria-expanded="false" aria-controls="rep-notifications"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4"/></svg><b class="rep-bell-count" data-bell-count aria-hidden="true"${updates.unreadCount ? '' : ' hidden'}>${bellCountLabel(updates.unreadCount)}</b></button>
                        <div class="rep-notifications" id="rep-notifications" role="region" aria-label="Workspace updates" hidden><div class="rep-notifications-head"><strong>Workspace updates</strong><button type="button" class="rep-text-button" data-bell-read${updates.unreadCount ? '' : ' hidden'}>Mark all read</button><button type="button" class="rep-notifications-close" aria-label="Close notifications">×</button></div><div class="rep-notifications-list" data-bell-list>${notificationItems}</div><p class="sr-only" role="status" data-bell-status></p><p class="rep-notification-empty" data-bell-empty role="status"${notificationItems ? ' hidden' : ''}>No updates yet. Reviews and admin messages show up here.</p></div>
                    </div>
                    <a class="rep-user-button" href="/account" aria-label="Open student account for ${escapeHtml(name)}"><span class="rep-avatar small">${escapeHtml(initials)}</span><span>${escapeHtml(name)}</span><b aria-hidden="true">↗</b></a>
                </div>
            </header>
            <main id="rep-main" tabindex="-1" class="rep-content" aria-label="${escapeHtml(activeItem.label)}">${children}</main>
        </div>
    </div>
    <nav class="rep-mobile-tabs" aria-label="Main navigation">${mobileNavigation}</nav>
    <div class="sr-only" role="status" aria-live="polite" data-screen-announce></div>
    <div class="rep-celebration" data-confetti aria-hidden="true"></div>
    <script src="/js/representative.js" defer></script>
    <script src="/js/representative-submissions.js" defer></script>
</body>
</html>`;
}
