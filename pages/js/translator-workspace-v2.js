(() => {
    const shell = document.querySelector('.trn-v2');
    if (!shell) return;
    const toggle = shell.querySelector('[data-rail-toggle]');
    const mobile = matchMedia('(max-width:760px)');
    const key = 'ullms-translator-rail:' + shell.dataset.translatorOwner;
    let collapsed = false;
    try { const stored = localStorage.getItem(key); collapsed = stored === '1' || (stored === null && shell.dataset.translatorPage === 'phrases' && !mobile.matches); } catch { /* storage disabled */ }
    shell.dataset.navReady = 'true';
    shell.dataset.mobileOpen = 'false';
    const sync = () => {
        shell.dataset.railCollapsed = String(collapsed);
        toggle.setAttribute('aria-expanded', String(mobile.matches ? shell.dataset.mobileOpen === 'true' : !collapsed));
        toggle.hidden = false;
    };
    sync();
    toggle.addEventListener('click', () => {
        if (mobile.matches) shell.dataset.mobileOpen = String(shell.dataset.mobileOpen !== 'true');
        else {
            collapsed = !collapsed;
            try { localStorage.setItem(key, collapsed ? '1' : '0'); } catch { /* one-page preference */ }
        }
        sync();
    });
    mobile.addEventListener('change', () => { shell.dataset.mobileOpen = 'false'; sync(); });
    const command = shell.querySelector('[data-command-dialog]');
    const shortcuts = shell.querySelector('[data-shortcuts-dialog]');
    const trigger = shell.querySelector('[data-open-command]');
    const help = shell.querySelector('[data-shortcut-toggle]');
    const query = command.querySelector('input[name=q]');
    const language = command.querySelector('[data-command-language]');
    const results = command.querySelector('[data-command-results]');
    const links = [...shell.querySelectorAll('.trn-nav-link')];
    const empty = command.querySelector('[data-command-empty]');
    const render = () => {
        const term = query.value.trim().toLocaleLowerCase();
        results.replaceChildren();
        for (const link of links) {
            const label = link.querySelector('.trn-nav-label').textContent;
            if (term && !label.toLocaleLowerCase().includes(term) && !link.getAttribute('title').toLocaleLowerCase().includes(term)) continue;
            const row = document.createElement('a');
            row.href = link.href; row.textContent = label; results.append(row);
        }
        empty.hidden = results.children.length > 0;
    };
    const open = dialog => {
        if (dialog.open) return;
        if (dialog === command) {
            query.value = '';
            const current = shell.querySelector('.phrase-filters [name=language]')?.value || new URLSearchParams(location.search).get('language');
            language.disabled = !current;
            language.value = current || '';
            render();
        }
        dialog.showModal();
        if (dialog === command) query.focus();
    };
    if (typeof command.showModal === 'function') {
        trigger.hidden = false; help.hidden = false;
        trigger.addEventListener('click', () => open(command));
        help.addEventListener('click', () => open(shortcuts));
        query.addEventListener('input', render);
        for (const dialog of [command, shortcuts]) {
            dialog.querySelector('[data-close-dialog]').addEventListener('click', () => dialog.close());
            dialog.addEventListener('click', e => { if (e.target === dialog) { const rect=dialog.getBoundingClientRect(); if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom) dialog.close(); } });
            dialog.addEventListener('close', () => (dialog === command ? trigger : help).focus());
        }
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && (command.open || shortcuts.open)) {
                event.preventDefault(); (command.open ? command : shortcuts).close(); return;
            }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && window.ullmsTranslatorSettings?.shortcuts !== false) {
                event.preventDefault();
                if (shortcuts.open) shortcuts.close();
                if (command.open) command.close(); else open(command);
            }
            if (event.key === 'Escape' && mobile.matches && shell.dataset.mobileOpen === 'true' && !command.open && !shortcuts.open) { shell.dataset.mobileOpen = 'false'; sync(); toggle.focus(); }
        });
    }
    // Sample values never change the stored translation.
    document.addEventListener('phrase:mounted', mountPreview);
    mountPreview();
    function mountPreview() {
    const preview = shell.querySelector('[data-template-preview]');
    if (preview) {
        const source = shell.querySelector('[data-toolkit-source]');
        const target = shell.querySelector('[data-toolkit-target]');
        const renderPreview = () => {
            const fields = new Map([...preview.querySelectorAll('[data-template-value]')].map(input => [input.dataset.templateValue, input.value]));
            const replace = text => text.replace(/\{([A-Za-z][A-Za-z0-9_-]*)\}/g, (raw, name) => fields.has(name) ? fields.get(name) : raw);
            preview.querySelector('[data-template-source]').textContent = replace(source.value);
            preview.querySelector('[data-template-target]').textContent = replace(target.value) || 'No translation yet.';
        };
        preview.addEventListener('input', renderPreview);
        target.addEventListener('input', renderPreview);
        renderPreview();
    }
    }
})();
