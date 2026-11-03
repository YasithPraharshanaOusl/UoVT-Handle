// Shared layout and formatting helpers for the developer console. Pages reach this module through
// req.app.locals.devUi because page files are compiled one by one and cannot import local modules.

const NAV = [
    ['dashboard', '/develop/dashboard', 'Overview'],
    ['security', '/develop/security', 'Security'],
    ['accounts', '/develop/accounts', 'Accounts & limits'],
    ['database', '/develop/database', 'Database'],
    ['system', '/develop/system', 'System']
];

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

export function badge(label, tone = 'neutral') {
    return `<span class="developer-badge is-${tone}">${escapeHtml(label)}</span>`;
}

export function meter(percent, label) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    const tone = value >= 90 ? 'danger' : value >= 70 ? 'warn' : 'ok';
    return `<div class="developer-meter is-${tone}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value.toFixed(1)}" aria-label="${escapeHtml(label)}"><span style="width:${value.toFixed(1)}%"></span></div>`;
}

export function layout({ title, active, username, unread = 0, body, script = '', notice = '' }) {
    const nav = NAV.map(([key, href, label]) =>
        `<a${key === active ? ' class="active" aria-current="page"' : ''} href="${href}">${label}${key === 'dashboard' && unread ? `<b class="developer-nav-count">${unread > 99 ? '99+' : unread}</b>` : ''}</a>`
    ).join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex,nofollow">
    <title>${escapeHtml(title)} - Developer · UoVT Student Hub</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/admin.css" rel="stylesheet">
    <link href="/css/developer.css" rel="stylesheet">
</head>
<body>
    <main class="developer-shell">
        <header class="developer-header">
            <div>
                <p class="admin-eyebrow">UOVT STUDENT HUB · DEVELOPER</p>
                <h1>${escapeHtml(title)}</h1>
            </div>
            <div class="developer-header-actions">
                <span class="developer-live"><span></span><b>${escapeHtml(username)}</b></span>
                <a class="admin-secondary-button" href="/">View student site</a>
            </div>
        </header>
        <nav class="admin-navigation developer-nav" aria-label="Developer navigation">${nav}</nav>
        ${notice}
        ${body}
        <footer class="developer-footer">
            <span>Signed in as ${escapeHtml(username)} · session expires automatically after 2 hours</span>
            <form action="/develop/logout" method="POST"><button class="admin-secondary-button" type="submit">Developer logout</button></form>
        </footer>
    </main>
    ${script}
</body>
</html>`;
}

export function notice(message, type = 'success') {
    if (!message) return '';
    return `<p class="developer-alert ${type}" role="${type === 'success' ? 'status' : 'alert'}">${escapeHtml(message)}</p>`;
}

// Database plan limits. Supabase does not expose the plan to the database connection, so the plan is
// configured with SUPABASE_PLAN (free | pro | team | custom). Values follow supabase.com/pricing.
export function getDatabasePlan() {
    const plan = String(process.env.SUPABASE_PLAN || 'free').toLowerCase();
    const defaults = {
        free: { label: 'Free', limitMb: 500, paid: false, note: 'Free projects are paused after 1 week of inactivity and include 5 GB egress.' },
        pro: { label: 'Pro', limitMb: 8192, paid: true, note: 'Includes 8 GB database disk and 250 GB egress; extra disk is billed per GB.' },
        team: { label: 'Team', limitMb: 8192, paid: true, note: 'Includes 8 GB database disk and 250 GB egress; extra disk is billed per GB.' },
        custom: { label: 'Custom', limitMb: 8192, paid: true, note: 'Custom limits: set SUPABASE_DB_LIMIT_MB.' }
    };
    const selected = defaults[plan] || defaults.free;
    const override = Number(process.env.SUPABASE_DB_LIMIT_MB);
    return {
        key: defaults[plan] ? plan : 'free',
        ...selected,
        limitMb: Number.isFinite(override) && override > 0 ? override : selected.limitMb,
        configured: Boolean(process.env.SUPABASE_PLAN)
    };
}
