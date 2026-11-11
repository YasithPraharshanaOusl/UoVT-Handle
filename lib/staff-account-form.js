import { escapeHtml } from './html.js';

// Strength hint for the new password. Advice only: the real rules stay on the server (lib/staff-credentials.js).
// This function is also written into the page (`.toString()`), so the code that is tested is the code the browser runs.
// Returns { level: 0..3, text } — 0 not acceptable yet, 1 acceptable, 2 good, 3 strong. Never sends the password anywhere.
export function passwordStrength(password, username) {
    var value = String(password == null ? '' : password);
    var name = String(username == null ? '' : username).toLowerCase();
    if (!value) return { level: 0, text: '' };
    if (value.length < 12) return { level: 0, text: 'Too short: ' + (12 - value.length) + ' more character' + (12 - value.length === 1 ? '' : 's') + ' needed.' };
    if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return { level: 0, text: 'Add at least one letter and one digit.' };
    var distinct = {};
    for (var i = 0; i < value.length; i += 1) distinct[value.charAt(i)] = true;
    if (Object.keys(distinct).length <= 3 || /^(?:0123456789|1234567890)+\d*$/.test(value)) return { level: 0, text: 'Too easy to guess: avoid repeated characters and number runs.' };
    var lower = value.toLowerCase();
    if (value.length <= 16 && /password|passw0rd|qwerty|letmein|welcome|iloveyou|changeme|admin|abc123|123456/.test(lower)) return { level: 0, text: 'Too easy to guess: avoid common words and number runs.' };
    if (name.length >= 4 && value.toLowerCase().indexOf(name) !== -1) return { level: 0, text: 'Do not put your username inside the password.' };
    if (value.length >= 16 && Object.keys(distinct).length >= 9) return { level: 3, text: 'Strong password.' };
    if (value.length >= 14) return { level: 2, text: 'Good password. A longer phrase is stronger still.' };
    return { level: 1, text: 'Acceptable. A longer phrase (16+ characters) is stronger.' };
}

// The two small helpers of the form, as plain browser code (no frameworks): show/hide buttons and the live hints.
function staffFormBehaviour(strength) {
    var forms = document.querySelectorAll('form[data-staff-account]');
    Array.prototype.forEach.call(forms, function (form) {
        Array.prototype.forEach.call(form.querySelectorAll('[data-staff-toggle]'), function (button) {
            var input = document.getElementById(button.getAttribute('aria-controls'));
            if (!input) return;
            button.addEventListener('click', function () {
                var show = input.type === 'password';
                input.type = show ? 'text' : 'password';
                button.textContent = show ? 'Hide' : 'Show';
                button.setAttribute('aria-pressed', String(show));
            });
        });
        var next = form.querySelector('#password'), again = form.querySelector('#confirm'), user = form.querySelector('#username');
        var hint = form.querySelector('[data-staff-strength]'), match = form.querySelector('[data-staff-match]');
        if (!next || !hint) return;
        function showStrength() {
            var result = strength(next.value, user ? user.value : '');
            hint.textContent = result.text;
            hint.setAttribute('data-level', String(result.level));
            if (again && match) showMatch();
        }
        function showMatch() {
            match.textContent = !again.value ? '' : again.value === next.value ? 'The two passwords are the same.' : 'The two passwords are not the same yet.';
            match.setAttribute('data-same', String(Boolean(again.value) && again.value === next.value));
        }
        next.addEventListener('input', showStrength);
        if (user) user.addEventListener('input', showStrength);
        if (again && match) again.addEventListener('input', showMatch);
    });
}

// The page script, built once from the two functions above.
export const STAFF_FORM_SCRIPT = `(${staffFormBehaviour.toString()})(${passwordStrength.toString()});`;

// The "choose your own sign-in details" form, shared by /team/admin/account and /team/develop/account.
// `cls` carries the class names of the space it is drawn in, so the form follows that space's stylesheet and theme tokens.
export function staffAccountForm({ action, username = '', forced = false, messages = [], withToken = false, cls }) {
    const alerts = messages.map(text => `<p class="${cls.alert}" role="alert">${escapeHtml(text)}</p>`).join('');
    const intro = forced
        ? 'You signed in with the default details from the server settings. Choose your own username and password now — nothing else opens until you do.'
        : 'Change your sign-in username and password. All your sessions end after the change and you sign in again with the new details.';
    // Label and control side by side inside one group, in both spaces (a button must not sit inside a <label>).
    const field = (id, label, type, extra = '', after = '') => `<div class="${cls.field}"><label for="${id}">${label}</label>${type === 'password' && id !== 'verifyToken'
        ? `<div class="staff-password-row"><input class="${cls.input}" id="${id}" name="${id}" type="password" ${extra} required><button class="staff-show-password" type="button" data-staff-toggle aria-controls="${id}" aria-pressed="false">Show</button></div>`
        : `<input class="${cls.input}" id="${id}" name="${id}" type="${type}" ${extra} required>`}${after}</div>`;
    return `<section class="${cls.card}"><p class="${cls.note}">${intro}</p>${alerts}
    <form action="${escapeHtml(action)}" method="POST" autocomplete="off" data-staff-account>
        ${field('currentPassword', 'Current password', 'password', 'autocomplete="current-password"')}
        ${field('username', 'New username', 'text', `value="${escapeHtml(forced ? '' : username)}" autocomplete="off" minlength="4" maxlength="40"`)}
        ${field('password', 'New password (12+ characters, letters and digits)', 'password', 'autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="staffStrength"', '<p class="staff-hint" id="staffStrength" data-staff-strength data-level="0" role="status" aria-live="polite"></p>')}
        ${field('confirm', 'New password again', 'password', 'autocomplete="new-password" minlength="12" maxlength="128" aria-describedby="staffMatch"', '<p class="staff-hint" id="staffMatch" data-staff-match data-same="false" role="status" aria-live="polite"></p>')}
        ${withToken ? field('verifyToken', 'Verification token', 'password', 'autocomplete="off"') : ''}
        <button class="${cls.button}" type="submit">Save new details</button>
    </form><script>${STAFF_FORM_SCRIPT}</script></section>`;
}

// What the form asks before the service is called: the two new passwords must match.
export function formProblems(body) {
    return body?.password !== body?.confirm ? ['The two new passwords are not the same.'] : [];
}
