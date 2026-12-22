import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

export function translatorHead(title) {
    return `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f5f8fc">
<title>${escapeHtml(pageTitle(title, { space: 'translator' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/translator-workspace.css" rel="stylesheet">`;
}

export function translatorShell({ title, user, active = 'overview', body, csrfToken = '', scripts = [] }) {
    const name = String(user?.name || user?.username || 'Translator');
    const avatar = escapeHtml(name.trim().slice(0, 1).toUpperCase() || 'T');
    const admin = user?.role === 'admin';
    const items = admin ? [
        ['admin', '/team/translator/admin', 'Overview'],
        ['phrases', '/team/admin/translator', 'Languages & phrases'],
        ['accounts', '/team/admin/translators', 'Accounts & assignments'],
        ['review', '/team/admin/translation-review', 'Review & publish']
    ] : [
        ['overview', '/team/translator', 'Overview'],
        ['tasks', '/team/translator/tasks', 'Translation tasks'],
        ['corrections', '/team/translator/corrections', 'Correction inbox'],
        ['toolkit', '/team/translator/toolkit', 'Language toolkit'],
        ['account', '/team/translator/account', 'My account']
    ];
    const nav = items.map(([id, href, label]) =>
        `<a class="trn-nav-link${active === id ? ' is-active' : ''}" href="${href}"${active === id ? ' aria-current="page"' : ''}><span>${label}</span><span aria-hidden="true">→</span></a>`
    ).join('');
    return `<!doctype html><html lang="en"><head>${translatorHead(title)}</head><body class="trn-body">
<a class="trn-skip" href="#translator-main">Skip to main content</a>
<div class="trn-shell" data-csrf-token="${escapeHtml(csrfToken)}">
    <header class="trn-topbar">
        <a class="trn-brand" href="${admin ? '/team/translator/admin' : '/team/translator'}"><span class="trn-brand-mark">U</span><span>ULLMS<small>LANGUAGE MANAGEMENT</small></span></a>
        <div class="trn-top-actions"><a class="trn-team-link" href="/team">Team directory</a><span class="trn-user-chip"><span class="trn-avatar">${avatar}</span><span>${escapeHtml(name)}<small>${admin ? 'Admin oversight' : 'Language team'}</small></span></span>${admin ? '<a class="trn-secondary" href="/team/admin/dashboard">Back to Admin</a>' : '<form method="POST" action="/team/translator/logout"><button type="submit" class="trn-logout">Sign out</button></form>'}</div>
    </header>
    <div class="trn-grid">
        <aside class="trn-sidebar" aria-label="Translator navigation"><p class="trn-side-label">WORKSPACE</p><nav aria-label="Workspace pages">${nav}</nav><div class="trn-side-note"><strong>${admin ? 'Publication control' : 'Quality before publishing'}</strong><span>${admin ? 'Manage access, assignments and final review.' : 'Your drafts stay private until an Admin reviews and publishes them.'}</span></div></aside>
        <main class="trn-main" id="translator-main"><div class="trn-page-heading"><div><h1>${escapeHtml(title)}</h1></div></div>${body}</main>
    </div>
</div>${scripts.map(src => `<script src="${escapeHtml(src)}" defer></script>`).join('')}</body></html>`;
}

export function translatorLoginPage({ message = '', error = '' } = {}) {
    return `<!doctype html><html lang="en"><head>${translatorHead('Sign in')}</head><body class="trn-body trn-auth-body">
<main class="trn-auth-card"><a class="trn-brand" href="/team"><span class="trn-brand-mark">U</span><span>ULLMS<small>LANGUAGE MANAGEMENT</small></span></a>
<p class="trn-eyebrow">TRANSLATION TEAM</p><h1>Welcome back</h1><p class="trn-auth-copy">Sign in with the Translator account provided by the Admin team.</p>
${message ? `<p class="trn-notice is-success" role="status">${escapeHtml(message)}</p>` : ''}
${error ? `<p class="trn-notice is-error" role="alert">${escapeHtml(error)}</p>` : ''}
<form method="POST" action="/team/translator/login" class="trn-form"><label>Username<input name="username" autocomplete="username" required maxlength="40"></label><label>Password<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><button class="trn-primary" type="submit">Sign in securely <span>→</span></button></form>
<p class="trn-auth-foot">You can access only the languages and translation tasks assigned to your account. Contact Admin if you need access.</p><a class="trn-back" href="/team">← Back to team directory</a></main></body></html>`;
}
