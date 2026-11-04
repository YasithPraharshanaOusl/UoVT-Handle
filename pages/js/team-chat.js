// Staff conversation page: sends replies without reloading and picks up new messages.
// Polls every 5 s while the tab is visible, every 30 s when hidden.
(() => {
    const thread = document.getElementById('thread');
    const form = document.getElementById('replyForm');
    if (!thread) return;
    const id = thread.dataset.id;
    let last = Number(thread.dataset.last) || 0;
    let pollPromise = null;
    let pollTimer = null;
    thread.scrollTop = thread.scrollHeight;

    function appendMessages(html) {
        if (!html) return;
        const fragment = document.createElement('template');
        fragment.innerHTML = html;
        const seen = new Set([...thread.querySelectorAll('[data-id]')].map(node => node.dataset.id));
        [...fragment.content.children].forEach(node => {
            if (!node.dataset.id || seen.has(node.dataset.id)) return;
            seen.add(node.dataset.id);
            thread.append(node);
        });
        thread.scrollTop = thread.scrollHeight;
    }

    async function poll() {
        clearTimeout(pollTimer);
        if (pollPromise) return pollPromise;
        pollPromise = (async () => {
            try {
                const r = await fetch(`/team/support/c/${id}/poll?after=${last}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                if (r.status === 401 || r.redirected) return;
                if (!r.ok) throw new Error(`Support poll failed with ${r.status}`);
                const d = await r.json();
                appendMessages(d.html);
                if (d.last) last = Math.max(last, Number(d.last));
            } catch { /* retry on the next scheduled poll */ }
            finally {
                pollPromise = null;
                pollTimer = setTimeout(poll, document.hidden ? 30000 : 5000);
            }
        })();
        return pollPromise;
    }
    pollTimer = setTimeout(poll, 5000);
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
            if (r.ok) { body.value = ''; await poll(); }
            else form.submit();
        } catch { form.submit(); } finally { button.disabled = false; }
    });
})();
