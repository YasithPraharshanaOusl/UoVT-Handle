(() => {
    const shell = document.querySelector('[data-translator-page="phrases"]');
    const bar = shell?.querySelector('[data-mode-controls]');
    if (!bar || !window.fetch || !window.AbortController) return;
    const find = key => shell.querySelector(key);
    const view = () => find('[data-phrase-view]');
    const reviewer = shell.dataset.reviewer === 'true';
    const scratch = find('.pl-scratch');
    const scan = bar.querySelector('[data-list="missing"]');
    window.ullmsTranslatorIcon?.(scan, 'alerts', scan.title);
    const one = key => scratch.querySelector(key);
    const field = () => view().querySelector('[data-toolkit-target]');
    let loading = false;
    async function openScratch() {
        scratch.showModal();
        if (!one('[data-scratch]')) {
            if (loading) return;
            loading = true;
            const notice = one('[data-scratch-status]');
            notice.textContent = 'Loading tools…';
            one('[data-load-source]').disabled = one('[data-use-scratch]').disabled = true;
            try {
                const url = '/team/translator/toolkit' + (reviewer ? '?workspace=reviewer' : '');
                const response = await fetch(url,{headers:{'X-Scratch-Editor':'1'},cache:'no-store',mode:'same-origin'});
                if (!response.ok) throw Error();
                const data = await response.json();
                if (data.owner !== shell.dataset.translatorOwner) throw Error();
                const root = new DOMParser().parseFromString(data.html,'text/html').querySelector('[data-toolkit]');
                root.removeAttribute('data-toolkit');
                root.dataset.scratch = '';
                scratch.append(root);
                const language = root.querySelector('[data-toolkit-language]');
                language.value = view().dataset.language;
                root.dispatchEvent(new Event('scratch:mounted',{bubbles:true}));
                root.querySelector('[data-toolkit-target]').lang = language.value;
                window.dispatchEvent(new Event('translator-language-change'));
                notice.textContent = '';
            } catch {
                notice.textContent = 'Could not load the tools. Close and reopen to retry.';
                return;
            } finally { loading = false; }
        }
        if (scratch.open) one('[data-toolkit-source]').focus();
        syncScratch();
    }
    function syncScratch() {
        if (!one('[data-scratch]')) return;
        const target = field();
        const value = one('[data-toolkit-target]').value;
        one('[data-load-source]').disabled = !target;
        one('[data-use-scratch]').disabled = !target || target.readOnly || !value ||
            one('[data-toolkit-language]').value !== view().dataset.language ||
            value.length + target.value.length - (target.selectionEnd - target.selectionStart) > target.maxLength;
    }
    scratch.addEventListener('input',syncScratch,true);
    scratch.addEventListener('change',syncScratch);
    scratch.addEventListener('click', () => { if (scratch.open) syncScratch(); });
    one('[data-close-scratch]').onclick = () => scratch.close();
    one('[data-load-source]').onclick = () => {
        const source = one('[data-toolkit-source]');
        if (source.value && !confirm('Replace the scratch source with the current English phrase?')) return;
        source.value = view().querySelector('[data-toolkit-source]').value;
        source.dispatchEvent(new Event('input'));
    };
    one('[data-use-scratch]').onclick = () => {
        syncScratch();
        if (one('[data-use-scratch]').disabled) return;
        const target = field();
        if (target.selectionStart !== target.selectionEnd && !confirm('Replace the selected translation text?')) return;
        target.setRangeText(one('[data-toolkit-target]').value,target.selectionStart,target.selectionEnd,'end');
        target.dispatchEvent(new Event('input'));
        scratch.close();
        target.focus();
    };
    find('[data-open-scratch]').onclick = openScratch;

    shell.addEventListener('click',async event => {
        const button = event.target.closest('[data-read-guide]');
        if (!button) return;
        const output = view().querySelector('[data-guide-text]');
        output.hidden = false;
        output.textContent = 'Loading…';
        button.disabled = true;
        const query = new URLSearchParams({language:view().dataset.language});
        if (reviewer) query.set('workspace','reviewer');
        try {
            const result = await fetch('/team/translator/style-guide?' + query,{headers:{'X-Phrase-Guide':'1'},cache:'no-store',mode:'same-origin'});
            if (!result.ok) throw Error();
            const data = await result.json();
            if (data.owner !== shell.dataset.translatorOwner || data.language !== query.get('language')) throw Error();
            output.textContent = data.guide || 'No guide yet for this language.';
            button.hidden = true;
        } catch {
            output.textContent = 'Could not load this guide. Try again.';
            button.disabled = false;
        }
    });
    const panel = document.createElement('section');
    panel.className = 'trn-panel phrase-queue pl-missing';
    panel.setAttribute('aria-label','Missing translations');
    panel.innerHTML = `<form><input aria-label="Search missing phrases" name="q" placeholder="Search scan…" type="search" maxlength="200">
        <select name="status" aria-label="Scan status"><option value="">All discovered</option>
        <option value="untranslated">Needs translation</option><option value="invalid">Broken</option>
        <option value="new">Not registered</option><option value="assigned">Assigned</option>
        <option value="draft">Draft</option><option value="returned">Returned</option>
        <option value="review">In review</option></select><button class="trn-secondary">Find</button></form>
        <p role="status"></p><ul class="trn-queue-list"></ul>
        <footer><button type="button" class="trn-secondary" aria-label="Previous scan page">‹</button>
        <span></span><button type="button" class="trn-secondary" aria-label="Next scan page">›</button></footer>
        <a data-full-queue>Open full queue</a>`;
    const form = panel.querySelector('form'), list = panel.querySelector('ul'), status = panel.querySelector('p');
    const [prev,next] = panel.querySelectorAll('footer button');
    let missing = false, page = 1, language, request, scroll = 0;
    const refresh = () => document.dispatchEvent(new Event('phrase:queue'));
    function mark() {
        const selected = view().querySelector('[data-phrase-edit]')?.dataset.phrase;
        for (const a of list.querySelectorAll('a')) {
            if (a.dataset.scanId === selected) a.setAttribute('aria-current','true');
            else a.removeAttribute('aria-current');
        }
    }
    async function load(n) {
        request?.abort();
        const controller = request = new AbortController();
        const query = new URLSearchParams(new FormData(form));
        query.set('language',language);
        query.set('page',n);
        if (reviewer) query.set('workspace','reviewer');
        const url = '/team/translator/missing-phrases?' + query;
        panel.querySelector('[data-full-queue]').href = url;
        prev.disabled = next.disabled = true;
        status.textContent = 'Loading scan…';
        list.replaceChildren();
        panel.querySelector('footer span').textContent = '';
        refresh();
        try {
            const response = await fetch(url,{headers:{'X-Phrase-Queue':'1'},signal:controller.signal,cache:'no-store',mode:'same-origin'});
            if (!response.ok) throw Error();
            const data = await response.json();
            if (controller !== request) return;
            if (data.owner !== shell.dataset.translatorOwner || data.language !== language) throw Error();
            page = data.page;
            prev.disabled = page <= 1;
            next.disabled = page >= data.pages;
            panel.querySelector('footer span').textContent = page + ' / ' + data.pages;
            status.textContent = data.total ? data.total + ' discovered' : data.emptyMessage;
            for (const item of data.items) {
                const li = document.createElement('li'), row = document.createElement(item.phrase ? 'a' : 'div');
                const label = document.createElement('small');
                row.textContent = item.source;
                label.textContent = item.status;
                row.append(label);
                if (item.phrase) {
                    const link = new URL(view().querySelector('.phrase-filters').action);
                    link.search = new URLSearchParams(new FormData(view().querySelector('.phrase-filters')));
                    link.searchParams.set('language',language);
                    link.searchParams.set('phrase',item.phrase);
                    row.href = link.href;
                    row.dataset.scanId = item.phrase;
                }
                li.append(row);
                list.append(li);
            }
            mark();
            refresh();
        } catch {
            if (controller === request) status.textContent = 'Scan unavailable. Choose Find to retry or open the full queue.';
        }
    }
    form.onsubmit = event => { event.preventDefault(); load(1); };
    prev.onclick = () => load(page-1);
    next.onclick = () => load(page+1);
    function show(value, reload = false) {
        missing = value;
        const current = view();
        current.dataset.missing = String(value);
        scan.setAttribute('aria-pressed',String(value));
        if (!value) {
            scroll = list.scrollTop;
            panel.remove();
            request?.abort();
            request = null;
            refresh();
            return;
        }
        current.querySelector('.phrase-workspace').prepend(panel);
        list.scrollTop = scroll;
        if (language !== current.dataset.language) {
            language = current.dataset.language;
            form.reset();
            page = 1;
            reload = true;
        }
        if (reload) load(page);
        else mark();
    }
    function switchList(value) {
        if (shell.dataset.focus === 'true') find('[data-focus-toggle]').click();
        if (view().dataset.queue === 'false') bar.querySelector('[data-mode="standard"]')?.click();
        show(value,value);

    }
    scan.onclick = () => switchList(!missing);
    // A status pill always returns to the library list.
    shell.addEventListener('click', event => { if (missing && event.target.closest('.pl-status a')) show(false); });
    // The view is replaced on every navigation, so the shared buttons move into each new toolbar.
    function dock() {
        const head = view().querySelector('.trn-phrase-head');
        (head.querySelector('.pl-status') || head).append(scan);
        head.append(bar);
    }
    shell.addEventListener('submit', event => {
        if (event.target.matches('.phrase-filters:not([data-dictionary])') && missing) show(false);
    });
    document.addEventListener('phrase:leaving', () => { if (missing) scroll = list.scrollTop; });
    document.addEventListener('phrase:mounted', event => {
        dock();
        if (missing) show(true,!!event.detail?.saved);
        if (scratch.open) syncScratch();
    });
    dock();
    bar.hidden = false;
    show(false);
})();
