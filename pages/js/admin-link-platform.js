import { detectResourcePlatform } from './resource-link-platform.js';
const labels = { yt: 'YouTube', drive: 'Google Drive', telegram: 'Telegram', whatsapp: 'WhatsApp' };
document.querySelectorAll('form').forEach(form => {
    const address = form.querySelector('[name="url"], [name="linkUrl"]');
    const type = form.querySelector('[name="linkType"]');
    if (!address || !type) return;
    const note = form.querySelector('[data-platform-status]');
    function update(resetUnknown = false) {
        const detected = detectResourcePlatform(address.value);
        const next = detected || (resetUnknown ? 'default' : type.value);
        if (next && type.value !== next) {
            type.value = next;
            type.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (note) note.textContent = detected ? labels[detected] + ' detected from the address.' : 'Other or unrecognized address — choose a link type.';
    }
    address.addEventListener('input', () => update(true));
    type.addEventListener('change', () => update());
    form.closest('.am-drawer')?.addEventListener('drawer-filled', () => update());
    update();
});
