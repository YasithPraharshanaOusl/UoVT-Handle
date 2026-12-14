// Draws the Privacy Notice and the Terms of use from lib/legal-text.js, so both pages look and behave the same.
import { escapeHtml } from './html.js';
import { pageTitle } from './ui-config.js';
import { getRetentionPolicy } from './retention.js';
import { LEGAL_UPDATED, RETENTION_ROWS } from './legal-text.js';

const part = piece => (typeof piece === 'string' ? escapeHtml(piece) : `<a href="${escapeHtml(piece.href)}">${escapeHtml(piece.text)}</a>`);
const paragraph = pieces => `<p>${[].concat(pieces).map(part).join('')}</p>`;

/** The rows of the "how long is it kept" table with the days the project really uses (a limit changed by the project shows here too). */
export function retentionTable(policy = getRetentionPolicy()) {
    const rows = RETENTION_ROWS.map(([label, key]) => `<tr><td>${escapeHtml(label)}</td><td>${Number(policy[key]) || ''}</td></tr>`).join('');
    return `<div class="legal-table-wrap"><table class="legal-table"><thead><tr><th scope="col">What</th><th scope="col">Kept for (days)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// `nav` and `footer` are the top bar and footer markup. The page file passes them (pages/privacy.jsx, pages/terms.jsx) because the
// component tags (the "nav" and "footer" ones) are only replaced inside a pages/*.jsx file (lib/page-renderer.js), never inside a lib
// file: written here they would reach the browser as unknown elements and the page would have no top bar and no footer.
export function legalPageHtml({ doc, title, policy, nav = '', footer = '' }) {
    const sections = doc.sections.map(section => `
            <section class="legal-section">
                <h2>${escapeHtml(section.heading)}</h2>
                ${section.paragraphs.map(paragraph).join('\n                ')}${section.retention ? `\n                ${retentionTable(policy)}` : ''}
            </section>`).join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="${escapeHtml(doc.description)}">
    <title>${escapeHtml(pageTitle(title))}</title>
    <link href="/css/global.css" rel="stylesheet">
    <link href="/css/content.css" rel="stylesheet">
    <link href="/css/legal.css" rel="stylesheet">
    <link href="/css/banners.css" rel="stylesheet">
</head>
<body>
    ${nav}
    <main class="info-page">
        <section class="info-hero info-hero-compact">
            <p class="info-eyebrow">${escapeHtml(doc.eyebrow)}</p>
            <h1>${escapeHtml(doc.heading)}</h1>
            <p>${escapeHtml(doc.intro)}</p>
        </section>

        <div class="info-content legal-content">
            <p class="info-last-updated">Last updated: ${escapeHtml(LEGAL_UPDATED.text)}</p>${sections}
            <aside class="legal-note">
                <strong>${escapeHtml(doc.note.title)}</strong>
                <p>${escapeHtml(doc.note.text)}</p>
            </aside>
        </div>
    </main>
    ${footer}
</body>
</html>`;
}

// The page file sets the public cache rule (applyPublicCache) before calling this.
export function renderLegalPage(res, options) {
    res.send(legalPageHtml({ ...options, policy: options.policy || getRetentionPolicy() }));
}
