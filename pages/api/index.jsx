import { pageTitle } from '../../lib/ui-config.js';
import { escapeHtml } from '../../lib/html.js';
import { API_ROUTES, ACCESS_LABEL } from '../../api/registry.js';

// /api — the front door of the API: every route, who may call it and what it answers.
// The list comes from api/registry.js, so a new route appears here when it is added there.
export default async function(req, res) {
    const groups = [];
    for (const route of API_ROUTES) {
        let group = groups.find(item => item.name === route.group);
        if (!group) { group = { name: route.group, routes: [] }; groups.push(group); }
        group.routes.push(route);
    }
    const sections = groups.map(group => `
        <section class="api-group">
            <h2>${escapeHtml(group.name)}</h2>
            <div class="api-table-wrap"><table class="api-table">
                <thead><tr><th scope="col">Method</th><th scope="col">Address</th><th scope="col">Who</th><th scope="col">What it does</th></tr></thead>
                <tbody>${group.routes.map(route => `
                    <tr>
                        <td><span class="api-method api-${escapeHtml(route.method.toLowerCase())}">${escapeHtml(route.method)}</span></td>
                        <td><code>${escapeHtml(route.path)}</code></td>
                        <td>${escapeHtml(ACCESS_LABEL[route.access] || route.access)}</td>
                        <td>${escapeHtml(route.summary)}${route.body ? `<br><small>Send: <code>${escapeHtml(route.body)}</code></small>` : ''}<br><small>Answers: ${escapeHtml(route.answers)}</small></td>
                    </tr>`).join('')}
                </tbody>
            </table></div>
        </section>`).join('');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <meta name="description" content="Every address of the UoVT Student Learning Space API, who may call it and what it answers.">
    <title>${pageTitle('API')}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
    <style>
        .api-group { margin: 0 0 28px; }
        .api-table-wrap { overflow-x: auto; }
        .api-table { width: 100%; border-collapse: collapse; font-size: 14px; table-layout: fixed; min-width: 640px; }
        .api-table th:nth-child(1) { width: 86px; }
        .api-table th:nth-child(2) { width: 36%; }
        .api-table th:nth-child(3) { width: 150px; }
        .api-table th, .api-table td { padding: 10px 12px; border-bottom: 1px solid var(--t-border, #e2e8f0); text-align: left; vertical-align: top; }
        .api-table code { overflow-wrap: anywhere; }
        .api-method { display: inline-block; min-width: 58px; padding: 2px 8px; border-radius: 6px; background: var(--t-soft, #dbeafe); color: var(--t-accent-dark, #1d4ed8); font-weight: 700; font-size: 12px; text-align: center; }
        .api-delete { background: var(--t-danger-soft, #fee2e2); color: var(--t-danger-text, #7f1d1d); }
        .api-post { background: var(--t-success-soft, #dcfce7); color: var(--t-success-text, #14532d); }
    </style>
</head>
<body>
    <nav.comp></nav.comp>
    <main class="info-page">
        <section class="info-hero info-hero-compact">
            <p class="info-eyebrow">API</p>
            <h1>The UoVT API</h1>
            <p>Every address below answers JSON. Send <code>Accept: application/json</code> (or add <code>?format=json</code> to this address) to get this list as JSON.</p>
        </section>
        <div class="info-content">
            <p>Errors are always JSON with a <code>code</code> and a <code>requestId</code>. An unknown address answers 404, a wrong method 405. Sign-in is by cookie: no session answers 401, a bad request 400.</p>
            ${sections}
        </div>
    </main>
    <footer.comp></footer.comp>
</body>
</html>`);
}
