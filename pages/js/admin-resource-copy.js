document.addEventListener('click', async event => {
    const button = event.target.closest('[data-p3-copy-url]');
    if (!button) return;
    const status = document.querySelector('[data-p3-copy-status]');
    if (!status) return;
    try {
        await navigator.clipboard.writeText(button.dataset.p3CopyUrl);
        status.textContent = 'Resource link copied.';
    } catch {
        status.textContent = 'Copy unavailable. Use the Open link button and copy the address from the browser.';
    }
    status.hidden = false;
});
