(() => {
    const shell = document.querySelector('.trn-shell[data-translator-owner]');
    if (!shell) return;
    const owner = shell.dataset.translatorOwner;
    const key = 'ullms-translator-settings:' + owner;
    const defaults = { highContrast: false, density: 'compact', locale: 'en', panelSize: 'normal', font: 'system', editorSize: 'normal', layout: 'side', focus: false,
        language: '', status: 'all', advance: false, shortcuts: true, assignment: true, changes_requested: true, published: true, goal: '' };
    function read(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    }
    function write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
    }
    const stored = read(key, {});
    const savedSettings = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    const settings = { ...defaults, ...savedSettings };
    // Keep accessibility preferences, but never copy a legacy workspace theme over the site's preference.
    if (!Object.hasOwn(savedSettings, 'highContrast') && savedSettings.theme === 'contrast') settings.highContrast = true;
    delete settings.theme;
    window.ullmsTranslatorSettings = settings;
    const focus = shell.querySelector('[data-focus-toggle]');
    const densityToggle = shell.querySelector('[data-density-toggle]');
    const themeToggle = shell.querySelector('[data-theme-toggle]');
    const boot = window.ullmsTheme;
    const sharedThemeKey = 'ullms-theme';
    const themeNames = { auto: 'Auto', light: 'Light', ocean: 'Ocean', forest: 'Forest', sunset: 'Sunset', rose: 'Rose', lavender: 'Lavender', eyecare: 'Eye care', sepia: 'Sepia', dark: 'Dark', night: 'Night' };
    const validThemes = boot?.THEMES || Object.keys(themeNames);
    const themeField = shell.querySelector('[data-translator-settings] [name=theme]');
    const themeControls = [themeToggle, themeField].filter(Boolean);
    const normalizeTheme = value => validThemes.includes(value) ? value : 'auto';
    let sharedTheme = normalizeTheme(boot?.read(sharedThemeKey, 'auto'));
    for (const control of themeControls) {
        control.replaceChildren(...validThemes.map(value => new Option(themeNames[value] || value, value)));
        control.hidden = false;
    }
    function renderSharedTheme(value, animate = false) {
        sharedTheme = normalizeTheme(value);
        if (animate && boot?.switchTheme) boot.switchTheme(sharedTheme);
        else boot?.applyTheme(sharedTheme);
        for (const control of themeControls) control.value = sharedTheme;
    }
    function saveSharedTheme(value) {
        renderSharedTheme(value, true);
        try { localStorage.setItem(sharedThemeKey, sharedTheme); return true; } catch { return false; }
    }
    renderSharedTheme(sharedTheme);
    window.addEventListener('storage', event => {
        if (event.key === sharedThemeKey || event.key === null) renderSharedTheme(boot?.read(sharedThemeKey, 'auto'));
    });
    const editing = ['phrases', 'toolkit'].includes(shell.dataset.translatorPage) || Boolean(shell.querySelector('[data-studio]'));
    function apply() {
        shell.dataset.highContrast = Boolean(settings.highContrast);
        shell.dataset.density = settings.density === 'comfortable' ? 'comfortable' : 'compact';
        if (densityToggle) { densityToggle.hidden = false; densityToggle.textContent = shell.dataset.density === 'comfortable' ? 'Comfortable' : 'Compact'; densityToggle.setAttribute('aria-pressed', shell.dataset.density === 'comfortable'); }
        shell.dataset.panelSize = settings.panelSize;
        shell.dataset.editorFont = settings.font;
        shell.dataset.editorSize = settings.editorSize;
        shell.dataset.editorLayout = settings.layout;
        shell.dataset.focus = editing && Boolean(settings.focus);
        focus.hidden = !editing;
        focus.setAttribute('aria-pressed', shell.dataset.focus);
        if (settings.locale === 'si' || shell.dataset.uiLocale === 'si') {
            shell.dataset.uiLocale = settings.locale;
            if (!document.querySelector('script[data-translator-locale]')) {
                const script = document.createElement('script');
                script.src = '/js/translator-sinhala.js'; script.dataset.translatorLocale = '';
                document.head.append(script);
            }
            window.dispatchEvent(new Event('translator-language-change'));
        }
    }
    apply();
    focus.addEventListener('click', () => { settings.focus = !settings.focus; write(key, settings); apply(); });
    themeToggle?.addEventListener('change', () => { saveSharedTheme(themeToggle.value); });
    densityToggle?.addEventListener('click', () => { settings.density = shell.dataset.density === 'comfortable' ? 'compact' : 'comfortable'; write(key, settings); apply(); const field = shell.querySelector('[data-translator-settings] [name=density]'); if (field) field.value = settings.density; });

    const form = shell.querySelector('[data-translator-settings]');
    if (form) {
        for (const field of form.elements) {
            if (!Object.hasOwn(defaults, field.name)) continue;
            if (field.type === 'checkbox') field.checked = settings[field.name];
            else if (settings[field.name] !== '') field.value = settings[field.name];
        }
        form.addEventListener('submit', event => {
            event.preventDefault();
            for (const field of form.elements) {
                if (Object.hasOwn(defaults, field.name)) settings[field.name] = field.type === 'checkbox' ? field.checked : field.value;
            }
            const sharedSaved = themeField?.value === sharedTheme || saveSharedTheme(themeField?.value || sharedTheme);
            const workspaceSaved = write(key, settings);
            form.querySelector('[data-settings-status]').textContent = sharedSaved && workspaceSaved
                ? 'Settings saved for this browser.' : 'Settings applied for this page. Browser storage is unavailable.';
            apply();
        });
    }

    if (shell.dataset.translatorPage === 'phrases') {
        const query = new URLSearchParams(location.search);
        const filters = shell.querySelector('form.phrase-filters');
        if (filters && !query.has('language') && !query.has('status')) {
            const languages = [...filters.elements.language.options];
            if (settings.language && languages.some(option => option.value === settings.language)) query.set('language', settings.language);
            if (['translated', 'missing'].includes(settings.status)) query.set('status', settings.status);
            if (query.toString() !== location.search.slice(1)) location.replace(location.pathname + '?' + query);
        }
        const editor = shell.querySelector('[data-phrase-edit]');
        if (editor && settings.advance) editor.addEventListener('submit', event => {
            if (event.defaultPrevented || event.submitter !== editor.querySelector('[data-save-phrase]')) return;
            const next = shell.querySelector('.phrase-queue [aria-current]')?.closest('li')?.nextElementSibling?.querySelector('a');
            const id = next && new URL(next.href).searchParams.get('phrase');
            if (!id) return;
            const field = document.createElement('input');
            field.type = 'hidden'; field.name = 'nextPhrase'; field.value = id; editor.append(field);
        });
    }

    const connection = shell.querySelector('[data-translator-offline]');
    const updateConnection = () => { connection.hidden = navigator.onLine; };
    window.addEventListener('offline', updateConnection);
    window.addEventListener('online', updateConnection);
    updateConnection();

    const taskGrid = shell.querySelector('[data-task-grid]');
    const sort = shell.querySelector('[data-task-sort]');
    if (taskGrid && sort) {
        const cards = [...taskGrid.querySelectorAll('[data-task-id]')];
        const pinsKey = key + ':pins';
        const pinned = new Set(read(pinsKey, []));
        const sortKey = key + ':task-order';
        sort.value = read(sortKey, 'priority'); sort.closest('label').hidden = false;
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        function reorder() {
            const ordered = sort.value === 'priority' ? [...cards].sort((a, b) => Number(pinned.has(b.dataset.taskId)) - Number(pinned.has(a.dataset.taskId))
                || (a.dataset.taskDue || '9999').localeCompare(b.dataset.taskDue || '9999')) : cards;
            taskGrid.append(...ordered);
        }
        for (const card of cards) {
            const id = card.dataset.taskId;
            const button = card.querySelector('[data-pin-task]'); button.hidden = false;
            const setPinLabel = () => { button.setAttribute('aria-pressed', pinned.has(id)); button.textContent = pinned.has(id) ? 'Unpin' : 'Pin'; };
            setPinLabel();
            button.addEventListener('click', () => {
                if (pinned.has(id)) pinned.delete(id); else pinned.add(id);
                write(pinsKey, [...pinned]); setPinLabel(); reorder();
            });
            let resume;
            try { resume = localStorage.getItem('ullms-translator-resume:' + owner + ':' + id); } catch { /* The task link still works. */ }
            if (/^\d+$/.test(resume || '')) {
                const link = card.querySelector('[data-open-task]');
                link.href += '#phrase-' + resume; link.textContent = 'Resume task →';
            }
            if (card.dataset.taskOpen === 'true' && card.dataset.taskDue) {
                const days = (Date.parse(card.dataset.taskDue) - Date.parse(today)) / 86400000;
                const reminder = card.querySelector('[data-deadline-reminder]');
                if (days <= 3) {
                    reminder.hidden = false;
                    reminder.textContent = days < 0 ? 'Overdue' : days === 0 ? 'Due today' : `Due in ${days} ${days === 1 ? 'day' : 'days'}`;
                }
            }
        }
        sort.addEventListener('change', () => { write(sortKey, sort.value); reorder(); });
        reorder();
    }

    const tour = shell.querySelector('[data-translator-tour]');
    if (tour && !read(key + ':tour-seen', false)) {
        tour.hidden = false;
        tour.querySelector('button').addEventListener('click', () => { tour.hidden = true; write(key + ':tour-seen', true); });
    }

    const progress = shell.querySelector('[data-daily-word-count]');
    if (progress && Number(settings.goal) > 0) {
        const count = Number(progress.dataset.dailyWordCount);
        const goal = Number(settings.goal);
        const meter = document.createElement('progress');
        meter.max = goal; meter.value = Math.min(count, goal); meter.setAttribute('aria-label', 'Daily word goal');
        progress.append(` of ${goal} words`, meter);
    }

    const bell = shell.querySelector('[data-translator-notifications]');
    if (!bell) return;
    const count = bell.querySelector('[data-notification-count]');
    const list = bell.querySelector('[data-notification-list]');
    const readKey = key + ':read';
    const readItems = new Set(read(readKey, []));
    const labels = { assignment: 'New assignment', changes_requested: 'Correction requested', published: 'Translation published' };
    let items = [];
    const idOf = item => `${item.kind}:${item.event_id}`;
    function render() {
        const visible = items.filter(item => settings[item.kind] && labels[item.kind]);
        const unread = visible.filter(item => !readItems.has(idOf(item))).length;
        count.hidden = unread === 0;
        count.textContent = unread;
        list.replaceChildren();
        for (const item of visible) {
            const row = document.createElement('li'), link = document.createElement('a');
            link.href = '/team/translator/tasks/' + Number(item.batch_id);
            link.textContent = `${labels[item.kind]} · ${item.title}`;
            if (!readItems.has(idOf(item))) link.classList.add('is-unread');
            link.addEventListener('click', () => { readItems.add(idOf(item)); write(readKey, [...readItems].slice(-200)); });
            row.append(link); list.append(row);
        }
        if (!visible.length) {
            const empty = document.createElement('li'); empty.textContent = 'No notifications.'; list.append(empty);
        }
    }
    let last = 0;
    async function refresh() {
        if (Date.now() - last < 30000) return;
        last = Date.now();
        try {
            const response = await fetch('/team/translator/notifications', { credentials: 'same-origin' });
            if (!response.ok) throw new Error('Notifications unavailable');
            const result = await response.json(); items = result.items || []; render();
        } catch {
            const row = document.createElement('li'); row.textContent = 'Notifications are unavailable.'; list.replaceChildren(row);
        }
    }
    bell.addEventListener('toggle', () => { if (bell.open) refresh(); });
    bell.querySelector('[data-notifications-read]').addEventListener('click', () => {
        for (const item of items) if (settings[item.kind]) readItems.add(idOf(item));
        write(readKey, [...readItems].slice(-200)); render();
    });
    refresh();
})();
