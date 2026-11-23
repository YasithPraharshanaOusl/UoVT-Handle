// The "My submissions" tab of the representative panel: every link the representative sent, newest first, with a filter,
// the admin's note on links that need changes, and "Send again" which hands the old link back to the One link form.
// representative.js owns the tabs and the form; the two scripts only talk through the rep:* events below.
(() => {
    const panel = document.querySelector('[data-mine]');
    if (!panel) return;
    const list = panel.querySelector('[data-mine-list]');
    const note = panel.querySelector('[data-mine-note]');
    const more = panel.querySelector('[data-mine-more]');
    const chips = [...panel.querySelectorAll('[data-mine-filter]')];
    const items = new Map();
    const state = { filter: 'all', next: 0, loading: false, token: 0 };

    const make = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const dateText = value => {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    };
    const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''; } catch { return ''; } };
    const emptyWords = {
        all: 'You have not sent any links yet.',
        pending: 'Nothing is waiting for review.',
        rejected: 'No links need changes. Nice work.',
        approved: 'No links are published yet.'
    };

    function row(item) {
        const li = make('li', 'rep-sub');
        li.dataset.status = item.status;
        const top = make('div', 'rep-sub-top');
        top.append(make('strong', 'rep-sub-title', item.title), make('span', `rep-status ${item.status}`, item.statusLabel));
        const meta = make('p', 'rep-sub-meta', [item.course, item.batch ? `Batch ${item.batch}` : '', item.semesterLabel, item.categoryLabel, dateText(item.createdAt)].filter(Boolean).join(' · '));
        li.append(top, meta);
        if (item.status === 'rejected' || item.status === 'resent') {
            li.append(make('p', 'rep-sub-admin', (item.status === 'resent' ? 'Earlier note: ' : 'Admin note: ') + item.adminNote));
        }
        const actions = make('div', 'rep-sub-actions');
        const href = safeUrl(item.url);
        if (href) {
            const open = make('a', 'rep-text-button', 'Open link ↗');
            open.href = href;
            open.target = '_blank';
            open.rel = 'noopener noreferrer';
            open.setAttribute('aria-label', `Open link for ${item.title} (new tab)`);
            actions.append(open);
        }
        if (item.status === 'rejected') {
            const again = make('button', 'rep-button primary small', 'Send again');
            again.type = 'button';
            again.dataset.resend = String(item.id);
            again.setAttribute('aria-label', `Send again: ${item.title}`);
            actions.append(again);
        }
        if (actions.childNodes.length) li.append(actions);
        return li;
    }

    function setCounts(counts) {
        if (!counts) return;
        for (const node of panel.querySelectorAll('[data-mine-count]')) node.textContent = String(counts[node.dataset.mineCount] ?? 0);
        // The same number sits on the tab, so a link that needs changes is visible from any tab.
        const tab = document.querySelector('[data-send-mode="mine"]');
        let badge = tab?.querySelector('.rep-tab-badge');
        if (tab && counts.rejected && !badge) { badge = make('small', 'rep-tab-badge'); tab.append(' ', badge); }
        if (badge) { badge.textContent = String(counts.rejected); badge.setAttribute('aria-label', `${counts.rejected} need changes`); badge.hidden = !counts.rejected; }
    }

    function paint() {
        for (const chip of chips) {
            const on = chip.dataset.mineFilter === state.filter;
            chip.classList.toggle('active', on);
            chip.setAttribute('aria-pressed', String(on));
        }
    }

    async function load({ append = false } = {}) {
        if (state.loading && append) return;
        const token = ++state.token;
        state.loading = true;
        if (!append) { list.replaceChildren(); items.clear(); state.next = 0; more.hidden = true; }
        note.textContent = 'Loading your submissions…';
        const params = new URLSearchParams({ status: state.filter });
        if (append && state.next) params.set('before', String(state.next));
        try {
            const response = await fetch(`/api/representative/submissions?${params}`, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
            const data = await response.json().catch(() => ({}));
            if (token !== state.token) return;
            if (!response.ok) throw new Error(data.error || 'Your submissions could not be loaded.');
            const fresh = Array.isArray(data.submissions) ? data.submissions : [];
            const firstNew = list.children.length;
            for (const item of fresh) { items.set(item.id, item); list.append(row(item)); }
            state.next = data.nextBefore || 0;
            more.hidden = !state.next;
            setCounts(data.counts);
            if (!list.children.length) note.textContent = emptyWords[state.filter] || emptyWords.all;
            else note.textContent = `${data.counts?.[state.filter] ?? list.children.length} ${state.filter === 'all' ? 'links' : 'links in this view'}.`;
            // After "Show more" the keyboard lands on the first new row, not back at the top of the list.
            if (append) list.children[firstNew]?.querySelector('a, button')?.focus();
        } catch (error) {
            if (token !== state.token) return;
            note.textContent = error.message || 'Your submissions could not be loaded.';
            const retry = make('button', 'rep-text-button', 'Try again');
            retry.type = 'button';
            retry.addEventListener('click', () => load({ append }));
            note.append(' ', retry);
        } finally {
            if (token === state.token) state.loading = false;
        }
    }

    document.addEventListener('rep:open-mine', event => {
        const wanted = event.detail?.filter;
        state.filter = ['all', 'pending', 'rejected', 'approved'].includes(wanted) ? wanted : 'all';
        paint();
        load();
    });
    for (const chip of chips) chip.addEventListener('click', () => { state.filter = chip.dataset.mineFilter; paint(); load(); });
    more.addEventListener('click', () => load({ append: true }));
    list.addEventListener('click', event => {
        const button = event.target.closest('[data-resend]');
        const item = button && items.get(Number(button.dataset.resend));
        if (item) document.dispatchEvent(new CustomEvent('rep:send-again', { detail: item }));
    });
})();
