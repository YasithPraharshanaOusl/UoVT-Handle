(() => {
    const studio = document.querySelector('[data-studio]');
    if (!studio) return;
    const cards = Array.from(studio.querySelectorAll('[data-phrase-card]'));
    const rows = Array.from(studio.querySelectorAll('[data-queue-row]'));
    if (!cards.length) return;
    const search = studio.querySelector('[data-phrase-search]');
    const filter = studio.querySelector('[data-phrase-filter]');
    const count = studio.querySelector('[data-queue-count]');
    const empty = studio.querySelector('[data-queue-empty]');
    let current = null;
    let submitting = false;
    let requestId = 0;
    const dirty = new Set();
    const targets = new Map();
    const owner = studio.closest('[data-translator-owner]').dataset.translatorOwner;
    const resumeKey = 'ullms-translator-resume:' + owner + ':' + studio.dataset.taskId;
    let resumed;
    try { resumed = sessionStorage.getItem(resumeKey) || localStorage.getItem(resumeKey); } catch { /* History still works without storage. */ }
    const safeLower = value => String(value || '').toLocaleLowerCase();
    const tokens = value => {
        const map = new Map();
        for (const token of String(value || '').match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || []) map.set(token, (map.get(token) || 0) + 1);
        return map;
    };
    function matches(source, draft) {
        const a = tokens(source), b = tokens(draft);
        if (a.size !== b.size) return false;
        return Array.from(a).every(([key, value]) => b.get(key) === value);
    }
    function validate(card, markChanged = false) {
        const target = targets.get(card);
        if (!target || target.readOnly) return true;
        const source = card.querySelector('[data-source]').textContent;
        const value = target.value;
        const valid = matches(source, value);
        const quality = card.querySelector('[data-quality]');
        quality.textContent = !valid ? 'Placeholders do not match the source.'
            : !value.trim() ? 'Empty draft · not ready for review.'
            : value.trim() === source.trim() ? 'Identical to source · check that this is intentional.'
            : 'Placeholder validation passed';
        quality.dataset.tone = !valid ? 'error' : (!value.trim() || value.trim() === source.trim()) ? 'warning' : 'success';
        card.querySelector('[data-character-count]').textContent = value.length + '/4000';
        if (markChanged) {
            if (value !== target.dataset.savedValue) dirty.add(card);
            else dirty.delete(card);
        }
        const state = card.querySelector('[data-dirty-state]');
        if (state) state.textContent = dirty.has(card) ? 'Unsaved changes' : 'No unsaved changes';
        return valid;
    }
    function changeDraft(value, insert = false) {
        const target = current && targets.get(current);
        if (!target || target.readOnly) return;
        const start = insert ? target.selectionStart : 0;
        const end = insert ? target.selectionEnd : target.value.length;
        if (!insert && target.value.trim() && target.value !== value && !window.confirm('Replace the current draft with this reference?')) return;
        const next = target.value.slice(0, start) + value + target.value.slice(end);
        if (next.length > 4000) { window.alert('The resulting draft would exceed 4,000 characters.'); return; }
        target.value = next;
        target.focus();
        target.setSelectionRange(start + value.length, start + value.length);
        validate(current, true);
    }
    const memoryPanel = studio.querySelector('[data-memory]');
    const memoryForm = studio.querySelector('[data-memory-form]');
    const memoryStatus = studio.querySelector('[data-memory-status]');
    const memoryResults = studio.querySelector('[data-memory-results]');
    function clearMemory() {
        requestId++;
        if (!memoryPanel) return;
        memoryResults.replaceChildren();
        memoryStatus.textContent = 'Search when you need a reference.';
        memoryForm.elements.q.value = '';
        memoryForm.querySelector('button[type="submit"]').disabled = false;
    }
    function select(id, { focus = false, force = false } = {}) {
        const card = cards.find(item => item.dataset.phraseId === String(id));
        if (!card) return;
        if (current && card !== current && dirty.has(current) && !force) {
            if (!window.confirm('Discard the unsaved changes in this phrase? Save first to keep them.')) return;
            const target = targets.get(current);
            if (target) target.value = target.dataset.savedValue;
            dirty.delete(current);
            validate(current);
        }
        if (card !== current) clearMemory();
        current = card;
        cards.forEach(item => { item.hidden = item !== card; });
        rows.forEach(row => {
            const link = row.querySelector('[data-phrase-link]');
            const active = link.dataset.phraseLink === card.dataset.phraseId;
            link.classList.toggle('is-current', active);
            if (active) link.setAttribute('aria-current', 'true');
            else link.removeAttribute('aria-current');
        });
        history.replaceState(history.state, '', '#phrase-' + card.dataset.phraseId);
        try { localStorage.setItem(resumeKey, card.dataset.phraseId); } catch { /* History still works without storage. */ }
        if (focus) {
            targets.get(card)?.focus({ preventScroll:true });
            card.scrollIntoView({ block:'nearest', behavior:'instant' });
        }
    }
    function applyFilter() {
        const query = safeLower(search.value.trim());
        const status = filter.value;
        let visible = 0;
        rows.forEach(row => {
            const card = cards.find(item => item.dataset.phraseId === row.querySelector('[data-phrase-link]').dataset.phraseLink);
            const target = card && targets.get(card);
            const match = (status === 'all' || row.dataset.status === status) && (!query || safeLower(row.textContent + ' ' + (target?.value || '')).includes(query));
            row.hidden = !match;
            if (match) visible++;
        });
        count.textContent = visible + ' of ' + rows.length + ' phrases';
        empty.hidden = visible !== 0;
    }
    cards.forEach(card => {
        const target = card.querySelector('[data-target]');
        targets.set(card, target);
        if (!target || target.readOnly) return;
        target.dataset.savedValue = target.dataset.serverDraft ?? target.defaultValue;
        if (card.dataset.initialDirty === 'true') dirty.add(card);
        validate(card);
        target.addEventListener('input', () => validate(card, true));
        card.querySelectorAll('[data-insert-token]').forEach(button => {
            button.hidden = false;
            button.addEventListener('click', () => changeDraft(button.dataset.insertToken, true));
        });
        const copy = card.querySelector('[data-copy-source]');
        if (copy) {
            copy.hidden = false;
            copy.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(card.querySelector('[data-source]').textContent);
                    copy.textContent = 'Copied';
                    window.setTimeout(() => { copy.textContent = 'Copy source'; }, 1600);
                } catch (_) {
                    window.alert('Clipboard unavailable. Select and copy the source text manually.');
                }
            });
        }
        const use = card.querySelector('[data-use-published]');
        if (use) {
            use.hidden = false;
            use.addEventListener('click', () => changeDraft(card.querySelector('[data-published]').textContent));
        }
        card.querySelector('[data-draft-form]')?.addEventListener('submit', event => {
            if (!validate(card)) { event.preventDefault(); targets.get(card)?.focus(); return; }
            if (window.ullmsTranslatorSettings?.advance && !event.submitter?.name) {
                const next = card.querySelector('button[name="nextPhrase"]');
                if (next) {
                    const hidden = document.createElement('input');
                    hidden.type = 'hidden'; hidden.name = 'nextPhrase'; hidden.value = next.value; event.currentTarget.append(hidden);
                }
            }
            submitting = true;
        });
    });
    studio.querySelectorAll('[data-phrase-link]').forEach(link => link.addEventListener('click', event => {
        event.preventDefault();
        select(link.dataset.phraseLink, { focus: true });
    }));
    studio.querySelector('[data-enhanced]').hidden = false;
    search.addEventListener('input', applyFilter);
    filter.addEventListener('change', applyFilter);
    document.querySelector('[data-submit-batch]')?.addEventListener('submit', event => {
        if (dirty.size) { event.preventDefault(); window.alert('Save or discard your changes before submitting the batch.'); return; }
        submitting = true;
    });
    window.addEventListener('beforeunload', event => {
        if (dirty.size && !submitting) { event.preventDefault(); event.returnValue = ''; }
    });
    document.addEventListener('keydown', event => {
        if (window.ullmsTranslatorSettings?.shortcuts === false) return;
        if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
            const next = cards[cards.indexOf(current) + (event.key === 'ArrowDown' ? 1 : -1)];
            if (next) { event.preventDefault(); select(next.dataset.phraseId, { focus: true }); }
            return;
        }
        if (!(event.ctrlKey || event.metaKey) || !['s', 'enter'].includes(event.key.toLowerCase())) return;
        const target = current && targets.get(current);
        if (!target || target.readOnly) return;
        event.preventDefault();
        current.querySelector('[data-draft-form]').requestSubmit(current.querySelector('button[type="submit"]'));
    });
    if (memoryPanel && memoryForm) {
        memoryPanel.hidden = false;
        studio.querySelector('[data-use-search-source]').addEventListener('click', () => {
            memoryForm.elements.q.value = current.querySelector('[data-source]').textContent.trim().slice(0, 120);
            memoryForm.elements.q.focus();
        });
        memoryForm.addEventListener('submit', async event => {
            event.preventDefault();
            const id = ++requestId, kind = memoryForm.elements.kind.value;
            const query = memoryForm.elements.q.value.trim();
            if (query.length < 2 || query.length > 120) { memoryStatus.textContent = 'Enter 2–120 characters.'; return; }
            const button = memoryForm.querySelector('button[type="submit"]');
            button.disabled = true;
            memoryStatus.textContent = 'Searching published translations…';
            memoryResults.replaceChildren();
            try {
                const params = new URLSearchParams({ language:studio.dataset.language, q:query, kind });
                const response = await fetch('/team/translator/memory?' + params.toString(), { credentials:'same-origin', headers:{ Accept:'application/json' }, cache:'no-store' });
                if (id !== requestId) return;
                if (!response.ok) {
                    let err = {};
                    try { err = await response.json(); } catch (_) {}
                    throw new Error(err.error || 'Lookup unavailable. Try again shortly.');
                }
                const data = await response.json();
                if (id !== requestId) return;
                const items = Array.isArray(data.items) ? data.items : [];
                memoryStatus.textContent = items.length ? items.length + ' published match(es)' : 'No published matches. Try a shorter term.';
                items.forEach(item => {
                    const article = document.createElement('article');
                    const source = document.createElement('strong');
                    source.textContent = item.source;
                    source.dir = 'auto';
                    const target = document.createElement('p');
                    target.textContent = item.target;
                    target.dir = 'auto';
                    target.lang = studio.dataset.language;
                    article.append(source, target);
                    if (current && !targets.get(current)?.readOnly) {
                        const use = document.createElement('button');
                        use.type = 'button';
                        use.className = 'trn-tool-button';
                        use.textContent = kind === 'glossary' ? 'Insert term' : 'Use translation';
                        use.addEventListener('click', () => changeDraft(String(item.target), kind === 'glossary'));
                        article.append(use);
                    }
                    memoryResults.append(article);
                });
            } catch (error) {
                if (id === requestId) memoryStatus.textContent = error.message || 'Lookup unavailable.';
            } finally {
                if (id === requestId) button.disabled = false;
            }
        });
    }
    const hash = location.hash.match(/^#phrase-(\d+)$/);
    const remembered = cards.some(card => card.dataset.phraseId === resumed) ? resumed : studio.dataset.initialPhrase;
    const initial = cards.find(card => card.dataset.initialDirty === 'true')?.dataset.phraseId
        || (hash && cards.some(card => card.dataset.phraseId === hash[1]) ? hash[1] : remembered);
    select(initial || cards[0].dataset.phraseId, { force:true });
})();
