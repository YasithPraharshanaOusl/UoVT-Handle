// Shared layout and formatting helpers for the developer console. Pages reach this module through
// req.app.locals.devUi because page files are compiled one by one and cannot import local modules.
//
// Design: a dark sidebar + light/dark content area (pages/css/developer.css). The class prefix is "dev-".
// Every export from the old version still exists, so older pages keep working.
import { getUiConfig, pageTitle } from './ui-config.js';
import { databasePlanName, databaseLimitMb } from './db-env.js';

const NAV = [
    ['dashboard', '/team/develop/dashboard', 'Overview', 'dashboard'],
    ['collaboration', '/team/develop/collaboration', 'Admin messages', 'message'],
    ['security', '/team/develop/security', 'Security', 'shield'],
    ['hall', '/team/develop/hall', 'Hacker hall', 'ban'],
    ['accounts', '/team/develop/accounts', 'Accounts & limits', 'users'],
    ['account', '/team/develop/account', 'My sign-in', 'users'],
    ['database', '/team/develop/database', 'Database', 'database'],
    ['console', '/team/develop/console', 'SQL console', 'terminal'],
    ['system', '/team/develop/system', 'System', 'server']
];

// Small inline icon set (24x24, stroke based). Inline SVG means no extra request and no icon font.
const ICONS = {
    dashboard: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="5" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="5" x="3" y="16" rx="1.5"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
    server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
    terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
    trending: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    message: '<path d="M21 11.5a8.38 8.38 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/>'
};

export function icon(name, size = 18) {
    const paths = ICONS[name] || ICONS.activity;
    return `<svg class="dev-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

export function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return value + ' B';
    const units = ['KB', 'MB', 'GB', 'TB'];
    let size = value / 1024;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
    return size.toFixed(size >= 100 ? 0 : size >= 10 ? 1 : 2) + ' ' + units[unit];
}

export function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days) return `${days}d ${hours}h`;
    if (hours) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
}

// tone: neutral | ok | warn | danger | info
export function badge(label, tone = 'neutral') {
    return `<span class="dev-badge is-${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

export function meter(percent, label) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    const tone = value >= 90 ? 'danger' : value >= 70 ? 'warn' : 'ok';
    return `<div class="dev-meter is-${tone}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value.toFixed(1)}" aria-label="${escapeHtml(label)}"><span style="width:${value.toFixed(1)}%"></span></div>`;
}

// One statistic card. `valueId` / `hintId` let a page script fill the numbers in later.
// tone: blue | green | amber | red | violet | teal  (only changes the icon colour)
export function statCard({ label, value = '—', hint = '', icon: iconName = 'activity', tone = 'blue', valueId = '', hintId = '', extra = '' }) {
    return `<article class="dev-stat">
        <div class="dev-stat-top"><span class="dev-stat-label">${escapeHtml(label)}</span><span class="dev-stat-icon is-${escapeHtml(tone)}">${icon(iconName, 18)}</span></div>
        <strong class="dev-stat-value"${valueId ? ` id="${escapeHtml(valueId)}"` : ''}>${escapeHtml(value)}</strong>
        ${extra}
        <small class="dev-stat-hint"${hintId ? ` id="${escapeHtml(hintId)}"` : ''}>${escapeHtml(hint)}</small>
    </article>`;
}

// Section heading used above every card / table. `aside` is trusted HTML (buttons, captions).
export function sectionHead(kicker, title, aside = '') {
    return `<div class="dev-section-head"><div><p class="dev-kicker">${escapeHtml(kicker)}</p><h2 class="dev-h2">${title}</h2></div>${aside ? `<div class="dev-section-aside">${aside}</div>` : ''}</div>`;
}

export function emptyRow(columns, text) {
    return `<tr><td colspan="${Number(columns) || 1}" class="dev-empty">${escapeHtml(text)}</td></tr>`;
}

// `pollCounts: false` leaves out the small script that asks /team/develop/api/navigation-counts for the unread badge. The sign-in details page
// uses it while the default details must still be changed: every other developer call is refused (403) until then, and the browser console
// would show that refusal as an error on the very first page the developer sees.
export function layout({ title, subtitle = '', active, username, unread = 0, body, script = '', notice = '', actions = '', head = '', pollCounts = true }) {
    const { appName, shortName, mark, developerLabel } = getUiConfig();
    const nav = NAV.map(([key, href, label, iconName]) =>
        `<a class="dev-nav-link${key === active ? ' is-active' : ''}"${key === active ? ' aria-current="page"' : ''} href="${href}">${icon(iconName, 18)}<span>${label}</span>${key === 'dashboard' && unread ? `<b class="dev-nav-count" aria-label="${unread} unread alerts">${unread > 99 ? '99+' : unread}</b>` : ''}${key === 'collaboration' ? '<b class="dev-nav-count" data-nav-badge="collaboration" aria-label="New Admin messages" hidden></b>' : ''}</a>`
    ).join('');
    const initial = escapeHtml(String(username || '?').trim().charAt(0).toUpperCase() || '?');
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex,nofollow">
    <title>${escapeHtml(pageTitle(title, { space: 'developer' }))}</title>
    <link href="/css/developer.css" rel="stylesheet">
    <link href="/css/developer-session.css" rel="stylesheet">
    <link href="/css/admin-a11y.css" rel="stylesheet">
    <link href="/css/admin-calm.css" rel="stylesheet">
    ${head}
</head>
<body class="dev-body">
    <a class="admin-skip-link" href="#dev-main">Skip to main content</a>
    <div class="dev-app">
        <div class="dev-sidebar">
            <a class="dev-brand" href="/team/develop/dashboard" aria-label="Developer console home">
                <span class="dev-brand-mark">${escapeHtml(mark)}</span>
                <span class="dev-brand-text"><strong>${escapeHtml(shortName)}</strong><small>${escapeHtml(developerLabel)}</small></span>
            </a>
            <nav class="dev-nav" aria-label="Developer navigation">${nav}</nav>
            ${pollCounts ? `<script>
                (() => {
                    const badge = document.querySelector('[data-nav-badge="collaboration"]');
                    if (!badge) return;
                    const refresh = async () => {
                        if (document.hidden) return;
                        try {
                            const response = await fetch('/team/develop/api/navigation-counts', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
                            if (!response.ok) return;
                            const counts = await response.json();
                            const count = Math.max(0, Number(counts.messages) || 0);
                            badge.textContent = count > 99 ? '99+' : String(count);
                            badge.setAttribute('aria-label', count + ' new Admin messages');
                            badge.hidden = count === 0;
                        } catch {
                            // Counts refresh again on the next interval.
                        }
                    };
                    refresh();
                    window.setInterval(refresh, 30000);
                })();
            </script>` : ''}
            <div class="dev-sidebar-foot">
                <div class="dev-user">
                    <span class="dev-avatar" aria-hidden="true">${initial}</span>
                    <div><strong>${escapeHtml(username)}</strong><small>Session ends after 2 hours</small></div>
                </div>
                <a class="dev-side-link" href="/">${icon('globe', 17)}<span>Student site</span></a>
                <form action="/team/develop/logout" method="POST"><button class="dev-side-link dev-side-button" type="submit">${icon('logout', 17)}<span>Log out</span></button></form>
            </div>
        </div>
        <div class="dev-main">
            <header class="dev-topbar">
                <div>
                    <p class="dev-eyebrow">${escapeHtml(developerLabel)}</p>
                    <h1 class="dev-title">${escapeHtml(title)}</h1>
                    ${subtitle ? `<p class="dev-subtitle">${escapeHtml(subtitle)}</p>` : ''}
                </div>
                ${actions ? `<div class="dev-topbar-actions">${actions}</div>` : ''}
            </header>
            <main id="dev-main" tabindex="-1" class="dev-content">
                ${notice}
                ${body}
            </main>
        </div>
    </div>
    <script src="/js/developer-session.js" defer></script>
    ${script}
</body>
</html>`;
}

export function notice(message, type = 'success') {
    if (!message) return '';
    const tone = type === 'success' ? 'success' : 'error';
    return `<p class="dev-alert is-${tone}" role="${tone === 'success' ? 'status' : 'alert'}">${icon(tone === 'success' ? 'check' : 'alert', 18)}<span>${escapeHtml(message)}</span></p>`;
}

// Database plan limits. A hosted database does not expose its plan to the connection, so the plan is
// configured with DB_PLAN (free | pro | team | custom; the older plan variable name still works, see lib/db-env.js). Values follow the free / paid tiers of the host.
export function getDatabasePlan() {
    let plan = String(databasePlanName() || 'free').toLowerCase();
    // A bare number (DB_PLAN=500) means a custom limit of that many MB.
    const bareLimit = /^\d+$/.test(plan) ? Number(plan) : 0;
    if (bareLimit > 0) plan = 'custom';
    const defaults = {
        free: { label: 'Free', limitMb: 500, paid: false, note: 'Free projects are paused after 1 week of inactivity and include 5 GB egress.' },
        pro: { label: 'Pro', limitMb: 8192, paid: true, note: 'Includes 8 GB database disk and 250 GB egress; extra disk is billed per GB.' },
        team: { label: 'Team', limitMb: 8192, paid: true, note: 'Includes 8 GB database disk and 250 GB egress; extra disk is billed per GB.' },
        custom: { label: 'Custom', limitMb: 8192, paid: true, note: 'Custom limits: set DB_LIMIT_MB.' }
    };
    const selected = defaults[plan] || defaults.free;
    const override = Number(databaseLimitMb()) || bareLimit;
    return {
        key: defaults[plan] ? plan : 'free',
        ...selected,
        limitMb: Number.isFinite(override) && override > 0 ? override : selected.limitMb,
        configured: Boolean(databasePlanName())
    };
}
