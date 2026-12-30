import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

export function translatorHead(title) {
    return `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#f5f8fc">
<title>${escapeHtml(pageTitle(title, { space: 'translator' }))}</title>
<link href="/css/global.css" rel="stylesheet"><link href="/css/translator-workspace.css" rel="stylesheet">`;
}

// The production workspace uses real role-appropriate routes, not prototype data.
const iconPaths = {
    overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    admin:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    phrases:'M5 4h14M5 9h14M5 14h14M5 19h9',
    'missing-phrases':'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v6M12 16h.01',
    tasks:'M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01',
    corrections:'M3 11a9 9 0 1 1 2 6M3 5v6h6',
    messages:'M3 5h18v14H3zM3 6l9 7 9-7',
    glossary:'M4 4h6a3 3 0 0 1 2 3v13a4 4 0 0 0-3-2H4zM20 4h-6a3 3 0 0 0-2 3v13a4 4 0 0 1 3-2h5z',
    'style-guide':'M5 3h14v18H5zM8 7h8M8 11h8M8 15h6',
    toolkit:'M4 8h16v12H4zM8 8V4h8v4M4 12h16M10 11v2h4v-2',
    progress:'M4 20V12h4v8M10 20V8h4v12M16 20V4h4v16M2 20h20',
    account:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21v-3a8 8 0 0 1 16 0v3',
    settings:'M4 7h16M4 12h16M4 17h16M8 5v4M15 10v4M10 15v4',
    help:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01',
    accounts:'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 21v-2a7 7 0 0 1 14 0v2M16 5a4 4 0 0 1 0 7M18 16a5 5 0 0 1 4 5',
    review:'M20 6L9 18l-5-5',
    'team-chat':'M3 4h18v13H9l-6 4zM7 8h10M7 12h7'
};
const navIcon = id => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[id] || iconPaths.help}"/></svg>`;
export function translatorShell({ title, user, active = 'overview', body, csrfToken = '', scripts = [], styles = [] }) {
    const e = escapeHtml;
    const name = String(user?.name || user?.username || 'Translator');
    const avatar = e(name.trim().slice(0, 1).toUpperCase() || 'T');
    const admin = user?.role === 'admin';
    const reviewer = '?workspace=reviewer';
    const groups = admin ? [
        ['Core workflow', [['admin','/team/translator/admin','Overview'],['phrases','/team/translator/phrases'+reviewer,'Phrase library'],['missing-phrases','/team/translator/missing-phrases'+reviewer,'Missing translations']]],
        ['Linguistic assets', [['glossary','/team/translator/glossary'+reviewer,'Glossary'],['toolkit','/team/translator/toolkit'+reviewer,'Language toolkit'],['style-guide','/team/translator/style-guide'+reviewer,'Style guide']]],
        ['Review & operations', [['review','/team/admin/translation-review','Review & publish'],['accounts','/team/admin/translators','Accounts & assignments'],['team-chat','/team/admin/chat','Team Chat'],['settings','/team/translator/settings'+reviewer,'Settings']]]
    ] : [
        ['Core workflow', [['overview','/team/translator','Overview'],['phrases','/team/translator/phrases','Phrase library'],['missing-phrases','/team/translator/missing-phrases','Missing translations'],['tasks','/team/translator/tasks','Translation tasks'],['corrections','/team/translator/corrections','Correction inbox']]],
        ['Linguistic assets', [['glossary','/team/translator/glossary','Glossary'],['toolkit','/team/translator/toolkit','Language toolkit'],['style-guide','/team/translator/style-guide','Style guide']]],
        ['Quality & operations', [['progress','/team/translator/progress','My progress'],['messages','/team/translator/messages','Reviewer messages'],['team-chat','/team/translator/chat','Team Chat'],['account','/team/translator/account','My account'],['settings','/team/translator/settings','Settings'],['help','/team/translator/help','Help']]]
    ];
    const items = groups.flatMap(group => group[1]);
    const nav = groups.map(([label, links]) => `<div class="trn-nav-group"><p class="trn-group-label">${label}</p>${links.map(([id, href, text]) =>
        `<a class="trn-nav-link${active === id ? ' is-active' : ''}" href="${e(href)}" title="${e(text)}"${active === id ? ' aria-current="page"' : ''}><span class="trn-nav-label">${text}</span><span class="trn-nav-symbol" aria-hidden="true">${navIcon(id)}</span></a>`
    ).join('')}</div>`).join('');
    const quickIds = [admin ? 'admin' : 'overview','phrases','missing-phrases',admin?'review':'tasks','toolkit'];
    const mobileNav = quickIds.map(id => items.find(item => item[0]===id)).map(([id,href,label]) => `<a href="${e(href)}"${id===active?' aria-current="page"':''} title="${e(label)}"><span aria-hidden="true">${navIcon(id)}</span><span>${({overview:'Home',admin:'Home',phrases:'Phrases','missing-phrases':'Missing',tasks:'Tasks',review:'Review',toolkit:'Tools'})[id]}</span></a>`).join('');
    const activeGroup=groups.find(group=>group[1].some(item=>item[0]===active))?.[0] || 'Workspace';
    return `<!doctype html><html lang="en"><head>${translatorHead(title)}<link href="/css/translator-workspace-v2.css" rel="stylesheet">${styles.map(href => `<link href="${e(href)}" rel="stylesheet">`).join('')}</head><body class="trn-body">
<a class="trn-skip" href="#translator-main">Skip to main content</a>
<div class="trn-shell trn-v2" data-csrf-token="${e(csrfToken)}" data-translator-owner="${e((admin ? 'reviewer:' : 'translator:') + (user?.username || name))}" data-translator-page="${e(active)}" data-reviewer="${admin}">
    <header class="trn-topbar">
        <div class="trn-top-left">
        <button class="trn-icon-btn" type="button" data-rail-toggle hidden aria-controls="trn-workspace-nav" aria-expanded="true" aria-label="Toggle navigation">☰</button>
        <a class="trn-brand" href="${admin ? '/team/translator/admin' : '/team/translator'}"><span class="trn-brand-mark">U</span><span>ULLMS<small>TRANSLATOR</small></span></a>
        <button type="button" class="trn-command-trigger" data-open-command hidden aria-label="Search phrases or workspace"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5"/></svg></span><span>Search phrases or workspace…</span><kbd>Ctrl K</kbd></button>
        </div>
        <div class="trn-top-actions">
        <button type="button" class="trn-secondary trn-density-toggle" data-density-toggle hidden aria-pressed="false">Compact</button>
        <select class="trn-theme-toggle" data-theme-toggle aria-label="Website theme" title="Change theme for ULLMS" hidden><option value="auto">Auto</option></select>
        <button type="button" class="trn-icon-btn" data-shortcut-toggle hidden aria-label="Keyboard shortcuts" title="Keyboard shortcuts">?</button>
        <button type="button" class="trn-secondary" data-focus-toggle hidden aria-pressed="false">Focus mode</button>
        ${admin ? '' : `<details class="trn-notifications" data-translator-notifications><summary aria-label="Notifications">Notifications <span data-notification-count hidden></span></summary>
            <div class="trn-panel"><button type="button" class="trn-secondary" data-notifications-read>Mark all as read</button><ul data-notification-list></ul></div></details>`}
        <span class="trn-user-chip"><span class="trn-avatar">${avatar}</span><span>${e(name)}<small>${admin ? 'Reviewer' : 'Translator'}</small></span></span>${admin ? '<a class="trn-secondary" href="/team/admin/dashboard">Back to Admin</a>' : '<form method="POST" action="/team/translator/logout"><button type="submit" class="trn-logout">Sign out</button></form>'}</div>
    </header>
    <div class="trn-grid">
        <aside class="trn-sidebar" id="trn-workspace-nav" aria-label="Translator navigation"><nav aria-label="Workspace pages">${nav}</nav><div class="trn-side-note"><strong>${admin ? 'Publication control' : 'Quality before publishing'}</strong><span>${admin ? 'Manage access, assignments and final review.' : 'Your Reviewer approves submitted translations.'}</span></div></aside>
        <main class="trn-main" id="translator-main"><div class="trn-page-heading"><div><p class="trn-breadcrumb">Workspace / ${e(activeGroup)}</p><h1>${e(title)}</h1></div></div><p class="trn-notice is-error" data-translator-offline role="status" hidden>You’re offline. Reconnect before saving or submitting.</p>${body}</main>
    </div>
    <nav class="trn-mobile-nav" aria-label="Quick workspace navigation">${mobileNav}</nav>
    <dialog class="trn-command-dialog" data-command-dialog aria-labelledby="trn-command-title">
        <div class="trn-dialog-head"><h2 id="trn-command-title">Quick search</h2><button type="button" class="trn-icon-btn" data-close-dialog aria-label="Close">×</button></div>
        <form method="GET" action="/team/translator/phrases" class="trn-command-form">
            ${admin?'<input type="hidden" name="workspace" value="reviewer">':''}
            <label for="trn-command-query">Search workspace pages or find a phrase</label><input type="search" id="trn-command-query" name="q" maxlength="200" placeholder="Enter a phrase or module…" autocomplete="off">
            <input type="hidden" name="language" data-command-language disabled>
            <button type="submit" class="trn-primary" data-search-phrases>Search phrase library</button>
        </form>
        <nav data-command-results aria-label="Matching workspace pages"></nav><p data-command-empty hidden>No matching pages. Search the phrase library instead.</p>
    </dialog>
    <dialog class="trn-command-dialog" data-shortcuts-dialog aria-labelledby="trn-shortcuts-title"><div class="trn-dialog-head"><h2 id="trn-shortcuts-title">Keyboard shortcuts</h2><button type="button" class="trn-icon-btn" data-close-dialog aria-label="Close">×</button></div><dl class="trn-shortcut-list"><div><dt>Quick search</dt><dd><kbd>Ctrl / Cmd K</kbd></dd></div><div><dt>${active === 'phrases' ? admin ? 'Publish translation' : 'Save draft' : 'Save translation (editor)'}</dt><dd><kbd>Ctrl / Cmd Enter</kbd></dd></div><div><dt>${active === 'phrases' ? 'Previous / next phrase' : 'Move between task phrases'}</dt><dd><kbd>Alt ↑ / ↓</kbd></dd></div><div><dt>Close dialog</dt><dd><kbd>Esc</kbd></dd></div></dl></dialog>
</div>${['/js/translator-settings.js','/js/translator-workspace-v2.js', ...scripts].map(src => `<script src="${e(src)}" defer></script>`).join('')}</body></html>`;
}

export function translatorLoginPage({ message = '', error = '' } = {}) {
    return `<!doctype html><html lang="en"><head>${translatorHead('Sign in')}</head><body class="trn-body trn-auth-body">
<main class="trn-auth-card"><div class="trn-brand"><span class="trn-brand-mark">U</span><span>ULLMS<small>LANGUAGE MANAGEMENT</small></span></div>
<p class="trn-eyebrow">TRANSLATION TEAM</p><h1>Welcome back</h1><p class="trn-auth-copy">Sign in with the Translator account provided by your Reviewer.</p>
${message ? `<p class="trn-notice is-success" role="status">${escapeHtml(message)}</p>` : ''}
${error ? `<p class="trn-notice is-error" role="alert">${escapeHtml(error)}</p>` : ''}
<form method="POST" action="/team/translator/login" class="trn-form"><label>Username<input name="username" autocomplete="username" required maxlength="40"></label><label>Password<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><button class="trn-primary" type="submit">Sign in securely <span>→</span></button></form>
<p class="trn-auth-foot">Contact your Reviewer if you need access to another language.</p></main></body></html>`;
}
