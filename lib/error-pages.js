// One themed error page for 404, 500 and 503. It shows the request id (also sent as the X-Request-Id header),
// so a screenshot from a student leads straight to one log line. Colours come from the theme tokens in theme.css.
import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';

const PAGES = {
    404: { title: 'Page not found', heading: 'We could not find that page', message: 'The link may be old or mistyped.', retry: false },
    500: { title: 'Something went wrong', heading: 'Something went wrong', message: 'This is on our side. Please try again in a moment.', retry: true },
    503: { title: 'Temporarily unavailable', heading: 'Temporarily unavailable', message: 'The service is busy or being restored. Please try again shortly.', retry: true }
};
// Two kinds of 503 that need their own words. The admin's maintenance text is escaped before it is printed.
const KINDS = {
    maintenance: { status: 503, label: 'Maintenance', title: 'Maintenance', heading: 'We will be back soon.', message: 'The site is being updated. Please try again in a few minutes.', retry: true },
    // Development only (the gate never uses it in production): the database is reachable but has no ULLMS tables, or no database is set.
    setup: { status: 503, label: 'Setup', title: 'Database setup needed', heading: 'The database is not ready yet', message: 'Run  npm run setup:db  in the project folder (it builds the tables), then reload this page.', retry: true },
    database: { status: 503, label: '503', title: 'Temporarily unavailable', heading: 'We cannot reach our data right now', message: 'Nothing you did caused this, and nothing was lost. Please try again in a minute.', retry: true }
};

export function renderErrorPage(status, requestId = '', { kind = '', message = '' } = {}) {
    const special = KINDS[kind];
    const base = special || PAGES[status] || PAGES[500];
    // A short, plain sentence from the caller (for example "Developer settings could not be saved.") replaces the default text.
    const page = { ...base, message: String(message || '').slice(0, 500) || base.message };
    const id = /^[A-Za-z0-9._-]{4,64}$/.test(String(requestId)) ? String(requestId) : '';
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(pageTitle(page.title))}</title>
<link href="/css/global.css" rel="stylesheet">
<style>
.error-box{max-width:30rem;margin:12vh auto 0;padding:0 20px;text-align:center;color:var(--t-text,#18324d)}
.error-box .error-code{margin:0;font-size:4rem;font-weight:800;color:var(--t-accent,#2563eb)}
.error-box .error-code-word{font-size:2.2rem}
.error-box p{color:var(--t-muted,#4b5d73)}
.error-box .error-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}
.error-box a,.error-box button{padding:10px 18px;border:1px solid var(--t-accent,#2563eb);border-radius:10px;background:var(--t-accent,#2563eb);color:var(--t-on-accent,#fff);font:inherit;text-decoration:none;cursor:pointer}
.error-box a.error-secondary{background:transparent;color:var(--t-accent-dark,#1d4ed8)}
.error-box small{display:block;margin-top:22px;color:var(--t-muted,#4b5d73)}
html[data-theme="dark"] .error-box{color:#e8edf7}
html[data-theme="dark"] .error-box p,html[data-theme="dark"] .error-box small{color:#a5b0c6}
html[data-theme="dark"] .error-box .error-code{color:#6aa0ff}
html[data-theme="dark"] .error-box a,html[data-theme="dark"] .error-box button{border-color:#6aa0ff;background:#6aa0ff;color:#0b1220}
html[data-theme="dark"] .error-box a.error-secondary{background:transparent;color:#6aa0ff}
</style>
</head>
<body class="error-page">
<main class="error-box" role="main">
<p class="error-code${special && ['Maintenance', 'Setup'].includes(special.label) ? ' error-code-word' : ''}">${special ? escapeHtml(special.label) : (PAGES[status] ? Number(status) : 500)}</p>
<h1>${escapeHtml(page.heading)}</h1>
<p>${escapeHtml(page.message)}</p>
<div class="error-actions">${page.retry ? '<button type="button" onclick="location.reload()">Try again</button>' : ''}<a class="${page.retry ? 'error-secondary' : ''}" href="/">Back to home</a></div>
${id ? `<small>Reference: ${escapeHtml(id)}</small>` : ''}
</main>
</body>
</html>`;
}
