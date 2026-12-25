// The personal recovery e-mail on the student's account: the settings form (Password & security tab) and the change itself.
// A password reset link goes to this address when it is set, so it must be a different mailbox from the university e-mail.
// Changing it needs the current password, so a stolen session alone cannot point reset links somewhere else.
// No page, request or database here: the page passes in what it has, so this can be tested on its own.

// The rules (below) are used by sign-up through validateStudentProfile; `requireRecovery` is true only there, where the recovery e-mail is
// compulsory. Anywhere else it is optional, and it is part of the profile only when the form sent it, so saving a profile never wipes a
// recovery e-mail that the form did not carry.

/** The personal recovery e-mail: '' when left empty, null when it is not an address, the cleaned address otherwise (same rule as the university e-mail). */
export function normalizeRecoveryEmail(value) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    if (!email) return '';
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** The message for a recovery e-mail that cannot be used, or '' when it is fine (it must be a different address from the university e-mail). */
export function checkRecoveryEmail(recoveryEmail, universityEmail, required = false) {
    if (recoveryEmail === null) return 'Enter a valid personal recovery e-mail address' + (required ? '.' : ', or leave it blank.');
    if (!recoveryEmail) return required ? 'Enter your personal recovery e-mail address. It is used to send a password reset link if you ever lose access to your university e-mail.' : '';
    if (recoveryEmail === universityEmail) return 'The recovery e-mail must be a different, personal e-mail address, not your university e-mail.';
    return '';
}

/** From a form body: { error } for the student, or { profile } to spread into the profile ({} when the form did not carry the field). */
export function readRecoveryEmail(body, universityEmail, required = false) {
    const recoveryEmail = normalizeRecoveryEmail(body?.recoveryEmail);
    const error = checkRecoveryEmail(recoveryEmail, universityEmail, required);
    if (error) return { error };
    return { profile: required || body?.recoveryEmail !== undefined ? { recoveryEmail: recoveryEmail || null } : {} };
}

/** The recovery e-mail form. `typed` is what the student typed when the last try failed, `current` is the saved address (or empty). */
export function renderRecoveryEmailForm({ current = '', typed, error = '', saved = false, escapeHtml }) {
    const note = (text, ok) => text ? `<p class="${ok ? 'auth-success' : 'auth-message'}" role="${ok ? 'status' : 'alert'}">${escapeHtml(text)}</p>` : '';
    const shown = escapeHtml(String(typed ?? current ?? ''));
    return `
        ${note(saved ? 'Your recovery e-mail was saved.' : '', true)}
        ${note(error, false)}
        <form action="/account/settings?tab=security" method="POST" data-recovery-form>
            <input type="hidden" name="section" value="recovery">
            <fieldset class="settings-fieldset">
                <legend>Recovery e-mail</legend>
                <p class="settings-section-help">${current
                    ? 'If you forget your password, the reset link is sent to this personal e-mail address instead of your university e-mail.'
                    : 'You have not added a recovery e-mail yet, so reset links go to your university e-mail. Add a personal e-mail you check often (it must be different from your university e-mail).'}</p>
                <div class="signup-grid settings-form-grid">
                    <div class="form-group form-group-wide"><label for="recoveryEmail">Personal recovery e-mail</label>
                        <input type="email" id="recoveryEmail" name="recoveryEmail" maxlength="254" autocomplete="off" value="${shown}" placeholder="you@gmail.com" aria-describedby="recovery-email-help">
                        <small id="recovery-email-help" class="field-help">Leave it blank to remove your recovery e-mail.</small></div>
                    <div class="form-group form-group-wide"><label for="recoveryPassword">Current password</label>
                        <input type="password" id="recoveryPassword" name="currentPassword" autocomplete="current-password" maxlength="128" required aria-describedby="recovery-password-help">
                        <small id="recovery-password-help" class="field-help">Confirm your current password to change your recovery e-mail.</small></div>
                </div>
            <button type="submit">Save recovery e-mail</button>
            </fieldset>
        </form>`;
}

/**
 * Saves a new recovery e-mail. Gives { error } with a message for the student, or { saved: true }.
 * `passwordOk` is the page's own check of the current password; `universityEmail` is the address the recovery e-mail must differ from.
 */
export async function changeRecoveryEmail({ store, username, universityEmail, body, passwordOk }) {
    const recoveryEmail = normalizeRecoveryEmail(body?.recoveryEmail);
    if (!passwordOk) return { error: 'The current password is not correct.' };
    const problem = checkRecoveryEmail(recoveryEmail, String(universityEmail || '').toLowerCase(), false);
    if (problem) return { error: problem };
    const updated = await store.updateRecoveryEmail(username, recoveryEmail);
    return updated ? { saved: true } : { error: 'Your account could not be found. Please log in again.' };
}
