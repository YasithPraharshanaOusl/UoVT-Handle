import { escapeHtml } from './html.js';

// The "choose your own sign-in details" form, shared by /team/admin/account and /team/develop/account.
// `cls` carries the class names of the space it is drawn in, so the form follows that space's stylesheet and theme tokens.
export function staffAccountForm({ action, username = '', forced = false, messages = [], withToken = false, cls }) {
    const alerts = messages.map(text => `<p class="${cls.alert}" role="alert">${escapeHtml(text)}</p>`).join('');
    const intro = forced
        ? 'You signed in with the default details from the server settings. Choose your own username and password now — nothing else opens until you do.'
        : 'Change your sign-in username and password. All your sessions end after the change and you sign in again with the new details.';
    // `cls.split` is for the admin stylesheet (label and input side by side inside one group); the developer one wraps the input in its label.
    const field = (id, label, type, extra = '') => cls.split
        ? `<div class="${cls.field}"><label for="${id}">${label}</label><input class="${cls.input}" id="${id}" name="${id}" type="${type}" ${extra} required></div>`
        : `<label class="${cls.field}" for="${id}">${label}
        <input class="${cls.input}" id="${id}" name="${id}" type="${type}" ${extra} required></label>`;
    return `<section class="${cls.card}"><p class="${cls.note}">${intro}</p>${alerts}
    <form action="${escapeHtml(action)}" method="POST" autocomplete="off">
        ${field('currentPassword', 'Current password', 'password', 'autocomplete="current-password"')}
        ${field('username', 'New username', 'text', `value="${escapeHtml(forced ? '' : username)}" autocomplete="off" minlength="4" maxlength="40"`)}
        ${field('password', 'New password (12+ characters, letters and digits)', 'password', 'autocomplete="new-password" minlength="12" maxlength="128"')}
        ${field('confirm', 'New password again', 'password', 'autocomplete="new-password" minlength="12" maxlength="128"')}
        ${withToken ? field('verifyToken', 'Verification token', 'password', 'autocomplete="off"') : ''}
        <button class="${cls.button}" type="submit">Save new details</button>
    </form></section>`;
}

// What the form asks before the service is called: the two new passwords must match.
export function formProblems(body) {
    return body?.password !== body?.confirm ? ['The two new passwords are not the same.'] : [];
}
