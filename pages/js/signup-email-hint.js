// Sign-up: a suggested university e-mail under the e-mail box, worked out from the index number, for UoVT students only.
//   BST/20/B1/18 -> bst20b118@uovt.ac.lk        20456879 -> 20456879@uovt.ac.lk
// It is only a suggestion: nothing is filled until the student presses the button, and it disappears when the campus is not UoVT.
(function initializeEmailHint() {
    const DOMAIN = 'uovt.ac.lk';

    // The same shape the server accepts for an index number (letters, numbers, slash, hyphen; 3 to 32 characters).
    function suggest(indexNo) {
        const text = String(indexNo || '').trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9/-]{2,31}$/.test(text)) return '';
        return text.replace(/[^A-Z0-9]/g, '').toLowerCase() + '@' + DOMAIN;
    }
    if (typeof window !== 'undefined') window.uovtEmailFromIndex = suggest;

    const index = document.getElementById('universityIndexNo');
    const email = document.getElementById('universityEmail');
    const university = document.getElementById('universityId');
    const box = document.querySelector('[data-email-suggest]');
    if (!index || !email || !university || !box) return;
    const button = box.querySelector('[data-email-suggest-use]');
    if (!button) return;

    function isUovt() { return university.selectedOptions[0]?.dataset.uovt === '1'; }

    function update() {
        const wanted = isUovt() ? suggest(index.value) : '';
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
