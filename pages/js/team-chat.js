// Staff conversation page: sends replies without reloading and picks up new messages.
// Polls every 5 s while the tab is visible, every 30 s when hidden.
(() => {
    const thread = document.getElementById('thread');
    const form = document.getElementById('replyForm');
    if (!thread) return;
    const id = thread.dataset.id;
    let last = Number(thread.dataset.last) || 0;
    thread.scrollTop = thread.scrollHeight;
    async function poll() {
        try {
            const r = await fetch(`/team/support/c/${id}/poll?after=${last}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
            if (r.status === 401 || r.redirected) return;
            const d = await r.json();
            if (d.html) { thread.insertAdjacentHTML('beforeend', d.html); thread.scrollTop = thread.scrollHeight; }
            if (d.last) last = d.last;
        } catch { /* retry */ }
        setTimeout(poll, document.hidden ? 30000 : 5000);
    }
    setTimeout(poll, 5000);
    const pick = document.getElementById('cannedPick');
    const body = document.getElementById('replyBody');
    if (pick && body) pick.addEventListener('change', () => { if (pick.value) { body.value = pick.value; body.focus(); } });
    if (form) form.addEventListener('submit', async event => {
        event.preventDefault();
        const data = new URLSearchParams(new FormData(form));
        const button = form.querySelector('button[type=submit]');
        button.disabled = true;
        try {
            const r = await fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'fetch', Accept: 'application/json' }, body: data });
            if (r.ok) { body.value = ''; poll.skip = true; const p = await fetch(`/team/support/c/${id}/poll?after=${last}`, { credentials: 'same-origin' }); const d = await p.json(); if (d.html) thread.insertAdjacentHTML('beforeend', d.html); if (d.last) last = d.last; thread.scrollTop = thread.scrollHeight; }
            else form.submit();
        } catch { form.submit(); } finally { button.disabled = false; }
    });
})();
