(() => {
    const shell = document.querySelector('[data-translator-page="phrases"]');
    const feedback = shell?.querySelector('[data-phrase-feedback]');
    let view = shell?.querySelector('[data-phrase-view]');
    if (!view || !feedback || !window.fetch || !window.AbortController) return;
    const find = selector => view.querySelector(selector);
    const paths = {
        prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7',
        copy:'M8 8h12v13H8zM4 16H3V3h12v1',
        bookmark:'M6 3h12v18l-6-4-6 4z',
        queue:'M3 4h18v16H3zM10 4v16M6 9h1M6 13h1',
        feed:'M3 4h18v16H3zM14 4v16M17 9h1M17 13h1',
        suggestions:'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',
        search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
        preview:'M2 12Q12-3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
        history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
        add:'M12 4v16M4 12h16', file:'M5 3h10l4 4v14H5zM9 11h6M9 15h6',
        view:'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z',
        check:'M4 12l5 5L20 6', missing:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
        technical:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16'
    };
    function icon(el, name, label) {
        if (!el || !paths[name]) return;
        el.title = label || el.textContent.trim();
        el.setAttribute('aria-label', el.title);
        el.dataset.glyph = name;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox','0 0 24 24');
        svg.setAttribute('aria-hidden','true');
        path.setAttribute('d', paths[name]);
        svg.append(path);
        el.replaceChildren(svg);
    }
    const panes = {queue:true, feed:true};
    const paneKey = 'ullms-phrase-panes:' + shell.dataset.translatorOwner;
    try {
        const prefs = JSON.parse(sessionStorage.getItem(paneKey));
        for (const name of Object.keys(panes)) panes[name] = prefs?.[name] !== false;
    } catch { /* Session preferences are optional. */ }
    function syncPanes() {
        for (const button of view.querySelectorAll('[data-pane]')) {
            const name = button.dataset.pane;
            button.hidden = false;
            button.setAttribute('aria-expanded', String(panes[name]));
            view.dataset[name] = String(panes[name]);
        }
    }
    function adjacent(direction) {
        const row = find('.trn-queue-list [aria-current]')?.closest('li');
        const sibling = direction > 0 ? row?.nextElementSibling : row?.previousElementSibling;
        return sibling?.querySelector('a') || (row && find(direction > 0 ? '[data-phrase-next-page]' : '.phrase-pagination a:not([data-phrase-next-page])'));
    }
    function decorate() {
        for (const el of view.querySelectorAll('[data-copy]')) icon(el, 'copy');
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
        const nav = find('.trn-editor-nav');
        syncPanes();
        if (!nav) { view.dataset.queue = "true"; return; }
        nav.querySelectorAll('a').forEach(link => link.remove());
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
            document.dispatchEvent(new Event('phrase:mounted'));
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
            try { sessionStorage.setItem(paneKey, JSON.stringify(panes)); } catch { /* optional */ }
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
            !['ArrowUp','ArrowDown'].includes(event.key) || event.target.closest('select')) return;
        event.preventDefault();
        find('[data-step="' + (event.key === 'ArrowUp' ? -1 : 1) + '"]')?.click();
    });
    decorate();
})();
