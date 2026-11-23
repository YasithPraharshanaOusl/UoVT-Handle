// Sign-up: a suggested university e-mail under the e-mail box, worked out from the index number, for the home university only.
//   BST/20/B1/18 -> bst20b118@<domain>        20456879 -> 20456879@<domain>
// The domain is the HOME_EMAIL_DOMAIN setting, handed to the page as data-domain on the suggestion box. With no domain set, nothing is suggested.
// It is only a suggestion: nothing is filled until the student presses the button, and it disappears when the campus is not the home university.
(function initializeEmailHint() {
    // The same shape the server accepts for an index number (letters, numbers, slash, hyphen; 3 to 32 characters).
    function suggest(indexNo, domain) {
        const host = String(domain || '').trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) return '';
        const text = String(indexNo || '').trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9/-]{2,31}$/.test(text)) return '';
        return text.replace(/[^A-Z0-9]/g, '').toLowerCase() + '@' + host;
    }
    if (typeof window !== 'undefined') window.ullmsEmailFromIndex = suggest;

    const index = document.getElementById('universityIndexNo');
    const email = document.getElementById('universityEmail');
    const university = document.getElementById('universityId');
    const box = document.querySelector('[data-email-suggest]');
    if (!index || !email || !university || !box) return;
    const button = box.querySelector('[data-email-suggest-use]');
    if (!button) return;

    function isHome() { return university.selectedOptions[0]?.dataset.home === '1'; }

    function update() {
        const wanted = isHome() ? suggest(index.value, box.dataset.domain) : '';
        const show = Boolean(wanted) && email.value.trim().toLowerCase() !== wanted;
        box.hidden = !show;
        button.textContent = show ? wanted : '';
        button.dataset.value = wanted;
    }

    button.addEventListener('click', () => {
        email.value = button.dataset.value || '';
        email.dispatchEvent(new Event('input', { bubbles: true }));
        email.focus();
        update();
    });
    index.addEventListener('input', update);
    email.addEventListener('input', update);
    university.addEventListener('change', update);
    // A browser that restores the form after Back or fills it in itself does not send an input event.
    window.addEventListener('pageshow', update);
    update();
})();
