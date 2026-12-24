import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

export function lecturerHead(title) {
    return `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f5f8fc">
<title>${escapeHtml(pageTitle(title, { space: 'lecturer' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/admin.css" rel="stylesheet">
<link href="/css/admin-polish.css" rel="stylesheet"><link href="/css/admin-a11y.css" rel="stylesheet">
<link href="/css/lecturer-workspace.css" rel="stylesheet">`;
}

export function lecturerShell({ title, user, active = 'overview', body, csrfToken = '' }) {
    const name = String(user?.name || user?.username || 'Lecturer');
    const avatar = escapeHtml(name.trim().slice(0, 1).toUpperCase() || 'L');
    const items = [
        ['overview', '/team/lecturer', 'Overview'],
        ['link-sets', '/team/lecturer/link-sets', 'My Link Sets'],
        ['team-chat', '/team/lecturer/chat', 'Team Chat']
    ];
    const nav = items.map(([id, href, label]) =>
        `<a class="lec-nav-link${active === id ? ' is-active' : ''}" href="${href}"${active === id ? ' aria-current="page"' : ''}><span>${label}</span><span aria-hidden="true">→</span></a>`
    ).join('');
    return `<!doctype html><html lang="en"><head>${lecturerHead(title)}</head><body class="lec-body">
<a class="lec-skip" href="#lecturer-main">Skip to main content</a>
<div class="lec-shell" data-csrf-token="${escapeHtml(csrfToken)}">
    <header class="lec-topbar">
        <a class="lec-brand" href="/team/lecturer"><span class="lec-brand-mark">U</span><span>ULLMS<small>Lecturer Workspace</small></span></a>
        <div class="lec-top-actions"><a class="lec-team-link" href="/team">Team directory</a><span class="lec-user-chip"><span class="lec-avatar">${avatar}</span><span>${escapeHtml(name)}<small>Lecturer</small></span></span><form method="POST" action="/team/lecturer/logout"><button type="submit" class="lec-logout">Sign out</button></form></div>
    </header>
    <div class="lec-workspace-grid">
        <aside class="lec-sidebar" aria-label="Lecturer navigation"><p class="lec-side-label">WORKSPACE</p>${nav}<div class="lec-side-note"><strong>Academic workspace</strong><span>Your teaching resources, organised in one place.</span></div></aside>
        <main class="lec-main" id="lecturer-main"><div class="lec-page-heading"><div><p>LECTURER WORKSPACE</p><h1>${escapeHtml(title)}</h1></div></div>${body}</main>
    </div>
</div></body></html>`;
}

export function lecturerLoginPage({ message = '', error = '' } = {}) {
    return `<!doctype html><html lang="en"><head>${lecturerHead('Sign in')}</head><body class="lec-body lec-auth-body">
<main class="lec-auth-card"><a class="lec-brand" href="/team"><span class="lec-brand-mark">U</span><span>ULLMS<small>Lecturer Workspace</small></span></a>
<p class="lec-eyebrow">ACADEMIC WORKSPACE</p><h1>Welcome back</h1><p class="lec-auth-copy">Sign in with the Lecturer account provided by your university administration.</p>
${message ? `<p class="lec-notice is-success" role="status">${escapeHtml(message)}</p>` : ''}
${error ? `<p class="lec-notice is-error" role="alert">${escapeHtml(error)}</p>` : ''}
<form method="POST" action="/team/lecturer/login" class="lec-form"><label>Username<input name="username" autocomplete="username" required maxlength="80"></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="lec-primary-button" type="submit">Sign in securely <span>→</span></button></form>
<p class="lec-auth-foot">Access is limited to academic assignments granted to your account. Contact the Admin team if you need access.</p><a class="lec-back-link" href="/team">← Back to team directory</a></main></body></html>`;
}
