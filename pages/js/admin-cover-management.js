(function () {
    const panel = document.getElementById('cover-management');
    if (!panel) return;
    const open = document.getElementById('cover-open');
    const activity = document.getElementById('cover-activity');
    const mode = document.getElementById('cover-mode');
    const start = document.getElementById('cover-start');
    const pause = document.getElementById('cover-pause');
    const cancel = document.getElementById('cover-cancel');
    const status = document.getElementById('cover-status');
    const progress = document.getElementById('cover-progress');
    const retry = document.getElementById('cover-retry-selected');
    const endpoint = '/team/admin/api/resource-covers';
    const key = 'ullms-admin-cover-progress-v1';
    let state = null, running = false, working = false, inFlight = false, stopping = false, counts = {};
    try {
        const saved = JSON.parse(sessionStorage.getItem(key));
        if (saved && ['missing','failed','unsupported','refresh'].includes(saved.mode) && Number.isSafeInteger(saved.after) && saved.after >= 0) state = saved;
    } catch {}
    if (state) { mode.value = state.mode; state.fallback ||= 0; state.retained ||= 0; }
    function persist() { try { if (state) sessionStorage.setItem(key, JSON.stringify(state)); else sessionStorage.removeItem(key); } catch {} }
    function controls() {
        activity.hidden = !working && !state;
        activity.textContent = working ? 'Working' : state ? 'Paused' : '';
        start.disabled = working;
        if (retry) retry.disabled = working || Boolean(state);
        start.textContent = state ? 'Resume generation' : 'Generate covers';
        mode.disabled = Boolean(state);
        pause.hidden = !running;
        pause.disabled = !running;
        cancel.hidden = !state;
        progress.hidden = !state;
        cancel.disabled = !state || stopping;
        if (state) { progress.max = Math.max(1, state.total, state.processed); progress.value = state.processed; }
    }
    async function refresh() {
        const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error('Cover counts could not be loaded.');
        const data = await response.json();
        counts = data.counts;
        const table = document.getElementById('cover-issues');
        if (table) {
            table.replaceChildren();
            for (const item of data.issues || []) {
                const row = document.createElement('tr');
                const selected = document.createElement('td');
                const option = document.createElement('input');
                option.type = 'checkbox'; option.value = String(item.id); option.dataset.coverSelect = '';
                option.setAttribute('aria-label', 'Select ' + (item.title || 'resource'));
                selected.append(option); row.append(selected);
                for (const value of [item.title || 'Untitled', [item.host, item.kind].filter(Boolean).join(' · ') || 'Unknown', {failed:'Failed check',unsupported:'Not yet retried',fallback:'Platform cover'}[item.status] || item.status]) {
                    const cell = document.createElement('td');
                    cell.textContent = value;
                    row.append(cell);
                }
                table.append(row);
            }
            if (!table.children.length) {
                const row = document.createElement('tr'), cell = document.createElement('td');
                cell.colSpan = 4; cell.textContent = 'No failed, unsupported or fallback resources.'; row.append(cell); table.append(row);
            }
        }
        for (const node of panel.querySelectorAll('[data-cover-count]')) node.textContent = String(counts[node.dataset.coverCount] ?? 0);
    }
    async function generate() {
        if (working) return;
        if (!state) {
            const total = mode.value === 'unsupported' ? Number(counts.unsupported || 0) + Number(counts.fallback || 0) : Number(counts[{ missing:'pending', failed:'failed', refresh:'generated' }[mode.value]]) || 0;
            state = { mode: mode.value, after: 0, processed: 0, success: 0, fallback: 0, retained: 0, failed: 0, total };
        }
        running = true; working = true; stopping = false; controls(); persist();
        try {
            while (running) {
                status.textContent = `Processing… ${state.processed} checked · ${state.success} generated · ${state.fallback} fallback · ${state.failed} failed`;
                inFlight = true;
                const response = await fetch(endpoint, { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ mode:state.mode, after:state.after }) });
                const result = await response.json();
                inFlight = false;
                if (!response.ok) throw new Error(result.error || 'Could not process this batch.');
                state.after = result.next;
                state.processed += result.items.length;
                state.success += result.items.filter(item => item.status === 'generated').length;
                state.fallback += result.items.filter(item => item.status === 'fallback').length;
                state.retained += result.items.filter(item => item.status === 'retained').length;
                state.failed += result.items.filter(item => ['failed','unsupported'].includes(item.status)).length;
                persist(); controls();
                if (stopping) break;
                if (result.done) {
                    status.textContent = `Complete: ${state.processed} checked, ${state.success} generated, ${state.fallback} fallback, ${state.retained} retained, ${state.failed} failed.`;
                    state = null; running = false; persist(); controls(); break;
                }
                if (!running) break;
                await new Promise(resolve => setTimeout(resolve, 400));
            }
        } catch (error) {
            status.textContent = error.message;
        } finally {
            inFlight = false; running = false; working = false;
            if (stopping) { state = null; stopping = false; persist(); status.textContent = 'Cancelled. Completed covers remain saved.'; }
            else if (state && (status.textContent.startsWith('Processing') || status.textContent.startsWith('Pausing'))) status.textContent = `Paused after ${state.processed} links. Resume when ready.`;
            controls();
            try { await refresh(); } catch {}
        }
    }
    let loaded = false;
    async function showManager() {
        if (!panel.open) panel.showModal();
        if (working || loaded) return;
        working = true;
        controls();
        status.textContent = 'Loading cover counts…';
        try {
            await refresh();
            loaded = true;
            status.textContent = state ? 'Resume the previous batch or cancel it.' : 'Choose a mode, then select Generate covers to begin.';
        } catch (error) {
            status.textContent = error.message + ' Reopen this panel to retry.';
        } finally {
            working = false;
            controls();
            if (!loaded && !state) start.disabled = true;
        }
    }
    open.addEventListener('click', showManager);
    document.getElementById('cover-close').addEventListener('click', () => panel.close());
    window.addEventListener('hashchange', () => {
        if (location.hash === '#cover-management') showManager();
    });
    retry?.addEventListener('click', async () => {
        if (working || state) return;
        const selectedIds = [...panel.querySelectorAll('[data-cover-select]:checked')].map(input=>Number(input.value));
        if (selectedIds.length < 1 || selectedIds.length > 2) { status.textContent = 'Select one or two resources to retry.'; return; }
        working = true; controls();
        try {
            const response = await fetch(endpoint, {method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'selected',after:0,selectedIds})});
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Retry failed.');
            const count = stage => result.items.filter(item=>item.status===stage).length;
            status.textContent = 'Selected retry: '+count('generated')+' generated · '+count('fallback')+' fallback · '+count('retained')+' retained · '+count('failed')+' failed · '+count('unsupported')+' unsupported · '+count('skipped')+' skipped.';
        } catch (error) { status.textContent = error.message; }
        finally { working=false; controls(); try { await refresh(); } catch {} }
    });
    start.addEventListener('click', generate);
    pause.addEventListener('click', () => { running = false; status.textContent = 'Pausing after the current batch…'; controls(); });
    cancel.addEventListener('click', () => {
        running = false;
        if (inFlight) { stopping = true; status.textContent = 'Cancelling after the current batch…'; }
        else { state = null; persist(); status.textContent = 'Cancelled. Completed covers remain saved.'; }
        controls();
    });
    controls();
    if (location.hash === '#cover-management') showManager();
})();
