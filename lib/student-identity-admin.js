// The admin corrects a student's username or university e-mail (never the password): the form action and the small form in each row.
// The rules live in lib/user-admin-store.js (`updateStudentIdentity`); this file reads the form and writes plain sentences.
import { escapeHtml } from './html.js';
import { normalizeUsername, normalizeUniversityEmail } from './student-profile.js';

export const IDENTITY_ACTION = 'edit-identity';

/**
 * Run the form. `body.username` is the current username, `body.newUsername` / `body.newEmail` the wanted ones (blank = keep).
 * `support` (optional) moves the student's support chats to the new username. Returns { message, messageType }.
 */
export async function runIdentityAction(store, support, body, actor) {
    const current = normalizeUsername(body?.username);
    const wantedName = typeof body?.newUsername === 'string' && body.newUsername.trim() ? normalizeUsername(body.newUsername) : null;
    const rawEmail = typeof body?.newEmail === 'string' ? body.newEmail.trim() : '';
    const wantedEmail = rawEmail ? normalizeUniversityEmail(rawEmail) : undefined;
    if (!current) return { message: 'The requested user action is invalid.', messageType: 'error' };
    if (typeof body?.newUsername === 'string' && body.newUsername.trim() && !wantedName) {
        return { message: 'A username is 3 to 32 characters: letters, numbers, dot, dash or underscore.', messageType: 'error' };
    }
    if (rawEmail && !wantedEmail) return { message: 'Enter a valid e-mail address.', messageType: 'error' };
    try {
        const result = await store.updateStudentIdentity(current, { username: wantedName || undefined, email: wantedEmail });
        if (result.status === 'missing') return { message: 'That student account could not be found.', messageType: 'error' };
        if (result.status === 'username_taken') return { message: 'Another student already uses this username.', messageType: 'error' };
        if (result.status === 'email_taken') return { message: 'Another student already uses this e-mail address.', messageType: 'error' };
        if (result.status === 'unchanged') return { message: 'Nothing was changed.', messageType: 'success' };
        if (result.nameChanged && support?.renameStudent) await Promise.resolve(support.renameStudent(current, result.username)).catch(error => console.error('Support chat rename failed:', error));
        const changes = [result.nameChanged ? `username ${current} → ${result.username}` : '', result.emailChanged ? 'university e-mail' : ''].filter(Boolean).join(', ');
        await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'student_identity_changed', severity: 'warning', actor, detail: `Admin changed ${changes} of a student account.` })).catch(() => {});
        return { message: `Saved (${changes}).` + (result.nameChanged ? ' The student was signed out and signs in with the new username.' : ''), messageType: 'success' };
    } catch (error) {
        console.error('Student identity change failed:', error);
        return { message: 'The details could not be saved. Nothing was changed; try again.', messageType: 'error' };
    }
}

/** The collapsed "Edit details" form of one row. `fields` are the hidden filter fields the page keeps between actions. */
export function identityForm(user, fields = '') {
    return `<details class="admin-rename"><summary class="admin-secondary-button">Edit details</summary>
        <form method="POST" action="/team/admin/users" class="admin-identity-form" onsubmit="return confirm('Save these details? If the username changes, the student is signed out.')">
            ${fields}<input type="hidden" name="action" value="${IDENTITY_ACTION}"><input type="hidden" name="username" value="${escapeHtml(user.username)}">
            <label>Username<input name="newUsername" maxlength="32" minlength="3" pattern="[A-Za-z0-9._\\-]{3,32}" value="${escapeHtml(user.username)}" required></label>
            <label>University e-mail<input name="newEmail" type="email" maxlength="254" value="${escapeHtml(user.university_email || '')}"></label>
            <p class="admin-field-hint">Changing the username signs the student out. Passwords cannot be changed here.</p>
            <button class="admin-button" type="submit">Save details</button>
        </form></details>`;
}
