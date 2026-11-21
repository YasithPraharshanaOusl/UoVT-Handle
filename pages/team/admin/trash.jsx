// Recycle bin: what an admin deleted stays here for 30 days. Put it back, delete it for good, or empty the bin.
// What is kept and how it is put back lives in lib/trash-store.js and lib/trash-sql.js.
import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { recordAdminAudit } from '../../../lib/admin-audit.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { icon } from '../../../lib/admin-ui.js';
import { pageHeader, flash } from '../../../lib/admin-sections.js';
import { toolbar, listBlock, listRow } from '../../../lib/admin-org-pages.js';
import { TRASH_KINDS, restoreNote } from '../../../lib/trash-store.js';
import { TRASH_DAYS } from '../../../lib/trash-sql.js';

const BASE = '/team/admin/trash';
const REASONS = {
    parent: 'it belonged to something that was deleted too (for example its university, faculty, department or category). Restore that first.',
    exists: 'something with the same name or address exists again. Rename or delete that one first.',
    missing: 'it was already restored or removed.',
    unknown: 'this kind of item cannot be restored.'
};
const stamp = value => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const parseIds = value => (Array.isArray(value) ? value : String(value || '').split(',')).map(Number).filter(Number.isInteger);

async function runAction(store, body, actor) {
    const action = body?.action;
    if (action === 'restore') {
        const ids = parseIds(body.ids || body.id);
        if (!ids.length) return { message: 'Choose something to restore.', messageType: 'error' };
        const restored = []; const failed = [];
        for (const id of ids) {
            const result = await store.restoreTrash(id);
            if (result.ok) restored.push(result); else failed.push(`"${result.label || 'This item'}" could not be restored: ${REASONS[result.reason] || REASONS.missing}`);
        }
        const notes = [...new Set(restored.map(item => restoreNote(item.kind)).filter(Boolean))];
        const done = restored.length ? `Restored ${restored.length === 1 ? `"${restored[0].label}"` : restored.length + ' items'}. ${notes.join(' ')}` : '';
        return { message: [done, ...failed].filter(Boolean).join(' ').trim(), messageType: failed.length && !restored.length ? 'error' : 'success' };
    }
    if (action === 'delete-forever') {
        const removed = await store.deleteTrashForever(parseIds(body.ids || body.id));
        return removed ? { message: `${removed} item${removed === 1 ? '' : 's'} deleted for good.`, messageType: 'success' } : { message: 'Nothing was deleted.', messageType: 'error' };
    }
    if (action === 'empty') {
        const removed = await store.emptyTrash();
        return { message: removed ? `The Recycle bin was emptied (${removed} item${removed === 1 ? '' : 's'} deleted for good).` : 'The Recycle bin is already empty.', messageType: 'success' };
    }
    return { message: 'That action is not known.', messageType: 'error' };
}

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.settings.manage')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
        await store.initialize();
        if (req.method === 'POST') {
            const actor = await adminUsername(store) || 'admin';
            const { message, messageType } = await runAction(store, req.body, actor);
            await recordAdminAudit(store, 'trash', req.body, { message, messageType }, actor);
            return res.redirect(303, `${BASE}?` + new URLSearchParams({ done: message, type: messageType === 'error' ? 'error' : 'success' }).toString());
        }
        const items = await store.listTrash();
        const message = typeof req.query.done === 'string' ? req.query.done.slice(0, 500) : '';
        const messageType = req.query.type === 'error' ? 'error' : 'success';
        const rows = items.map(item => {
            const spec = TRASH_KINDS[item.kind] || { label: item.kind };
            const left = Math.max(0, Math.ceil((new Date(item.expires_at).getTime() - Date.now()) / 86400000));
            return listRow({
                title: item.label || '(no name)',
                sub: `Deleted ${stamp(item.deleted_at)} · removed for good in ${left} day${left === 1 ? '' : 's'}`,
                pills: `<span class="am-pill">${escapeHtml(spec.label)}</span>`,
                search: `${item.label} ${spec.label}`,
                data: { kind: item.kind },
                actions: `<form method="POST" action="${BASE}"><input type="hidden" name="action" value="restore"><input type="hidden" name="id" value="${escapeHtml(String(item.id))}"><button class="admin-secondary-button" type="submit">Restore</button></form>
                    <form method="POST" action="${BASE}" data-confirm="Delete &quot;${escapeHtml(item.label)}&quot; for good? It cannot be restored after this."><input type="hidden" name="action" value="delete-forever"><input type="hidden" name="id" value="${escapeHtml(String(item.id))}"><button class="admin-danger-button" type="submit">${icon('trash', 14)}<span>Delete forever</span></button></form>`
            });
        });
        const filters = [{ key: 'kind', label: 'Type', all: 'All types', options: Object.entries(TRASH_KINDS).map(([value, spec]) => `<option value="${value}">${escapeHtml(spec.label)}</option>`).join('') }];
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Recycle bin')}
</head>
<body>
    ${adminTopbar('trash')}
    <main id="admin-main" tabindex="-1" class="admin-container">
        ${pageHeader({
            title: 'Recycle bin',
            intro: `Things you delete wait here for ${TRASH_DAYS} days, so a mistake can be undone. After that they are removed for good. Students' accounts are never kept here.`,
            actions: items.length ? `<form method="POST" action="${BASE}" data-confirm="Empty the Recycle bin? Everything in it is deleted for good."><input type="hidden" name="action" value="empty"><button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Empty Recycle bin</span></button></form>` : ''
        })}
        ${flash(message, messageType)}
        ${toolbar({ placeholder: 'Search deleted items', filters, noun: 'deleted items' })}
        ${listBlock({ rows, emptyHtml: 'The Recycle bin is empty. When you delete a link, announcement, university, faculty, department, degree or category it will wait here.', pageSize: 30 })}
    </main>
</body>
</html>`);
    } catch (error) {
        console.error('Recycle bin page failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'trash', requestId: req.id, message: 'The Recycle bin is not available right now. Please try again in a moment.' }));
    }
}
