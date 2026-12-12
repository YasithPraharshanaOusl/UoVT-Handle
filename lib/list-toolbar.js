// CTL-08 / CTL-09: Shared five-button list bar helper (Add, Edit, Delete, Delete all, Download).
// Keeps every admin and developer list consistent and ensures "Delete all" requires a typed confirmation
// and always offers a download first so data is never lost by mistake.
import { escapeHtml as e } from './html.js';

export const ADMIN_AND_DEV_LIST_AUDIT = Object.freeze([
    { id: 'admin-students', space: 'admin', label: 'Students', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'admin-representatives', space: 'admin', label: 'Representatives', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'admin-support-staff', space: 'admin', label: 'Support team', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'admin-resources', space: 'admin', label: 'Resources & links', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'admin-translations', space: 'admin', label: 'Translator', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'dev-security', space: 'developer', label: 'Security & audit log', actions: ['add', 'edit', 'delete', 'deleteAll', 'download'] },
    { id: 'dev-database', space: 'developer', label: 'Database tables & backups', actions: ['download'] }
]);

/**
 * Render a consistent list action toolbar.
 *   add:       { href, label } OR null
 *   edit:      { href, label } OR null
 *   deleteOne: { label, href } OR null
 *   deleteAll: { action, confirmWord, hiddenFields, label } OR null
 *   download:  { href, label } OR null
 */
export function listActionBar({ add = null, edit = null, deleteOne = null, deleteAll = null, download = null, style = 'admin' } = {}) {
    const primary = style === 'dev' ? 'dev-btn' : 'admin-button';
    const secondary = style === 'dev' ? 'dev-btn is-ghost' : 'admin-secondary-button';
    const danger = style === 'dev' ? 'dev-btn is-danger' : 'admin-danger-button';

    const items = [];
    if (add) {
        items.push(`<a class="${primary}" href="${e(add.href)}" data-list-action="add">${e(add.label || 'Add')}</a>`);
    }
    if (edit) {
        items.push(`<a class="${secondary}" href="${e(edit.href)}" data-list-action="edit">${e(edit.label || 'Edit')}</a>`);
    }
    if (deleteOne) {
        items.push(`<a class="${secondary}" href="${e(deleteOne.href)}" data-list-action="delete">${e(deleteOne.label || 'Delete')}</a>`);
    }
    if (download) {
        items.push(`<a class="${secondary}" href="${e(download.href)}" download data-list-action="download">${e(download.label || 'Download CSV')}</a>`);
    }
    if (deleteAll) {
        const word = deleteAll.confirmWord || 'DELETE ALL';
        const hidden = Object.entries(deleteAll.hiddenFields || {})
            .map(([k, v]) => `<input type="hidden" name="${e(k)}" value="${e(v)}">`).join('');
        const backupFirst = download
            ? `<a class="${secondary}" href="${e(download.href)}" download>Download a copy first</a>`
            : '';
        items.push(`<details class="admin-list-delete-all" data-list-action="delete-all">
            <summary class="${danger}">${e(deleteAll.label || 'Delete all')}</summary>
            <div class="admin-list-delete-box">
                <p>This cannot be undone. ${download ? 'Download a backup before removing everything.' : 'Type the confirmation word to continue.'}</p>
                ${backupFirst}
                <form method="POST" action="${e(deleteAll.action)}" class="admin-inline-form">
                    ${hidden}
                    <label>Type ${e(word)} to confirm<input name="confirmation" autocomplete="off" required pattern="${e(word)}" placeholder="${e(word)}"></label>
                    <button class="${danger}" type="submit">${e(deleteAll.submitLabel || deleteAll.label || 'Confirm delete all')}</button>
                </form>
            </div>
        </details>`);
    }
    if (!items.length) return '';
    return `<div class="admin-list-toolbar" data-list-controls="true" role="toolbar" aria-label="List controls">${items.join('')}</div>`;
}
