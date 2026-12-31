// Resource Studio > Covers: counts, problem list and small generation batches. Manual covers are never replaced.
import { escapeHtml as e } from './html.js';
import { adminHead, adminTopbar } from './admin-layout.js';

const PATH = '/team/resource-studio/covers';

export async function coverPage(req) {
    const store = req.app.locals.portalStore;
    await store.initialize();
    let note = '';
    let more = '';
    if (req.method === 'POST') {
        const mode = req.body?.mode === 'failed' ? 'failed' : 'missing';
        const done = await store.generateResourceCoverBatch({ mode, after: Number(req.body?.after) || 0 });
        note = done.busy ? 'Another batch is running. Try again in a minute.' : `Checked ${done.items.length} link(s).${done.done ? ' Nothing more in this list.' : ''}`;
        if (!done.busy && !done.done) more = button(mode, done.next, 'Do the next ones');
    }
    const counts = await store.getResourceCoverCounts();
    const issues = await store.getResourceCoverIssues();
    const rows = issues.map(item => `<li class="rs-card"><strong>${e(item.title)}</strong> · ${e(item.host || '')} · ${e(item.status || 'pending')}
        <a href="/team/resource-studio/library?edit=${Number(item.id)}">Edit cover</a></li>`).join('');
    return { html: `<!doctype html><html lang="en"><head>${adminHead('Covers')}<link rel="stylesheet" href="/css/resource-studio.css"></head><body>${adminTopbar('dashboard')}
        <main id="admin-main" tabindex="-1" class="admin-container rs-overview"><h1>Cover pictures</h1>
        ${note ? `<p class="admin-alert" role="status">${e(note)}</p>` : ''}${more}
        <p>${Object.entries(counts).map(([name, total]) => `${e(name)}: <strong>${Number(total)}</strong>`).join(' · ')}</p>
        ${button('missing', 0, 'Generate missing covers')}${button('failed', 0, 'Retry failed covers')}
        <h2>Need attention</h2>${rows ? `<ul>${rows}</ul>` : '<p>Nothing to fix.</p>'}</main></body></html>` };
}

function button(mode, after, label) {
    return `<form method="POST" action="${PATH}"><input type="hidden" name="mode" value="${mode}"><input type="hidden" name="after" value="${Number(after) || 0}"><button class="admin-secondary-button">${label}</button></form>`;
}
