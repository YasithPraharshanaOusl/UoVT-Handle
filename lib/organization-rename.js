// Renaming a university, a faculty or a department from the admin pages: the form action and the small form drawn in each row.
// Only the name changes (the store keeps every id, so students, resources and degree courses stay attached).
import { escapeHtml } from './html.js';
import { parseId, cleanString } from './api-validate.js';

export const RENAME_ACTION = 'rename-organization';
const KINDS = { university: ['University', 100], faculty: ['Faculty', 100], department: ['Department', 100] };

/** Run the form. Returns { message, messageType }; one plain sentence, never an error text. `actor` is written to the audit trail. */
export async function runRenameAction(store, body, actor) {
    const kind = Object.hasOwn(KINDS, body?.kind) ? body.kind : null;
    const id = parseId(body?.id);
    const [label, max] = kind ? KINDS[kind] : ['Name', 100];
    const name = cleanString(body?.name, max);
    if (!kind || !id || !name || name.length < 2) return { message: `Enter a ${label.toLowerCase()} name of 2 to ${max} characters.`, messageType: 'error' };
    try {
        const outcome = await store.renameOrganization(kind, id, name);
        if (outcome === 'duplicate') return { message: `Another ${label.toLowerCase()} here already uses this name.`, messageType: 'error' };
        if (outcome !== 'ok') return { message: `${label} was not found.`, messageType: 'error' };
        await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'organization_renamed', actor, detail: `${label} ${id} renamed to "${name}".` })).catch(() => {});
        return { message: `${label} renamed to "${name}". Students and resources stay attached.`, messageType: 'success' };
    } catch (error) {
        console.error('Organization rename failed:', error);
        return { message: 'The name could not be saved. Nothing was changed; try again.', messageType: 'error' };
    }
}

/** The rename form of one row: a collapsed "Rename" that opens a one-line form. */
export function renameForm(kind, row, action) {
    const [label, max] = KINDS[kind];
    return `<details class="admin-rename"><summary class="admin-secondary-button">Rename</summary>
        <form method="POST" action="${escapeHtml(action)}" class="admin-inline-category-form">
            <input type="hidden" name="action" value="${RENAME_ACTION}"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="id" value="${escapeHtml(String(row.id))}">
            <label>${label} name<input name="name" maxlength="${max}" minlength="2" value="${escapeHtml(row.name)}" required></label>
            <button class="admin-button" type="submit">Save name</button>
        </form></details>`;
}
