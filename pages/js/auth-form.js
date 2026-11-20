// Student sign-in and sign-up pages: a Show / Hide button on password fields and a live "passwords match" hint.
(function initializeAuthForm() {
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
        const input = document.getElementById(button.getAttribute('aria-controls'));
        if (!input) return;
        const label = document.querySelector('label[for="' + input.id + '"]');
        const name = label ? label.firstChild.textContent.trim().toLowerCase() : 'password';
        button.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.textContent = show ? 'Hide' : 'Show';
            button.setAttribute('aria-pressed', String(show));
            button.setAttribute('aria-label', (show ? 'Hide ' : 'Show ') + name);
        });
    });

    const password = document.getElementById('password');
    const confirm = document.getElementById('passwordConfirm');
    const note = document.querySelector('[data-password-match]');
    if (!password || !confirm || !note) return;
    const hint = note.textContent;
    function checkMatch() {
        if (!confirm.value) {
            note.textContent = hint;
            confirm.setCustomValidity('');
            confirm.classList.remove('is-valid', 'is-invalid');
            return;
        }
        const same = confirm.value === password.value;
        note.textContent = same ? 'Passwords match.' : 'Passwords do not match yet.';
        confirm.setCustomValidity(same ? '' : 'Passwords do not match.');
        confirm.classList.toggle('is-valid', same);
        confirm.classList.toggle('is-invalid', !same);
    }
    password.addEventListener('input', checkMatch);
    confirm.addEventListener('input', checkMatch);
})();
