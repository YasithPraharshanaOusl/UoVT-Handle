// Progressive enhancement of the simple Admin translation page only.
// The current 25 phrases are already available in the rendered queue.
(() => {
    const main = document.querySelector('.qa-translations');
    let region = main?.querySelector('[data-admin-phrase-region]');
    if (!region || !window.fetch || !window.DOMParser || !window.history?.replaceState) return;
    let busy = false;
    const editor = () => region.querySelector('[data-phrase-edit]');
    const field = () => editor()?.querySelector('[data-toolkit-target]');
    const rows = () => [...region.querySelectorAll('[data-inline-phrase]')];
    const dirty = () => !!field() && field().value !== editor().dataset.original;
    const mayLeave = () => !dirty() || window.confirm('Discard your unsaved translation?');
    function warnUnsaved(event) {
        if (!dirty()) return;
        event.preventDefault();
        event.returnValue = '';
    }
    function updateGuard() {
        if (dirty()) window.addEventListener('beforeunload', warnUnsaved);
        else window.removeEventListener('beforeunload', warnUnsaved);
    }
    function feedback(message, error = false, saving = false) {
        const top = region.querySelector('[data-phrase-feedback]');
        const inline = region.querySelector('[data-phrase-editor-feedback]');
        const node = saving && inline ? inline : top;
        for (const other of [top, inline]) {
            if (other && other !== node) { other.hidden = true; other.textContent = ''; }
        }
        if (!node) return;
        node.hidden = !message;
        node.className = message ? 'trn-notice ' + (error ? 'is-error' : 'is-success') : '';
        node.textContent = message;
    }
    function setLocation(url) {
        // Do not add a browser-history entry for every phrase selection.
        window.history.replaceState(window.history.state, '', url);
    }
    function safeUrl(value) {
        const url = new URL(value, window.location.href);
        return url.origin === window.location.origin && url.pathname === window.location.pathname ? url : null;
    }
    function select(row) {
        const form = editor();
        const target = field();
        const url = safeUrl(row.href);
        if (!form || !target || !url) return false;
        if (row.getAttribute('aria-current') === 'true') return true;
        if (!mayLeave()) return true;
        for (const link of rows()) link.removeAttribute('aria-current');
        row.setAttribute('aria-current', 'true');
        const source = form.querySelector('[data-toolkit-source]');
        source.value = row.querySelector('.trn-queue-copy > span').textContent;
        target.value = row.dataset.translation;
        form.dataset.original = target.value;
        url.hash = '';
        form.action = url.href;
        const skip = form.querySelector('[data-phrase-skip]');
        const next = rows().slice(rows().indexOf(row) + 1).find(link => link.dataset.technical === 'false');
        const nextPage = region.querySelector('.phrase-pagination a[data-phrase-next-page]');
        const skipUrl = next?.href || (nextPage ? nextPage.href + '#phrase-edit' : '');
        skip.hidden = !skipUrl;
        if (skipUrl) skip.href = skipUrl;
        else skip.removeAttribute('href');
        region.querySelector('[data-phrase-server-notice]')?.remove();
        feedback('');
        setLocation(row.href);
        updateGuard();
        // Focus the editor only when the library and editor stack on a narrow screen.
        if (window.matchMedia('(max-width: 900px)').matches) {
            document.getElementById('phrase-edit')?.scrollIntoView({ block: 'start' });
            target.focus({ preventScroll: true });
        }
        return true;
    }
    async function request(url, options = {}, saving = false) {
        if (busy) return;
        busy = true;
        const oldTarget = field();
        const queue = region.querySelector('.trn-queue-list');
        const queueScroll = queue?.scrollTop || 0;
        const oldPage = new URL(window.location.href).searchParams.get('page') || '1';
        const oldLanguage = editor()?.querySelector('[data-toolkit-target]')?.lang;
        const oldQuery = new URL(window.location.href).searchParams;
        const oldFocus = document.activeElement;
        const controls = [...region.querySelectorAll('button, input, select')].filter(node => !node.disabled);
        for (const control of controls) control.disabled = true;
        if (oldTarget) oldTarget.readOnly = true;
        region.setAttribute('aria-busy', 'true');
        feedback(saving ? 'Saving translation…' : 'Loading phrases…', false, saving);
        try {
            const response = await fetch(url.href, { ...options, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'text/html' } });
            const finalUrl = safeUrl(response.url);
            if (!finalUrl) throw new Error('Your session may have expired. Sign in again in another tab; your text is still here.');
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            const incoming = doc.querySelector('.qa-translations [data-admin-phrase-region]');
            if (!incoming) throw new Error(saving ? 'Unable to confirm the save. Your text is still here; check your connection or session before retrying.' : 'Unable to load phrases. Try again.');
            if (!response.ok) {
                const notice = incoming.querySelector('[data-phrase-server-notice]');
                throw new Error(notice?.textContent || 'The request could not be completed.');
            }
            // Only replace this bounded server-rendered region, not the shell, sidebar,
            // language-management accordion, or the document itself.
            const old = region;
            region = document.importNode(incoming, true);
            old.replaceWith(region);
            const advanced = main.querySelector('.admin-translator-heading a');
            const newAdvanced = doc.querySelector('.admin-translator-heading a');
            if (advanced && newAdvanced) advanced.setAttribute('href', newAdvanced.getAttribute('href'));
            const newQueue = region.querySelector('.trn-queue-list');
            const newQuery = finalUrl.searchParams;
            const sameList = (newQuery.get('page') || '1') === oldPage
                && field()?.lang === oldLanguage
                && ['q', 'status'].every(key => (newQuery.get(key) || (key === 'status' ? 'all' : '')) === (oldQuery.get(key) || (key === 'status' ? 'all' : '')));
            if (newQueue && sameList) newQueue.scrollTop = queueScroll;
            const current = region.querySelector('[data-inline-phrase][aria-current="true"]');
            setLocation(current?.href || finalUrl.href);
            updateGuard();
            if (saving) {
                const notice = region.querySelector('[data-phrase-server-notice]');
                const inline = region.querySelector('[data-phrase-editor-feedback]');
                if (notice && inline) { feedback(notice.textContent, false, true); notice.remove(); }
            }
            if (saving && field()) field().focus({ preventScroll: true });
            else if (current) current.focus({ preventScroll: true });
            if (saving || url.hash === '#phrase-edit') {
                if (current && newQueue && !sameList) current.scrollIntoView({ block: 'nearest' });
                if (window.matchMedia('(max-width: 900px)').matches) document.getElementById('phrase-edit')?.scrollIntoView({ block: 'start' });
            }
        } catch (error) {
            feedback(error.message || 'The request failed. Please try again.', true, saving);
            if (oldFocus instanceof HTMLElement) {
                // Re-enable before restoring keyboard focus after a failed request.
                for (const control of controls) control.disabled = false;
                oldFocus.focus({ preventScroll: true });
            }
        } finally {
            busy = false;
            region.removeAttribute('aria-busy');
            for (const control of controls) control.disabled = false;
            if (oldTarget) oldTarget.readOnly = false;
            updateGuard();
        }
    }
    main.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('a[data-inline-phrase], a[data-phrase-skip], .phrase-pagination a');
        if (!link || !region.contains(link) || !link.hasAttribute('href')) return;
        const url = safeUrl(link.href);
        if (!url) return;
        event.preventDefault();
        if (busy) return;
        const requested = rows().find(row => row.href === link.href);
        if (requested && select(requested)) return;
        if (mayLeave()) request(url);
    });
    main.addEventListener('submit', event => {
        const form = event.target;
        if (!region.contains(form)) return;
        const saving = form.matches('[data-phrase-edit]');
        if (!saving && !form.matches('.phrase-filters')) return;
        const url = safeUrl(form.action);
        if (!url) return;
        event.preventDefault();
        // The global page-navigation loader must not run for an inline submission.
        event.stopPropagation();
        if (busy || (!saving && !mayLeave())) return;
        const data = new URLSearchParams(new FormData(form));
        if (saving) {
            data.set('action', event.submitter?.value || 'save-phrase');
            request(url, { method: 'POST', body: data }, true);
        } else {
            url.search = data.toString();
            request(url);
        }
    });
    main.addEventListener('input', event => { if (event.target === field()) updateGuard(); });
    main.addEventListener('keydown', event => {
        if (event.target !== field() || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || window.ullmsTranslatorSettings?.shortcuts === false) return;
        event.preventDefault();
        if (!busy) editor().requestSubmit(editor().querySelector('[data-save-phrase]'));
    });
    window.addEventListener('pageshow', updateGuard);
    updateGuard();
})();
