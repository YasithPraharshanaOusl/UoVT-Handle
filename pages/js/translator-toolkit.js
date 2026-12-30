(() => {
    const bindEditor = () => mount(document.querySelector('[data-toolkit]'));
    document.addEventListener('phrase:mounted', bindEditor);
    document.addEventListener('scratch:mounted', event => mount(event.target));
    bindEditor();
    function mount(root) {
    if (!root) return;
    const get = selector => root.querySelector(selector);
    const source = get('[data-toolkit-source]'), target = get('[data-toolkit-target]');
    const language = get('[data-toolkit-language]'), check = get('[data-toolkit-check]');
    const tokens = get('[data-toolkit-tokens]'), action = get('[data-toolkit-action]');
    const form = get('[data-toolkit-lookup]'), results = get('[data-toolkit-results]'), lookupStatus = get('[data-toolkit-lookup-status]');
    const phraseEditor = root.hasAttribute('data-phrase-toolkit');
    let termReferences = [];
    let glossary = [];
    let lookupVersion = 0;
    let controller;
    const counts = text => {
        const map = new Map();
        for (const token of text.match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || []) map.set(token, (map.get(token) || 0) + 1);
        return map;
    };
    const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
    const size = text => {
        const count = segmenter ? Array.from(segmenter.segment(text)).length : Array.from(text).length;
        return count + (count === 1 ? ' character' : ' characters');
    };
    const tokensIn = (text, pattern) => (text.match(pattern) || []).sort();
    function qualityWarnings(original, translated) {
        const unmarked = text => text.replace(/\{[A-Za-z][A-Za-z0-9_-]*\}/g, '');
        const links = /https?:\/\/[^\s<>()]+/g;
        const numbers = /\p{Nd}+(?:[.,]\p{Nd}+)*/gu;
        const sourceText = unmarked(original), targetText = unmarked(translated);
        const warnings = [];
        if (tokensIn(sourceText, links).join('\n') !== tokensIn(targetText, links).join('\n')) warnings.push('Check links.');
        if (tokensIn(sourceText.replace(links, ''), numbers).join('\n') !== tokensIn(targetText.replace(links, ''), numbers).join('\n')) warnings.push('Check numbers.');
        if ((sourceText.trim().match(/[.!?؟。！？…]$/u)?.[0] || '') !== (targetText.trim().match(/[.!?؟。！？…]$/u)?.[0] || '')) warnings.push('Check ending punctuation.');
        if (['si', 'ta', 'ar', 'hi', 'zh', 'ja', 'ko', 'ru'].includes(language.value.split('-')[0])) {
            const english = tokensIn(targetText.replace(links, ''), /\b[A-Za-z]{3,}\b/g);
            if (english.length) warnings.push('Review Latin-script words: ' + [...new Set(english)].slice(0, 6).join(', ') + '.');
        }
        if (translated.length > Math.max(original.length * 2, original.length + 25)) warnings.push('This translation is much longer than the source.');
        return warnings;
    }
    function update() {
        get('[data-source-count]').textContent = size(source.value);
        get('[data-target-count]').textContent = size(target.value);
        const a = counts(source.value), b = counts(target.value);
        const missing = [...a].filter(([key, n]) => (b.get(key) || 0) < n).map(([key]) => key);
        const extra = [...b].filter(([key, n]) => (a.get(key) || 0) < n).map(([key]) => key);
        check.textContent = !source.value.trim() || !target.value.trim() ? 'Enter both texts to check.'
            : missing.length || extra.length ? [missing.length ? 'Missing: ' + missing.join(', ') : '', extra.length ? 'Unexpected: ' + extra.join(', ') : ''].filter(Boolean).join(' · ')
                : source.value.trim() === target.value.trim() ? (root.dataset.technical === 'true' ? 'Technical phrase — no translation required.' : 'Translation is identical to the source.') : 'Placeholders match.';
        if (source.value.trim() && target.value.trim() && !(root.dataset.technical === 'true' && source.value.trim() === target.value.trim())) {
            const warnings = qualityWarnings(source.value, target.value);
            if (warnings.length) check.textContent += ' ' + warnings.join(' ');
        }
        const consistency = get('[data-consistency]');
        if (consistency) {
            const terms = target.value.trim() ? termReferences.filter(item => !target.value.toLocaleLowerCase().includes(item.target.toLocaleLowerCase())) : [];
            consistency.textContent = terms.length ? 'Compare terminology with published usage: ' + terms.map(item => `${item.source} → ${item.target}`).join(' · ') : '';
        }
        for (const preview of root.querySelectorAll('[data-preview-text]')) preview.textContent = target.value || 'Translation preview';
        const glossaryWarning = get('[data-glossary-warning]');
        if (glossaryWarning) {
            const comparison = target.value.toLocaleLowerCase().normalize('NFC');
            const missing = comparison.trim() ? glossary.filter(item => !comparison.includes(item.target.toLocaleLowerCase().normalize('NFC'))) : [];
            glossaryWarning.textContent = missing.length ? 'Glossary terms to review: ' + missing.map(item => `${item.source} → ${item.target}`).join(' · ') : '';
            const highlights = get('[data-source-highlights]');
            if (highlights && !highlights.hasChildNodes()) {
                const found = [...new Set([...(source.value.match(/\{[A-Za-z][A-Za-z0-9_-]*\}/g) || []), ...glossary.map(item => item.source)])];
                if (found.length) {
                    const escaped = found.sort((a, b) => b.length - a.length).map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                    const pattern = new RegExp('(' + escaped.join('|') + ')', 'giu');
                    for (const [index, part] of source.value.split(pattern).entries()) {
                        const node = index % 2 ? document.createElement('mark') : document.createTextNode(part);
                        if (index % 2) node.textContent = part;
                        highlights.append(node);
                    }
                    highlights.hidden = false;
                }
            }
        }
        get('[data-trim-target]').hidden = target.value === target.value.trim();
        tokens.replaceChildren();
        for (const key of a.keys()) {
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'trn-token'; button.textContent = key;
            button.disabled = target.readOnly;
            button.addEventListener('click', () => {
                const start = target.selectionStart, end = target.selectionEnd;
                if (target.value.length - (end - start) + key.length > 4000) return;
                target.setRangeText(key, start, end, 'end'); target.focus(); target.dispatchEvent(new Event('input'));
            });
            tokens.append(button);
        }
    }
    for (const input of [source, target]) input.addEventListener('input', update);
    const trim = get('[data-trim-target]');
    trim.disabled = target.readOnly;
    trim.addEventListener('click', () => { target.value = target.value.trim(); target.dispatchEvent(new Event('input')); action.textContent = 'Outer whitespace trimmed.'; });
    for (const button of root.querySelectorAll('[data-copy]')) button.addEventListener('click', async () => {
        const input = button.dataset.copy === 'source' ? source : target;
        try { await navigator.clipboard.writeText(input.value); action.textContent = 'Copied.'; }
        catch { input.focus(); input.select(); action.textContent = 'Text selected. Use your device’s copy command.'; }
    });
    function matches(container, items) {
        for (const item of items) {
            const card = document.createElement('article'), original = document.createElement('p'), translation = document.createElement('p'), button = document.createElement('button');
            card.className = 'trn-toolkit-match';
            original.textContent = Number.isInteger(item.match) ? `${item.match}% match · ${item.source}` : item.source;
            translation.textContent = item.target; translation.dir = 'auto'; translation.lang = language.value;
            button.type = 'button'; button.className = 'trn-secondary'; button.textContent = phraseEditor ? 'Use translation' : 'Use in scratch editor';
            button.disabled = target.readOnly;
            if (phraseEditor) window.ullmsTranslatorIcon?.(button, 'insert', 'Use this translation');
            button.addEventListener('click', () => {
                if ((target.value || (!phraseEditor && source.value)) && !window.confirm('Replace the current editor text with this match?')) return;
                if (!phraseEditor) source.value = String(item.source || '').slice(0, 4000);
                target.value = String(item.target || '').slice(0, 4000);
                target.dispatchEvent(new Event('input')); target.focus();
            });
            card.append(original, translation, button); container.append(card);
        }
    }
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
        if (root.dataset.workspace) query.set('workspace', root.dataset.workspace);
        try {
            const response = await fetch('/team/translator/memory?' + query, { credentials:'same-origin', signal:controller.signal });
            const json = await response.json();
            if (version !== lookupVersion) return;
            if (!response.ok) { lookupStatus.textContent = json.error || 'Lookup unavailable.'; return; }
            const items = Array.isArray(json.items) ? json.items : [];
            lookupStatus.textContent = items.length ? items.length + ' approved matches.' : 'No approved matches found.';
            matches(results, items);
        } catch (error) { if (version === lookupVersion && error.name !== 'AbortError') lookupStatus.textContent = 'Lookup unavailable. Try again.'; }
    });
    const resources = new AbortController();
    if (root.hasAttribute('data-phrase-toolkit')) document.addEventListener('phrase:leaving', () => {
        controller?.abort();
        resources.abort();
    }, { once:true });
    const suggestions = get('[data-suggestions]');
    if (suggestions && source.value.trim().length >= 2) {
        const status = get('[data-suggestions-status]');
        const query = new URLSearchParams({ language: language.value, kind: 'suggestions', q: source.value.trim().slice(0, 120) });
        if (root.dataset.workspace) query.set('workspace', root.dataset.workspace);
        status.textContent = 'Finding similar phrases…';
        const delay = setTimeout(() => {
        fetch('/team/translator/memory?' + query, { credentials: 'same-origin', signal:resources.signal }).then(async response => {
            if (!response.ok) throw new Error('Lookup unavailable');
            const { items } = await response.json();
            const similar = (items || []).filter(item => item.source !== source.value);
            const sourceTerms = source.value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
            termReferences = similar.filter(item => item.target && sourceTerms.includes(item.source.toLocaleLowerCase()));
            update();
            status.textContent = similar.length ? '' : 'No similar published phrases found.';
            matches(suggestions, similar);
        }).catch(() => { status.textContent = 'Suggestions are unavailable.'; });
        query.set('kind', 'terms');
        fetch('/team/translator/memory?' + query, { credentials: 'same-origin', signal:resources.signal }).then(async response => {
            if (!response.ok) return;
            const { items } = await response.json();
            const sourceText = source.value.toLocaleLowerCase();
            glossary = (items || []).filter(item => {
                const term = item.source.toLocaleLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return new RegExp(`(?:^|[^\\p{L}\\p{N}])${term}(?:$|[^\\p{L}\\p{N}])`, 'u').test(sourceText);
            }).slice(0, 20);
            const terms = get('[data-phrase-terms]');
            if (terms) {
                terms.hidden = !glossary.length;
                for (const item of glossary) {
                    const insert = document.createElement('button');
                    insert.type = 'button';
                    insert.className = 'trn-secondary';
                    insert.disabled = target.readOnly;
                    insert.textContent = item.source + ' → ' + item.target;
                    insert.addEventListener('click', () => {
                        if (target.value.length - (target.selectionEnd - target.selectionStart) + item.target.length > target.maxLength) return;
                        target.setRangeText(item.target, target.selectionStart, target.selectionEnd, 'end');
                        target.dispatchEvent(new Event('input'));
                        target.focus();
                    });
                    terms.append(insert);
                }
            }
            get('[data-source-highlights]')?.replaceChildren();
            update();
        }).catch(() => {});
        }, 250);
        resources.signal.addEventListener('abort', () => clearTimeout(delay), {once:true});
    } else if (suggestions) {
        get('[data-suggestions-status]').textContent = 'Source is too short for similarity matching.';
    }
    update();
    }
})();
