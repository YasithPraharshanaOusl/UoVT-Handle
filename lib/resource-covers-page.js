// Resource Studio > Covers: counts, problem list and small generation batches. Manual covers are never replaced.
import { escapeHtml as e } from './html.js';
import { adminHead, adminTopbar } from './admin-layout.js';

const PATH = '/team/resource-studio/covers';
const LIBRARY = '/team/resource-studio/library';
const LABELS = { pending: 'Missing', generated: 'Generated', manual: 'Manual', failed: 'Failed', unsupported: 'Unsupported', fallback: 'Fallback picture' };
const OUTCOMES = { generated: 'generated', fallback: 'given a fallback picture', failed: 'failed', unsupported: 'unsupported', retained: 'kept the old cover', skipped: 'skipped' };

export function outcomeText(items) {
    const totals = {};
    for (const item of items) totals[item.status] = (totals[item.status] || 0) + 1;
    return items.length ? `${Object.entries(totals).map(([status, total]) => `${total} ${OUTCOMES[status] || status}`).join(', ')}.` : 'No links needed work.';
}

const button = (mode, after, label, id) => `<form method="POST" action="${PATH}"><input type="hidden" name="mode" value="${mode}"><input type="hidden" name="after" value="${Number(after) || 0}">${id ? `<input type="hidden" name="id" value="${Number(id)}">` : ''}<button class="admin-secondary-button">${label}</button></form>`;

async function runBatch(store, body = {}) {
    const mode = ['failed', 'unsupported', 'selected'].includes(body.mode) ? body.mode : 'missing';
    const id = Number(body.id);
    if (mode === 'selected' && !(Number.isSafeInteger(id) && id > 0)) return { note: 'Choose a link to retry.' };
    const cursor = Number(body.after);
    const after = Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0;
    const done = await store.generateResourceCoverBatch({ mode, after, ...(mode === 'selected' ? { selectedIds: [id] } : {}) });
    if (done.busy) return { note: 'Another batch is running. Try again in a minute.' };
    return { note: outcomeText(done.items), more: done.done ? '' : button(mode, done.next, 'Do the next ones') };
}

async function listing(store) {
    const [counts, issues] = await Promise.all([store.getResourceCoverCounts(), store.getResourceCoverIssues()]);
    const rows = issues.map(item => `<li class="rs-card"><strong>${e(item.title || 'Untitled')}</strong>
        <span>${e([item.host, item.kind, LABELS[item.status] || item.status].filter(Boolean).join(', '))}</span>
        <a href="${LIBRARY}?resourceSearch=${encodeURIComponent(item.title || '')}&amp;resourceCover=${encodeURIComponent(item.status)}&amp;edit=${Number(item.id)}">Set a cover by hand</a>
        ${button('selected', 0, 'Retry this one', item.id)}</li>`).join('');
    return `<div class="rs-grid rs-totals">${Object.entries(LABELS).map(([name, label]) =>
        `<a class="rs-card" href="${LIBRARY}?resourceCover=${name}"><span>${label}</span><strong>${Number(counts[name]) || 0}</strong></a>`).join('')}</div>
        <section class="rs-section"><h2>Quick actions</h2><p>Process up to two links per batch. Manual covers stay unchanged.</p>
        <div class="rs-actions">${button('missing', 0, 'Generate missing')}${button('failed', 0, 'Retry failed')}${button('unsupported', 0, 'Retry unsupported and fallback')}</div></section>
        <h2>Needs attention</h2>${rows ? `<p>Up to 100 resources</p><ul class="rs-issues">${rows}</ul>` : '<p>No cover issues to review.</p>'}`;

}

export async function coverPage(req) {
    const store = req.app.locals.portalStore;
    await store.initialize();
    let result = {};
    let content;
    try {
        if (req.method === 'POST') result = await runBatch(store, req.body);
    } catch (error) {
        console.error('Cover batch failed:', error.code || error.message);
        result = { note: 'The cover batch failed. Some covers may not have been updated.' };
    }
    try {
        content = await listing(store);
    } catch (error) {
        console.error('Cover list failed:', error.code || error.message);
        content = '<p class="admin-alert" role="alert">Cover information is unavailable right now.</p>';
    }
    return { html: `<!doctype html><html lang="en"><head>${adminHead('Covers')}<link rel="stylesheet" href="/css/resource-studio.css"></head><body>${adminTopbar('dashboard')}
        <main id="admin-main" tabindex="-1" class="admin-container rs-overview"><header class="rs-hero"><div><h1>Covers</h1><p>Choose a status to see those resources in the Library.</p></div>
        <a class="admin-button" href="${LIBRARY}#cover-management">Open cover manager</a></header>
        ${result.note ? `<p class="admin-alert" role="status">${e(result.note)}</p>` : ''}${result.more || ''}${content}</main></body></html>` };
}
