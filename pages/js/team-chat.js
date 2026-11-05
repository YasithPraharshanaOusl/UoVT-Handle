// Staff conversation page: sends replies without reloading and picks up new messages.
// Polls every 5 s while the tab is visible, every 30 s when hidden. Keeps the reader's place when they scroll up.
(() => {
    const thread = document.getElementById('thread');
    const form = document.getElementById('replyForm');
    if (!thread) return;
    const id = thread.dataset.id;
    const chip = document.getElementById('statusChip');
    const closedNote = document.getElementById('closedNote');
    const body = document.getElementById('replyBody');
    const counter = document.getElementById('replyCount');
    const pick = document.getElementById('cannedPick');
    let last = Number(thread.dataset.last) || 0;
    let pollPromise = null;
    let pollTimer = null;
    const nearBottom = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
    const toBottom = () => { thread.scrollTop = thread.scrollHeight; };
    toBottom();

    function appendMessages(html) {
        if (!html) return;
        const stick = nearBottom();
        const fragment = document.createElement('template');
        fragment.innerHTML = html;
        const seen = new Set([...thread.querySelectorAll('[data-id]')].map(node => node.dataset.id));
        let added = 0;
        [...fragment.content.children].forEach(node => {
            if (!node.dataset.id || seen.has(node.dataset.id)) return;
            seen.add(node.dataset.id);
            thread.append(node);
            added++;
        });
        if (added && stick) toBottom();
    }

    function applyStatus(data) {
        if (!data.status) return;
        if (chip) { chip.textContent = data.label || data.status; chip.className = 'team-chip s-' + data.status; }
        const closed = data.status === 'closed';
        if (form) form.hidden = closed;
        if (closedNote) closedNote.hidden = !closed;
    }

    async function poll() {
        clearTimeout(pollTimer);
        if (pollPromise) return pollPromise;
        pollPromise = (async () => {
            try {
                const r = await fetch(`/team/support/c/${id}/poll?after=${last}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                if (r.status === 401 || r.redirected) { location.href = '/team/support/login'; return; }
                if (!r.ok) throw new Error(`Support poll failed with ${r.status}`);
                const d = await r.json();
                appendMessages(d.html);
                applyStatus(d);
                if (d.last) last = Math.max(last, Number(d.last));
                if (window.teamRefreshTimes) window.teamRefreshTimes(thread);
            } catch { /* retry on the next scheduled poll */ }
            finally {
                pollPromise = null;
                pollTimer = setTimeout(poll, document.hidden ? 30000 : 5000);
            }
        })();
        return pollPromise;
    }
    pollTimer = setTimeout(poll, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

    function updateCount() { if (counter && body) counter.textContent = `${body.value.length} / 1000 · Ctrl+Enter to send`; }
    if (body) body.addEventListener('input', updateCount);
    // A saved reply is added where the cursor is; it never wipes what the staff member already typed.
    if (pick && body) pick.addEventListener('change', () => {
        if (!pick.value) return;
        const start = body.selectionStart ?? body.value.length, end = body.selectionEnd ?? start;
        const text = (body.value.slice(0, start) && !/\s$/.test(body.value.slice(0, start)) ? ' ' : '') + pick.value;
        body.value = (body.value.slice(0, start) + text + body.value.slice(end)).slice(0, 1000);
        pick.value = '';
        body.focus(); updateCount();
    });
    if (form) {
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!body.value.trim()) return;
            // The button that was pressed decides: "Send to student" (no flag) or "Save internal note" (internal=1).
            const data = new URLSearchParams(new FormData(form, event.submitter || undefined));
            const buttons = [...form.querySelectorAll('button[type=submit]')];
            buttons.forEach(b => { b.disabled = true; });
            try {
                const r = await fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'fetch', Accept: 'application/json' }, body: data });
                if (r.ok) { body.value = ''; updateCount(); await poll(); toBottom(); }
                else form.submit();
            } catch { form.submit(); } finally { buttons.forEach(b => { b.disabled = false; }); }
        });
        body.addEventListener('keydown', event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
        });
    }
})();
