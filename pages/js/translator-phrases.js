(() => {
    document.addEventListener("phrase:mounted", mount);
    mount();
    function mount() {
    const selection = document.querySelector('[data-select-visible]');
    const rows = [...document.querySelectorAll('[data-select-phrase]')];
    const bulk = document.querySelector('#phrase-delete button');
    function updateSelection() {
        if (!selection) return;
        const count = rows.filter(input => input.checked).length;
        selection.checked = count > 0 && count === rows.length;
        selection.indeterminate = count > 0 && count < rows.length;
        if (bulk) {
            bulk.disabled = bulk.hidden = !count;
            bulk.textContent = 'Delete (' + count + ')';
            bulk.form.dataset.confirm = 'Delete ' + count + ' selected phrase(s) and all their translations?';
        }
    }
    selection?.addEventListener('change', () => {
        for (const input of rows) input.checked = selection.checked;
        updateSelection();
    });
    for (const input of rows) input.addEventListener('change', updateSelection);
    updateSelection();
    document.querySelector('.trn-queue-bulk')?.addEventListener('toggle', event => {
        if (event.currentTarget.open) return;
        for (const input of rows) input.checked = false;
        updateSelection();
    });
    const saveHint = document.querySelector('[data-save-hint]');
    if (saveHint) saveHint.hidden = window.ullmsTranslatorSettings?.shortcuts === false;
    for (const form of document.querySelectorAll('[data-confirm]')) {
        form.addEventListener('submit', event => {
            if (!window.confirm(form.dataset.confirm)) event.preventDefault();
        });
    }
    const shell = document.querySelector('[data-translator-owner]');
    const bookmarks = document.querySelector('[data-phrase-bookmarks]');
    const bookmark = document.querySelector('[data-bookmark-phrase]');
    if (shell && bookmarks) {
        const key = 'ullms-phrase-bookmarks:' + shell.dataset.translatorOwner;
        let items = [];
        try {
            const value = JSON.parse(localStorage.getItem(key) || '[]');
            if (Array.isArray(value)) items = value;
        } catch { /* Bookmarks remain usable for the current page. */ }
        const marked = item => item.id === bookmark?.dataset.bookmarkId && item.language === bookmark?.dataset.bookmarkLanguage;
        function renderBookmarks() {
            bookmarks.hidden = !items.length;
            const list = bookmarks.querySelector('ul'); list.replaceChildren();
            for (const item of items) {
                const row = document.createElement('li');
                const link = document.createElement('a');
                const workspace = shell.dataset.translatorOwner.startsWith('reviewer:') ? 'reviewer' : '';
                link.href = '/team/translator/phrases?' + new URLSearchParams({ phrase: item.id, language: item.language, workspace });
                link.textContent = item.label; row.append(link); list.append(row);
            }
            if (bookmark) {
                const saved = items.some(marked);
                bookmark.hidden = false;
                bookmark.setAttribute('aria-pressed', saved);
                bookmark.title = saved ? 'Remove bookmark' : 'Bookmark';
                bookmark.setAttribute('aria-label', bookmark.title);
            }
        }
        bookmark?.addEventListener('click', () => {
            if (items.some(marked)) items = items.filter(item => !marked(item));
            else items.unshift({ id: bookmark.dataset.bookmarkId, language: bookmark.dataset.bookmarkLanguage, label: bookmark.dataset.bookmarkLabel });
            items = items.slice(0, 100);
            try { localStorage.setItem(key, JSON.stringify(items)); } catch { /* Keep this page's bookmarks visible. */ }
            renderBookmarks();
        });
        renderBookmarks();
    }
    const note = document.querySelector('[data-private-note]');
    if (note) {
        const form = note.querySelector('[data-note-form]');
        const field = form.elements.note;
        const save = form.querySelector('button');
        const status = form.querySelector('[data-note-status]');
        let loaded = false;
        note.addEventListener('toggle', async () => {
            if (!note.open || loaded) return;
            status.textContent = 'Loading your note…';
            try {
                const response = await fetch(note.dataset.noteUrl, { credentials: 'same-origin' });
                if (!response.ok) throw new Error();
                field.defaultValue = field.value = (await response.json()).note;
                loaded = true; field.disabled = false; save.disabled = false; status.textContent = '';
            } catch { status.textContent = 'Private notes are unavailable.'; }
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!loaded || save.disabled) return;
            save.disabled = true;
            try {
                const sent = field.value;
                const response = await fetch(note.dataset.noteUrl, {
                    method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': shell.dataset.csrfToken },
                    body: new URLSearchParams({ note: field.value })
                });
                const result = await response.json();
                if (response.ok && !result.error) field.defaultValue = sent;
                status.textContent = result.message || result.error || 'The note could not be saved.';
            } catch { status.textContent = 'The note could not be saved.'; }
            finally { save.disabled = false; }
        });
    }
    const csvImport = document.querySelector('[data-csv-import]');
    const csvFile = csvImport?.querySelector('[data-csv-file]');
    csvFile?.addEventListener('change', async () => {
        const file = csvFile.files[0];
        const status = csvImport.querySelector('[data-csv-status]');
        if (!file) return;
        try {
            if (file.size > 27000) throw new Error('Choose a smaller CSV file.');
            const contents = await file.text();
            if (file !== csvFile.files[0]) return;
            if (contents.length > 9000) throw new Error('Choose a CSV file of up to 9,000 characters.');
            csvImport.elements.csv.value = contents;
            status.textContent = 'CSV loaded. Choose Import drafts to save it.';
        } catch (error) {
            csvImport.elements.csv.value = '';
            status.textContent = error.message || 'The file could not be read.';
        }
    });

    // Helper tabs. Without JavaScript every pane stays visible, one below the other.
    const tabList = document.querySelector('[data-helper-tabs]');
    if (tabList) {
        const tabs = [...tabList.querySelectorAll('[data-helper-tab]')];
        const panes = [...document.querySelectorAll('[data-helper-pane]')];
        const show = id => {
            for (const tab of tabs) {
                const active = tab.dataset.helperTab === id;
                tab.setAttribute('aria-selected', active); tab.tabIndex = active ? 0 : -1;
            }
            for (const pane of panes) { pane.hidden = pane.dataset.helperPane !== id; pane.tabIndex = 0; pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', 'helper-tab-' + pane.dataset.helperPane); }
        };
        const tabKey = 'ullms-phrase-helper:' + (shell?.dataset.translatorOwner || 'guest');
        let chosen = 'suggestions';
        try { chosen = sessionStorage.getItem(tabKey) || chosen; } catch { /* Tabs still switch on this page. */ }
        const choose = id => { show(id); try { sessionStorage.setItem(tabKey, id); } catch { /* Not remembered. */ } };
        for (const [index, tab] of tabs.entries()) {
            tab.addEventListener('click', () => choose(tab.dataset.helperTab));
            tab.addEventListener('keydown', event => {
                const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                if (!step && !['Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length];
                choose(next.dataset.helperTab); next.focus();
            });
        }
        tabList.hidden = false;
        show(tabs.some(tab => tab.dataset.helperTab === chosen) ? chosen : 'suggestions');
    }
    // Keep the open phrase in view inside the list after each page load.
    const current = document.querySelector('.phrase-queue [aria-current]');
    const list = current?.closest('.trn-queue-list');
    if (list && !list.closest('[data-remounted]')) list.scrollTop += current.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3;

    const form = document.querySelector('[data-phrase-edit]');
    const target = form?.querySelector('[data-toolkit-target]');
    if (!target || target.readOnly) return;
    const submit = form.querySelector('[data-submit-phrase]');
    const save = form.querySelector('[data-save-phrase]');
    const dirty = () => target.value !== form.dataset.original;
    const warnUnsaved = event => {
        if (!dirty()) return;
        event.preventDefault();
        event.returnValue = '';
    };
    function updateGuard() {
        form.toggleAttribute('data-dirty', dirty());
        const indicator = form.querySelector('[data-unsaved]');
        if (indicator) indicator.hidden = !dirty();
        if (submit) submit.disabled = dirty();
        if (dirty()) window.addEventListener('beforeunload', warnUnsaved);
        else window.removeEventListener('beforeunload', warnUnsaved);
    }
    function useText(value) {
        target.value = value;
        target.dispatchEvent(new Event('input'));
        target.focus();
    }
    target.addEventListener('input', updateGuard);
    form.addEventListener('submit', event => {
        if (!event.defaultPrevented) window.removeEventListener('beforeunload', warnUnsaved);
    });
    document.addEventListener('phrase:leaving', () => {
        window.removeEventListener('beforeunload', warnUnsaved);
        window.removeEventListener('pageshow', updateGuard);
    }, { once:true });
    window.addEventListener('pageshow', updateGuard);
    updateGuard();

    for (const button of document.querySelectorAll('[data-use-history]')) {
        button.addEventListener('click', () => {
            if (dirty() && !window.confirm('Replace the unsaved text with this revision?')) return;
            useText(button.closest('details').querySelector('[data-history-text]').textContent);
        });
    }

    const recovery = form.querySelector('[data-draft-recovery]');
    if (recovery) {
        const language = form.querySelector('[data-toolkit-language]').value;
        const key = 'ullms-phrase-draft:' + JSON.stringify([form.dataset.owner, language, form.dataset.phrase]);
        let local;
        let copy;
        try {
            local = window.localStorage;
            copy = JSON.parse(local.getItem(key) || 'null');
        } catch { /* The editor still supports server saves without browser storage. */ }
        const hideRecovery = () => { recovery.hidden = true; };
        if (typeof copy?.text === 'string' && copy.text !== target.value && copy.text !== form.dataset.original) {
            recovery.hidden = false;
            recovery.querySelector('[data-recovery-status]').textContent = copy.revision === form.dataset.revision && copy.original === form.dataset.original
                ? 'An unsaved browser copy is available.' : 'An older browser copy is available. Compare it with your current draft before saving.';
            recovery.querySelector('[data-restore-recovery]').addEventListener('click', () => { hideRecovery(); useText(copy.text.slice(0, 4000)); });
            recovery.querySelector('[data-discard-recovery]').addEventListener('click', () => {
                hideRecovery();
                try { local.removeItem(key); } catch { /* Browser storage may be disabled. */ }
            });
        } else if (copy?.text === form.dataset.original) {
            try { local.removeItem(key); } catch { /* Browser storage may be disabled. */ }
        }
        target.addEventListener('input', () => {
            try {
                if (dirty()) local.setItem(key, JSON.stringify({ text: target.value, original: form.dataset.original, revision: form.dataset.revision }));
                else local.removeItem(key);
            } catch { /* Keep the text in the editor when browser storage is unavailable. */ }
        });
    }

    target.addEventListener('keydown', event => {
        if (event.isComposing || event.repeat || window.ullmsTranslatorSettings?.shortcuts === false || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        form.requestSubmit(save);
    });
    }
})();
