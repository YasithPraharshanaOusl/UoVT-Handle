(() => {
    const root = document.querySelector('[data-toolkit]');
    if (!root) return;
    const get = selector => root.querySelector(selector);
    const source = get('[data-toolkit-source]'), target = get('[data-toolkit-target]');
    const language = get('[data-toolkit-language]'), check = get('[data-toolkit-check]');
    const tokens = get('[data-toolkit-tokens]'), action = get('[data-toolkit-action]');
    const form = get('[data-toolkit-lookup]'), results = get('[data-toolkit-results]'), lookupStatus = get('[data-toolkit-lookup-status]');
    let lookupVersion = 0;
    let controller;
    const counts = text => {
        const map = new Map();
        for (const token of text.match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || []) map.set(token, (map.get(token) || 0) + 1);
        return map;
    };
    const size = text => Array.from(text).length + ' characters';
    function update() {
        get('[data-source-count]').textContent = size(source.value);
        get('[data-target-count]').textContent = size(target.value);
        const a = counts(source.value), b = counts(target.value);
        const missing = [...a].filter(([key, n]) => (b.get(key) || 0) < n).map(([key]) => key);
        const extra = [...b].filter(([key, n]) => (a.get(key) || 0) < n).map(([key]) => key);
        check.textContent = !source.value.trim() || !target.value.trim() ? 'Enter both texts to check.'
            : missing.length || extra.length ? [missing.length ? 'Missing: ' + missing.join(', ') : '', extra.length ? 'Unexpected: ' + extra.join(', ') : ''].filter(Boolean).join(' · ')
                : source.value.trim() === target.value.trim() ? 'Placeholders match, but the translation is identical to the source.' : 'Placeholder counts match. Review the language and meaning manually.';
        tokens.replaceChildren();
        for (const key of a.keys()) {
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'trn-token'; button.textContent = key;
            button.addEventListener('click', () => {
                const start = target.selectionStart, end = target.selectionEnd;
                if (target.value.length - (end - start) + key.length > 4000) return;
                target.setRangeText(key, start, end, 'end'); target.focus(); update();
            });
            tokens.append(button);
        }
    }
    for (const input of [source, target]) input.addEventListener('input', update);
    get('[data-trim-target]').addEventListener('click', () => { target.value = target.value.trim(); update(); action.textContent = 'Outer whitespace trimmed.'; });
    for (const button of root.querySelectorAll('[data-copy]')) button.addEventListener('click', async () => {
        const input = button.dataset.copy === 'source' ? source : target;
        try { await navigator.clipboard.writeText(input.value); action.textContent = 'Copied.'; }
        catch { input.focus(); input.select(); action.textContent = 'Text selected. Use your device’s copy command.'; }
    });
    language.addEventListener('change', () => {
        target.lang = language.value; controller?.abort(); lookupVersion++;
        results.replaceChildren(); lookupStatus.textContent = 'Search terms in the newly selected language.';
        action.textContent = 'Target language changed. Your scratch text is unchanged.';
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        controller?.abort();
        controller = new AbortController();
        const version = ++lookupVersion;
        results.replaceChildren(); lookupStatus.textContent = 'Searching approved translations…';
        const data = new FormData(form);
        const query = new URLSearchParams({ language: language.value, kind: String(data.get('kind')), q: String(data.get('q')).trim() });
        try {
            const response = await fetch('/team/translator/memory?' + query, { credentials:'same-origin', signal:controller.signal });
            const json = await response.json();
            if (version !== lookupVersion) return;
            if (!response.ok) { lookupStatus.textContent = json.error || 'Lookup unavailable.'; return; }
            const items = Array.isArray(json.items) ? json.items : [];
            lookupStatus.textContent = items.length ? items.length + ' approved matches.' : 'No approved matches found.';
            for (const item of items) {
                const card = document.createElement('article'), original = document.createElement('p'), translation = document.createElement('p'), button = document.createElement('button');
                card.className = 'trn-toolkit-match'; original.textContent = item.source; translation.textContent = item.target; translation.dir = 'auto'; translation.lang = language.value;
                button.type = 'button'; button.className = 'trn-secondary'; button.textContent = 'Use in scratch editor';
                button.addEventListener('click', () => {
                    if ((source.value || target.value) && !window.confirm('Replace the current scratch source and target with this approved match?')) return;
                    source.value = String(item.source || '').slice(0,4000); target.value = String(item.target || '').slice(0,4000); update(); target.focus();
                });
                card.append(original, translation, button); results.append(card);
            }
        } catch (error) { if (version === lookupVersion && error.name !== 'AbortError') lookupStatus.textContent = 'Lookup unavailable. Try again.'; }
    });
    update();
})();
