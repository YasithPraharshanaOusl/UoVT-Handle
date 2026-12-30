(() => {
    const shell = document.querySelector('[data-translator-page="phrases"]');
    const feedback = shell?.querySelector('[data-phrase-feedback]');
    let view = shell?.querySelector('[data-phrase-view]');
    if (!view || !feedback || !window.fetch || !window.AbortController) return;
    const find = selector => view.querySelector(selector);
    const icon = window.ullmsTranslatorIcon || (() => {});
    const controls = shell.querySelector('[data-mode-controls]');
    for (const el of controls?.querySelectorAll('[data-mode]') || []) icon(el, el.dataset.mode, null, true);
    for (const el of controls?.querySelectorAll('[data-list]') || []) icon(el, el.dataset.list === 'library' ? 'library' : 'alerts', null, true);
    icon(shell.querySelector('[data-open-scratch]'), 'scratch', 'Scratchpad', true);
    icon(shell.querySelector('[data-close-scratch]'), 'close', 'Close scratchpad');
    icon(shell.querySelector('[data-load-source]'), 'load', 'Use current phrase', true);
    icon(shell.querySelector('[data-use-scratch]'), 'insert', 'Insert translation', true);
    const layouts = {simple:[false,false], standard:[true,false], advanced:[true,true]};
    const panes = {};
    const paneKey = 'ullms-phrase-mode:' + shell.dataset.translatorOwner;
    let mode = 'standard';
    try {
        const stored = localStorage.getItem(paneKey);
        if (Object.hasOwn(layouts,stored)) mode = stored;
    } catch { /* Storage optional. */ }
    function setMode(name) {
        mode = name;
        [panes.queue, panes.feed] = layouts[name];
        for (const button of controls?.querySelectorAll?.('[data-mode]') || []) {
            button.setAttribute('aria-pressed',String(button.dataset.mode === mode));
        }
        shell.dataset.layoutMode = mode;
        syncPanes();
    }
    controls?.addEventListener?.('click', event => {
        const button = event.target.closest('[data-mode]');
        if (!button) return;
        setMode(button.dataset.mode);
        try { localStorage.setItem(paneKey,mode); } catch { /* optional */ }
    });
    setMode(mode);
    function syncPanes() {
        for (const button of view.querySelectorAll('[data-pane]')) {
            const name = button.dataset.pane;
            button.hidden = false;
            button.setAttribute('aria-expanded', String(panes[name]));
            view.dataset[name] = String(panes[name]);
        }
    }
    function adjacent(direction) {
        if (view.dataset.missing === 'true') {
            const links = [...view.querySelectorAll('[data-scan-id]')];
            const index = links.findIndex(a => a.hasAttribute('aria-current'));
            if (index < 0) return null;
            for (let i = index + direction; links[i]; i += direction) {
                if (links[i].dataset.scanId !== links[index].dataset.scanId) return links[i];
            }
            return null;
        }
        const row = find('.trn-queue-list [aria-current]')?.closest('li');
        const sibling = direction > 0 ? row?.nextElementSibling : row?.previousElementSibling;
        return sibling?.querySelector('a') || (row && find(direction > 0 ? '[data-phrase-next-page]' : '.phrase-pagination a:not([data-phrase-next-page])'));
    }
    function decorate() {
        for (const el of view.querySelectorAll('[data-helper-tab]')) icon(el, el.dataset.helperTab);
        for (const el of view.querySelectorAll('[data-pane]')) icon(el, el.dataset.pane);
        for (const el of view.querySelectorAll('.trn-queue-copy [data-state]')) {
            el.setAttribute('role','img');
            el.closest('a').title = el.textContent;
            icon(el, el.dataset.state === 'translated' ? 'check' : el.dataset.state);
        }
        icon(find('[data-bookmark-phrase]'), 'bookmark', find('[data-bookmark-phrase]')?.title);
        icon(find('.trn-filter-more summary'), 'view', 'Sort and page size');
        icon(find('.trn-phrase-toolbar details:has([name=sourceText]) summary'), 'add', 'Add phrase');
        icon(find('[data-phrase-bookmarks] summary'), 'bookmark', 'Bookmarks');
        icon(find('.trn-phrase-toolbar details:has(a[href*="export=csv"]) summary'), 'file', 'Import or export CSV');
        icon(find('[data-delete-one]'), 'remove');
        icon(find('.trn-queue-bulk summary'), 'select','Select phrases for deletion');
        icon(find('.trn-filterbar button[type=submit]'), 'search', 'Apply filters');
        for (const el of view.querySelectorAll('.phrase-pagination a')) {
            const next = el.hasAttribute('data-phrase-next-page');
            icon(el, next ? 'next' : 'prev', next ? 'Next page' : 'Previous page');
        }
        const lookup = find('[data-helper-tab="search"]');
        if (lookup) {
            lookup.title = 'Translation memory, glossary, dictionary and style guide';
            lookup.setAttribute('aria-label', lookup.title);
        }
        const hint = find('[data-save-hint]');
        if (hint && shell.dataset.reviewer === 'true') hint.lastChild.textContent = ' to publish';
        syncPanes();
        updateSteps();
    }
    function updateSteps() {
        const nav = find('.trn-editor-nav');
        if (!nav) { view.dataset.queue = "true"; return; }
        nav.querySelectorAll('a,[data-step]').forEach(link => link.remove());
        for (const dir of [-1,1]) {
            const to = adjacent(dir);
            const link = document.createElement(to ? 'a' : 'button');
            if (to) link.href = to.href;
            else link.disabled = true;
            link.className = 'trn-secondary';
            link.dataset.step = String(dir);
            icon(link, dir < 0 ? 'prev' : 'next', dir < 0 ? 'Previous phrase' : 'Next phrase');
            nav.insertBefore(link, find('[data-bookmark-phrase]'));
        }
        const extra = find('[data-advance-save]');
        if (extra) {
            extra.hidden = !adjacent(1);
            const save = find('[data-save-phrase]');
            save.textContent = extra.value === 'publish' ? 'Save and publish' : 'Save draft';
            extra.textContent = extra.value === 'publish' ? 'Publish & next' : 'Save draft & next';
            if (window.ullmsTranslatorSettings?.advance && !extra.hidden) {
                extra.textContent = extra.value === 'publish' ? 'Publish only' : 'Save draft only';
                find('[data-save-phrase]').textContent = extra.value === 'publish' ? 'Publish & next' : 'Save draft & next';
            }
        }
    }
    let request, saving = false, currentURL = location.href;
    const dirty = () => find('[data-dirty]') || [...view.querySelectorAll('[name=note],[name=sourceText],[name=csv]')].some(el => el.value !== el.defaultValue);
    let timer;
    function message(text) {
        clearTimeout(timer);
        feedback.textContent = text;
        feedback.hidden = !text;
    }
    async function open(url, body, back = false, last = false) {
        const previous = () => { if (back) history.pushState(null, '', currentURL); };
        if (saving || (!body && dirty() && !confirm('Leave this phrase and discard unsaved edits?'))) return previous();
        request?.abort();
        const controller = request = new AbortController();
        const target = find('[data-toolkit-target]');
        const snapshot = () => JSON.stringify([...view.querySelectorAll('[data-toolkit-target],[name=note],[name=sourceText],[name=csv]')].map(el => el.value));
        const initial = snapshot();
        saving = !!body;
        view.inert = saving;
        view.setAttribute('aria-busy', 'true');
        message(body ? 'Saving…' : 'Loading…');
        try {
            const response = await fetch(url, {
                method: body ? 'POST' : 'GET', body, signal:controller.signal,
                headers:{'X-Phrase-View':'1'}, credentials:'same-origin', cache:'no-store', mode:'same-origin'
            });
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            if (controller !== request) return;
            const next = doc.querySelector('[data-phrase-view]');
            const resolved = new URL(response.url);
            if (!response.ok || !next || next.dataset.viewOwner !== shell.dataset.translatorOwner ||
                resolved.pathname !== location.pathname || (body && !response.redirected)) {
                message(doc.querySelector('.trn-notice.is-error:not([hidden])')?.textContent ||
                    (response.status === 403 ? 'Session expired. Copy your text before refreshing.' : 'Could not confirm the operation. Your editor is unchanged.'));
                return previous();
            }
            if (!body && snapshot() !== initial) { message('Navigation paused because you edited the text.'); return previous(); }
            if (last) {
                const tail = next.querySelector('.trn-queue-list li:last-child a');
                if (tail && !tail.hasAttribute('aria-current')) return open(new URL(tail.href), undefined, back);
            }
            const scroll = find('.trn-queue-list')?.scrollTop || 0;
            const wasEditing = document.activeElement === target || !!body;
            const saved = next.querySelector('.trn-notice.is-success');
            message(saved?.textContent || '');
            if (saved) timer = setTimeout(() => message(''), 2600);
            saved?.remove();
            resolved.searchParams.delete('saved');
            if (!back) history[body && resolved.searchParams.get('phrase') === find('[data-phrase-edit]')?.dataset.phrase ? 'replaceState' : 'pushState'](null,'',resolved);
            currentURL = resolved.href;
            document.dispatchEvent(new Event('phrase:leaving'));
            next.dataset.remounted = '';
            view.replaceWith(next);
            view = next;
            const mounted = new Event('phrase:mounted');
            mounted.detail = {saved:!!body};
            document.dispatchEvent(mounted);
            decorate();
            window.dispatchEvent(new Event('translator-language-change'));
            const list = find('.trn-queue-list');
            if (list) {
                list.scrollTop = scroll;
                const active = find('.trn-queue-list [aria-current]')?.getBoundingClientRect();
                const rect = list.getBoundingClientRect();
                if (active && active.top < rect.top) list.scrollTop += active.top - rect.top;
                else if (active && active.bottom > rect.bottom) list.scrollTop += active.bottom - rect.bottom;
            }
            const field = find('[data-toolkit-target]');
            if (wasEditing || url.searchParams.has('phrase')) field?.focus({preventScroll:true});
            if (field && (field.getBoundingClientRect().top > innerHeight - 60 || field.getBoundingClientRect().bottom < 60))
                field.scrollIntoView({block:'center'});
        } catch (error) {
            if (request !== controller) return;
            message(body ? 'Save could not be confirmed. Check the saved version before retrying.' : 'Could not load the phrase. Try again.');
            previous();
        } finally {
            if (request === controller) {
                saving = false;
                view.inert = false;
                view.removeAttribute('aria-busy');
            }
        }
    }
    shell.addEventListener('click', event => {
        const pane = event.target.closest('[data-pane]');
        if (pane) {
            const name = pane.dataset.pane;
            panes[name] = !panes[name];
            syncPanes();
            
            return;
        }
        const link = event.target.closest('.trn-queue-list a,.trn-editor-nav a,.phrase-pagination a,[data-phrase-bookmarks] a');
        if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        open(new URL(link.href), undefined, false, link.dataset.step === '-1' && !new URL(link.href).searchParams.has('phrase'));
    });
    shell.addEventListener('submit', event => {
        const form = event.target;
        if (!form.matches('.phrase-filters,[data-phrase-edit]') || event.defaultPrevented) return;
        event.preventDefault();
        const url = new URL(form.action);
        const data = new URLSearchParams(new FormData(form));
        if (form.matches('.phrase-filters')) {
            url.search = data;
            return open(url);
        }
        const button = event.submitter;
        if (!button || saving) return;
        if ([...view.querySelectorAll('[name=note],[name=sourceText],[name=csv]')].some(el => el.value !== el.defaultValue) &&
            !confirm('Continue and discard unsaved notes, new phrases or CSV edits?')) return;
        data.set('action', button.value);
        data.delete('nextPhrase');
        const advance = !!window.ullmsTranslatorSettings?.advance;
        if (button.matches('[data-advance-save]') ? !advance : button.matches('[data-save-phrase]') && advance) {
            const next = adjacent(1);
            if (next) {
                const query = new URL(next.href).searchParams;
                if (query.has('phrase')) data.set('nextPhrase', query.get('phrase'));
                else data.set('advancePage', query.get('page'));
            }
        }
        open(url, data);
    }, true);
    window.addEventListener('popstate', () => {
        if (location.href.split('#')[0] !== currentURL.split('#')[0]) open(new URL(location.href), undefined, true);
    });
    document.addEventListener('keydown', event => {
        if (!event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.defaultPrevented ||
            window.ullmsTranslatorSettings?.shortcuts === false || document.querySelector('dialog[open]') ||
            !['ArrowUp','ArrowDown'].includes(event.key) || event.target.closest('select,[data-scratch]')) return;
        event.preventDefault();
        find('[data-step="' + (event.key === 'ArrowUp' ? -1 : 1) + '"]')?.click();
    });
    document.addEventListener('phrase:queue', updateSteps);
    decorate();
})();
