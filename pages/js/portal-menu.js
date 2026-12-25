// Student menu on the learning, settings and dashboard pages: the categories, the Pin Board and the announcements come from GET /api/student/portal. The last
// answer is kept in sessionStorage so the menu shows at once on the next page; the fresh answer replaces it a moment later.
// The announcements bell (#accountBell, top right of the page) shows the unread count and a list of the announcements.
// Everything the data holds is written with textContent (never as markup). When the menu changes, the window event
// 'ullms-menu-ready' tells library.js to read the category links again.
(function () {
    const list = document.getElementById('menuCategories');
    const board = document.getElementById('menuPins');
    const notices = document.getElementById('menuNotices');
    const dashBoard = document.getElementById('dashPins');
    const dashPanel = document.getElementById('dashPinsPanel');
    const bellSlot = document.getElementById('accountBell');
    if (!list || !board) return;
    const cacheKey = list.dataset.cacheKey || 'ullms-portal-v1';
    // The semester of the address (learning page), else the student's own (the page frame gives it), else 1.
    const semester = () => {
        const value = new URL(window.location.href).searchParams.get('semNumber');
        const code = /^(?:\d|1\d|2[0-5])$/;
        return code.test(value || '') ? value : code.test(list.dataset.semester || '') ? list.dataset.semester : '1';
    };
    let shownText = '';

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    // S-11: a section with nothing in the chosen period goes to the end of the menu and looks quiet (the same as on the dashboard). `periods`
    // says how many subjects the section holds in each period ({ '1': 4, '6': 2 }); a kept copy without it dims nothing.
    let lastCategories = [];
    let renderedPeriod = '';
    const isEmptyIn = (category, period) => !!category.periods && typeof category.periods === 'object' && !Number(category.periods[period]);

    const sidebarIcons = [
        [/^timetable/i, 'Timetable', 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M7 14h3 M14 14h3'],
        [/lecture video/i, 'Lecture videos', 'M3 4h18v16H3z M10 8l6 4-6 4z'],
        [/lecture note/i, 'Lecture notes', 'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'],
        [/short note/i, 'Short notes', 'M4 4h16v12l-5 5H4z M15 21v-5h5 M8 8h8 M8 12h5'],
        [/kuppi/i, 'Kuppi classes', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M3 20v-2a6 6 0 0 1 12 0v2 M16 5a3 3 0 0 1 0 6 M17 14a5 5 0 0 1 4 5v1'],
        [/CA.*CAT/i, 'CA & CAT papers', 'M5 3h14v18H5z M8 8h8 M8 12h4 M9 16l2 2 5-5'],
        [/past paper/i, 'Past papers', 'M7 3h13v16H7z M4 6v16h13 M10 8h7 M10 12h7'],
        [/student handbook/i, 'Student handbook', 'M12 5v16 M12 5C9 3 5 3 2 5v15c4-2 7-1 10 1 3-2 6-3 10-1V5c-3-2-7-2-10 0'],
        [/other document/i, 'Other documents', 'M3 5h7l2 3h9v12H3z'],
        [/other session/i, 'Other sessions', 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M12 13v4l3 1']
    ];
    function sidebarIcon(d) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        for (const [key,value] of Object.entries({class:'sidebar-icon',width:'16',height:'16',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'})) svg.setAttribute(key,value);
        const path = document.createElementNS(ns,'path');
        path.setAttribute('d',d);
        svg.append(path);
        return svg;
    }
    function renderCategories(categories) {
        lastCategories = categories;
        renderedPeriod = semester();
        const period = renderedPeriod;
        list.replaceChildren(...categories.map(category => {
            const item = make('li');
            const link = make('a', isEmptyIn(category, period) ? 'is-empty' : '');
            if (isEmptyIn(category, period)) link.title = 'Nothing added yet';
            link.dataset.category = category.slug;
            link.dataset.label = category.label;
            link.href = '/account/learn?class=' + encodeURIComponent(category.slug) + '&semNumber=' + semester();
            const style = sidebarIcons.find(([pattern]) => pattern.test(category.label));
            const icon = sidebarIcon(style ? style[2] : 'M5 3h14v18H5z M8 8h8 M8 12h8');
            link.append(icon, ' ' + (style ? style[1] : category.label));
            if (location.pathname === '/account/learn' && new URLSearchParams(location.search).get('class') === category.slug) {
                link.classList.add('active');
                link.setAttribute('aria-current','page');
            }
            item.append(link);
            return item;
        }));
    }

    function renderPins(board, pins) {
        const groups = [...new Set(pins.map(pin => pin.category))];
        const heading = make('div', 'pin-board-heading');
        const titles = make('div');
        titles.append(make('p', 'sidebar-eyebrow', 'QUICK ACCESS'), make('h2', '', 'Pin Board'));
        heading.append(titles, make('span', '', pins.length + '/5'));
        const parts = [heading];
        const items = pins.map(pin => {
            const item = make('li');
            item.dataset.pinCategory = pin.category;
            const link = make('a');
            link.href = /^https:\/\//.test(pin.url) ? pin.url : '#';
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            const icon = make('span', '', pin.icon);
            icon.setAttribute('aria-hidden', 'true');
            const words = make('span');
            words.append(make('strong', '', pin.label), make('small', '', pin.subject + ' · ' + pin.category));
            link.append(icon, words);
            item.append(link);
            return item;
        });
        if (groups.length > 1) {
            const filters = make('div', 'pin-filters');
            filters.setAttribute('role', 'group');
            filters.setAttribute('aria-label', 'Filter pinned links');
            for (const name of ['all', ...groups]) {
                const button = make('button', name === 'all' ? 'is-active' : '', name === 'all' ? 'All' : name);
                button.type = 'button';
                button.addEventListener('click', () => {
                    filters.querySelectorAll('button').forEach(other => other.classList.toggle('is-active', other === button));
                    items.forEach(item => { item.hidden = name !== 'all' && item.dataset.pinCategory !== name; });
                });
                filters.append(button);
            }
            parts.push(filters);
        }
        if (items.length) {
            const ul = make('ul');
            ul.append(...items);
            parts.push(ul);
        } else {
            parts.push(make('p', 'pin-board-empty', 'Pin up to 5 resources.'));
        }
        board.replaceChildren(...parts);
    }

    // ---- Announcements bell (UX-17): a bell with the number of unread announcements, a panel with the list (newest first, a "New" marker
    // on the unread ones) and "Mark all read". The unread state is kept on the student's account (POST /api/announcements/read).
    const SEVERITY_WORDS = { info: '', success: 'Update', warning: 'Warning', critical: 'Important' };
    let bellParts = null;
    let bellItems = [];

    function bellIcon() {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        for (const [name, value] of [['viewBox', '0 0 24 24'], ['width', '20'], ['height', '20'], ['fill', 'none'], ['stroke', 'currentColor'],
            ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(name, value);
        for (const d of ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.73 21a2 2 0 0 1-3.46 0']) {
            const path = document.createElementNS(ns, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    }

    function ago(iso) {
        const time = Date.parse(iso || '');
        if (!Number.isFinite(time)) return '';
        const seconds = Math.round((time - Date.now()) / 1000);
        const steps = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
        try {
            const format = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', { numeric: 'auto' });
            for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
            return format.format(0, 'second');
        } catch (error) {
            return new Date(time).toLocaleDateString();
        }
    }

    function closeBell(returnFocus) {
        if (!bellParts || bellParts.panel.hidden) return;
        bellParts.panel.hidden = true;
        bellParts.button.setAttribute('aria-expanded', 'false');
        if (returnFocus) bellParts.button.focus();
    }

    function buildBell() {
        const wrap = make('div', 'bell-wrap');
        const button = make('button', 'bell-button');
        button.type = 'button';
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', 'bellPanel');
        const count = make('span', 'bell-count');
        count.setAttribute('aria-hidden', 'true');
        button.append(bellIcon(), count);
        const panel = make('section', 'bell-panel');
        panel.id = 'bellPanel';
        panel.hidden = true;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Announcements');
        const head = make('div', 'bell-panel-head');
        const markAll = make('button', 'bell-markall', 'Mark all read');
        markAll.type = 'button';
        const closeBtn = make('button', 'bell-close', '×');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', 'Close announcements');
        closeBtn.addEventListener('click', () => closeBell(true));
        const headActions = make('div', 'bell-head-actions');
        headActions.append(markAll, closeBtn);
        head.append(make('h2', '', 'Announcements'), headActions);
        const status = make('p', 'bell-status');
        status.setAttribute('role', 'status');
        const itemsList = make('ul', 'bell-list');
        panel.append(head, status, itemsList);
        wrap.append(button, panel);
        bellSlot.replaceChildren(wrap);
        bellParts = { wrap, button, count, panel, markAll, status, itemsList };

        button.addEventListener('click', () => {
            const opening = panel.hidden;
            panel.hidden = !opening;
            button.setAttribute('aria-expanded', String(opening));
            if (opening) (markAll.disabled ? panel : markAll).focus();
        });
        panel.tabIndex = -1;
        // Escape works from anywhere while the panel is open (focus may have left it, for example after the button was disabled).
        document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) closeBell(true); });
        document.addEventListener('click', event => { if (!wrap.contains(event.target)) closeBell(false); });
        wrap.addEventListener('focusout', event => { if (event.relatedTarget && !wrap.contains(event.relatedTarget)) closeBell(false); });
        markAll.addEventListener('click', async () => {
            markAll.disabled = true;
            status.textContent = '';
            try {
                const response = await fetch('/api/announcements/read', { method: 'POST', credentials: 'same-origin' });
                if (!response.ok) throw new Error('Announcements could not be marked as read.');
                bellItems = bellItems.map(item => ({ ...item, unread: false }));
                try { sessionStorage.removeItem(cacheKey); } catch (error) { /* storage blocked */ }
                drawBell();
            } catch (error) {
                markAll.disabled = false;
                status.textContent = error.message;
            }
        });
    }

    function drawBell() {
        if (!bellParts) return;
        const unread = bellItems.filter(item => item.unread).length;
        const { button, count, markAll, itemsList } = bellParts;
        count.textContent = unread > 9 ? '9+' : String(unread);
        count.hidden = unread === 0;
        button.setAttribute('aria-label', unread ? 'Announcements, ' + unread + ' unread' : 'Announcements, none unread');
        markAll.disabled = unread === 0;
        if (!bellItems.length) {
            itemsList.replaceChildren(make('li', 'bell-empty', 'You are all caught up. New announcements will appear here.'));
            return;
        }
        itemsList.replaceChildren(...bellItems.map(note => {
            const item = make('li', 'bell-item is-' + note.severity + (note.unread ? ' is-unread' : ''));
            item.dataset.announcementId = String(note.id);
            const meta = make('p', 'bell-meta');
            if (note.unread) meta.append(make('span', 'bell-new', 'New'));
            const bits = [SEVERITY_WORDS[note.severity], ago(note.publishedAt)].filter(Boolean).join(' · ');
            if (bits) meta.append(make('span', '', bits));
            item.append(meta, make('h3', '', note.title), make('p', 'bell-message', note.message));
            return item;
        }));
    }

    function renderBell(announcements) {
        if (!bellSlot) return; // a page without the bell slot
        bellItems = announcements;
        if (!bellParts) buildBell();
        drawBell();
    }

    function forgetFromBell(id) {
        bellItems = bellItems.filter(item => item.id !== id);
        drawBell();
    }

    function renderNotices(announcements, chooseDegreeCourse) {
        if (!notices) return; // pages without a notice box (settings) only get the menu and the Pin Board
        notices.replaceChildren();
        if (!announcements.length && !chooseDegreeCourse) return;
        const section = make('section', 'student-announcements');
        section.setAttribute('aria-label', 'Announcements');
        if (chooseDegreeCourse) {
            // Not an announcement (it has no id and cannot be dismissed): it goes away when the student chooses a course.
            const card = make('article', 'student-announcement is-info');
            const body = make('div');
            const link = make('a', '', 'Open Settings');
            link.href = '/account/settings';
            body.append(make('p', 'account-eyebrow', 'ONE QUICK STEP'), make('h2', '', 'Choose your degree course'),
                make('p', '', 'Your department has more than one degree course. Choose yours in Settings to see the materials made for your own course. '), link);
            card.append(body);
            section.append(card);
        }
        for (const note of announcements) {
            const card = make('article', 'student-announcement is-' + note.severity);
            card.dataset.announcementId = String(note.id);
            const body = make('div');
            body.append(make('p', 'account-eyebrow', 'NOTICE'), make('h2', '', note.title), make('p', '', note.message));
            const button = make('button', 'announcement-dismiss', 'Dismiss');
            button.type = 'button';
            button.setAttribute('aria-label', 'Dismiss ' + note.title);
            button.addEventListener('click', async () => {
                button.disabled = true;
                try {
                    const response = await fetch('/api/announcements/' + encodeURIComponent(note.id) + '/dismiss', { method: 'POST', credentials: 'same-origin' });
                    if (!response.ok) throw new Error('Announcement could not be dismissed.');
                    card.remove();
                    forgetFromBell(note.id);
                    try { sessionStorage.removeItem(cacheKey); } catch (error) { /* storage blocked */ }
                } catch (error) {
                    button.disabled = false;
                    button.textContent = error.message;
                }
            });
            card.append(body, button);
            section.append(card);
        }
        notices.append(section);
    }

    function render(answer) {
        renderCategories(Array.isArray(answer.categories) ? answer.categories : []);
        const pins = Array.isArray(answer.pins) ? answer.pins : [];
        renderPins(board, pins);
        if (dashBoard) renderPins(dashBoard, pins); // the dashboard shows the Pin Board a second time, in its main area
        if (dashPanel) dashPanel.hidden = pins.length === 0; // ... but only when something is pinned: the menu already explains the empty board
        const announcements = Array.isArray(answer.announcements) ? answer.announcements : [];
        // The answers to the student's broken-link reports (N-05) sit in the bell next to the announcements, newest first.
        const linkNotices = Array.isArray(answer.linkNotices) ? answer.linkNotices : [];
        const bellList = announcements.concat(linkNotices).map(note => ({ ...note, unread: note.unread !== false }));
        if (linkNotices.length) bellList.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
        renderBell(bellList);
        renderNotices(announcements, answer.chooseDegreeCourse === true);
        window.dispatchEvent(new CustomEvent('ullms-menu-ready'));
    }

    // The learning page changes the period without loading a new page; it says so (library.js), and the order of the menu follows.
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('ullms-period-change', () => {
            if (!lastCategories.length || semester() === renderedPeriod) return;
            renderCategories(lastCategories);
            window.dispatchEvent(new CustomEvent('ullms-menu-ready'));
        });
    }

    try {
        const kept = sessionStorage.getItem(cacheKey);
        if (kept) { shownText = kept; render(JSON.parse(kept)); }
    } catch (error) {
        console.error('Menu cache unavailable:', error);
    }

    fetch('/api/student/portal', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(response => {
            if (response.status === 401) { window.location.assign('/account/login'); return null; }
            if (response.status === 403) { window.location.assign('/account/complete-profile'); return null; }
            if (!response.ok) throw new Error('The menu answered ' + response.status);
            return response.json();
        })
        .then(answer => {
            if (!answer) return;
            const text = JSON.stringify(answer);
            if (text === shownText) return;
            shownText = text;
            render(answer);
            try { sessionStorage.setItem(cacheKey, text); } catch (error) { /* storage blocked: the menu still works */ }
        })
        .catch(error => console.error('The student menu could not be loaded:', error));
})();

// On a phone the whole menu folds into one "Menu" button (S-12), so the banner and the resources show first. A wide screen keeps it
// open; the markup carries `open`, so without this script (or without matchMedia) the menu simply stays open as before. Choosing a
// library section on a phone folds the menu again, because the learning page changes its list without loading a new page.
(function foldMenuOnPhones() {
    const fold = document.getElementById('sidebarFold');
    if (!fold || typeof window.matchMedia !== 'function') return;
    const phone = window.matchMedia('(max-width: 700px)');
    const apply = () => { fold.open = !phone.matches; };
    apply();
    if (typeof phone.addEventListener === 'function') phone.addEventListener('change', apply);
    else if (typeof phone.addListener === 'function') phone.addListener(apply);
    fold.addEventListener('click', event => {
        const link = event.target && event.target.closest ? event.target.closest('a[data-category]') : null;
        if (link && phone.matches) fold.open = false;
    });
})();

// The browser may bring this page back from its back/forward cache with the old content still on screen (the student pages allow it).
// After a sign-out that would show a private page, so the page is hidden, the session is asked once, and the visitor goes to sign-in if it ended.
(function guardRestoredPage() {
    if (typeof window.addEventListener !== 'function') return;
    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        const root = document.documentElement;
        root.style.visibility = 'hidden';
        const leave = () => { window.location.replace('/account/login'); };
        fetch('/api/student/session', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } })
            .then(response => { if (response.ok) root.style.visibility = ''; else if (response.status === 401) leave(); else window.location.reload(); })
            .catch(() => { window.location.reload(); });
    });
})();

// Student multi-device convenience: TV / Focus cinema mode, keyboard & Smart TV remote shortcuts, and sidebar D-pad navigation.
(function setupStudentExperience() {
    if (!document.body || typeof document.addEventListener !== 'function') return;
    const FOCUS_KEY = 'ullms-focus-mode';
    const bellSlot = document.getElementById('accountBell');
    const TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|WebOS|BRAVIA|GoogleTV|Android TV|AFT[A-Z0-9]|NetCast|Viera|Hisense|Roku|Xbox|PlayStation|HbbTV|CE-HTML|CrKey|OMI\/|MIBOX|SHIELD|Large Screen/i;
    const isSmartTv = () => {
        if (typeof navigator !== 'undefined' && TV_UA.test(navigator.userAgent || '')) return true;
        if (typeof window.matchMedia === 'function') {
            try { return window.matchMedia('(hover: none) and (pointer: none) and (min-width: 800px)').matches; } catch (error) { return false; }
        }
        return false;
    };
    let savedFocus = null;
    try { savedFocus = sessionStorage.getItem(FOCUS_KEY); } catch (error) { /* storage blocked */ }
    let focusMode = (savedFocus === '1' || savedFocus === '0') ? (savedFocus === '1') : isSmartTv();

    const make = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    let focusButton = null;
    let shortcutsButton = null;
    let shade = null;
    let returnFocus = null;

    function syncFocusUi() {
        document.body.classList.toggle('is-tv-focus', focusMode);
        if (focusButton) {
            focusButton.setAttribute('aria-pressed', String(focusMode));
            focusButton.textContent = focusMode ? 'Exit TV view' : 'TV / Focus view';
        }
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('ullms-focus-change', { detail: { focusMode } }));
        }
    }

    function setFocusMode(next) {
        focusMode = !!next;
        try { sessionStorage.setItem(FOCUS_KEY, focusMode ? '1' : '0'); } catch (error) { /* storage blocked */ }
        syncFocusUi();
    }

    function openShortcuts(trigger) {
        if (!shade) {
            shade = make('div', 'student-shortcuts-shade');
            shade.hidden = true;
            const dialog = make('section', 'student-shortcuts-dialog');
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            dialog.setAttribute('aria-labelledby', 'studentShortcutsTitle');
            const head = make('header', 'student-shortcuts-head');
            const title = make('h2', '', 'Keyboard & TV shortcuts');
            title.id = 'studentShortcutsTitle';
            const closeBtn = make('button', 'student-shortcuts-close', '×');
            closeBtn.type = 'button';
            closeBtn.setAttribute('aria-label', 'Close shortcuts');
            closeBtn.addEventListener('click', closeShortcuts);
            head.append(title, closeBtn);
            const list = make('ul', 'student-shortcuts-list');
            const rows = [
                ['/', 'Jump to search'],
                ['F', 'Toggle TV / Focus view'],
                ['← / →', 'Switch semester tab'],
                ['↑ / ↓', 'Move through menu items'],
                ['?', 'Open this shortcuts guide'],
                ['Esc', 'Close open panel']
            ];
            for (const [key, label] of rows) {
                const li = make('li');
                li.append(make('span', '', label), make('kbd', 'student-shortcuts-key', key));
                list.append(li);
            }
            dialog.append(head, list);
            shade.append(dialog);
            shade.addEventListener('click', event => { if (event.target === shade) closeShortcuts(); });
            document.body.append(shade);
        }
        returnFocus = trigger || document.activeElement;
        shade.hidden = false;
        const closeBtn = shade.querySelector('.student-shortcuts-close');
        if (closeBtn) closeBtn.focus();
    }

    function closeShortcuts() {
        if (!shade || shade.hidden) return;
        shade.hidden = true;
        if (returnFocus && typeof returnFocus.focus === 'function' && document.contains(returnFocus)) returnFocus.focus();
        returnFocus = null;
    }

    if (bellSlot && typeof bellSlot.before === 'function' && !document.getElementById('studentToolsBar')) {
        const bar = make('div', 'student-tools-bar');
        bar.id = 'studentToolsBar';
        focusButton = make('button', 'student-tool-btn', 'TV / Focus view');
        focusButton.type = 'button';
        focusButton.setAttribute('aria-pressed', 'false');
        focusButton.addEventListener('click', () => setFocusMode(!focusMode));
        shortcutsButton = make('button', 'student-tool-btn', '? Shortcuts');
        shortcutsButton.type = 'button';
        shortcutsButton.setAttribute('aria-label', 'Keyboard & TV shortcuts');
        shortcutsButton.addEventListener('click', () => openShortcuts(shortcutsButton));
        bar.append(focusButton, shortcutsButton);
        bellSlot.before(bar);
        // Wide screens: the bell sits right after "My account" in the top menu. Phones keep it on the page, because that menu is hidden there.
        const accountLink = typeof document.querySelector === 'function' ? document.querySelector('.nav-links .public-account-link') : null;
        const wide = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 901px)') : null;
        if (accountLink?.parentElement && wide) {
            const placeBell = () => {
                if (wide.matches) accountLink.parentElement.append(bellSlot);
                else bar.after(bellSlot);
            };
            placeBell();
            wide.addEventListener?.('change', placeBell);
        }
        if (!document.getElementById('tvQuickNav') && typeof bar.before === 'function') {
            const tvNav = make('nav', 'tv-quick-nav');
            tvNav.id = 'tvQuickNav';
            tvNav.setAttribute('aria-label', 'TV quick navigation');
            const path = String(window.location?.pathname || '');
            const addLink = (href, label) => {
                const a = make('a', 'tv-quick-link', label);
                a.href = href;
                tvNav.append(a);
            };
            if (path !== '/account') addLink('/account', '◈ Dashboard');
            if (!path.startsWith('/account/learn')) addLink('/account/learn', '▤ Library');
            if (!path.startsWith('/account/settings')) addLink('/account/settings', '⚙ Settings');
            const displayBtn = make('button', 'tv-quick-link', 'Display & Theme');
            displayBtn.type = 'button';
            displayBtn.addEventListener('click', () => {
                const trigger = document.querySelector('.site-preference-trigger');
                if (trigger && typeof trigger.click === 'function') trigger.click();
            });
            const supportBtn = make('button', 'tv-quick-link', 'Support');
            supportBtn.type = 'button';
            supportBtn.addEventListener('click', () => {
                const trigger = document.querySelector('.support-bot-trigger');
                if (trigger && typeof trigger.click === 'function') trigger.click();
            });
            tvNav.append(displayBtn, supportBtn);
            bar.before(tvNav);
        }
    }

    if (typeof window.addEventListener === 'function') {
        window.addEventListener('ullms-focus-toggle', () => setFocusMode(!focusMode));
        window.addEventListener('ullms-open-shortcuts', event => openShortcuts(event?.detail?.trigger || shortcutsButton));
    }

    // D-pad / keyboard navigation inside the student sidebar links (Up/Down within menu, Right into page content)
    const sidebar = document.querySelector('.portal-sidebar');
    if (sidebar) {
        sidebar.addEventListener('keydown', event => {
            if (event.key === 'ArrowRight') {
                const target = document.querySelector('.portal-content .semester-tab.active, .portal-content .dash-quick-btn, .portal-content input, .portal-content a[href], .portal-content button:not(:disabled)');
                if (target && typeof target.focus === 'function') {
                    event.preventDefault();
                    target.focus();
                }
                return;
            }
            if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
            const links = [...sidebar.querySelectorAll('a[href], button[type="submit"], summary')].filter(el => el.offsetParent !== null);
            const idx = links.indexOf(document.activeElement);
            if (idx === -1) return;
            event.preventDefault();
            const next = links[(idx + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length];
            if (next) {
                next.focus();
                if (typeof next.scrollIntoView === 'function') next.scrollIntoView({ block: 'nearest' });
            }
        });
    }

    function moveSpatialFocus(direction) {
        if (typeof document.querySelectorAll !== 'function') return;
        const overlay = typeof document.querySelector === 'function'
            ? document.querySelector('#libraryDetails:not([hidden]), #bellPanel:not([hidden]), .site-preference-panel:not([hidden]), .support-panel:not([hidden]), .tv-keypad-shade:not([hidden])')
            : null;
        const selector = overlay
            ? 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), summary'
            : '.portal-content a[href], .portal-content button:not(:disabled), .portal-content input:not(:disabled), .portal-content select:not(:disabled), .portal-content summary, .navbar a[href]';
        const scope = overlay || document;
        const nodes = [...scope.querySelectorAll(selector)]
            .filter(el => {
                if (!overlay && el.closest && el.closest('.bell-panel')) return false;
                if (typeof el.getBoundingClientRect !== 'function') return false;
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            });
        if (!nodes.length) return;
        const current = document.activeElement;
        if (!nodes.includes(current)) {
            const preferred = nodes.find(el => !el.closest || !el.closest('.navbar')) || nodes[0];
            preferred.focus();
            if (typeof preferred.scrollIntoView === 'function') preferred.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            return;
        }
        const from = current.getBoundingClientRect();
        const fRight = from.right ?? (from.left + from.width);
        const fBottom = from.bottom ?? (from.top + from.height);
        const fx = from.left + from.width / 2;
        const fy = from.top + from.height / 2;
        const horiz = direction === 'ArrowLeft' || direction === 'ArrowRight';
        let best = null;
        let bestScore = Infinity;
        for (const el of nodes) {
            if (el === current) continue;
            const r = el.getBoundingClientRect();
            const rRight = r.right ?? (r.left + r.width);
            const rBottom = r.bottom ?? (r.top + r.height);
            const tx = r.left + r.width / 2;
            const ty = r.top + r.height / 2;
            let primary = 0;
            let cross = 0;
            if (horiz) {
                const sameRow = rBottom > from.top + 4 && r.top < fBottom - 4;
                if (!sameRow) continue;
                if (direction === 'ArrowRight' && r.left < from.left + 4 && tx <= fx + 4) continue;
                if (direction === 'ArrowLeft' && rRight > fRight - 4 && tx >= fx - 4) continue;
                primary = Math.abs(tx - fx);
                cross = Math.abs(ty - fy);
            } else {
                if (direction === 'ArrowDown' && r.top < fBottom - 4) continue;
                if (direction === 'ArrowUp' && rBottom > from.top + 4) continue;
                primary = direction === 'ArrowDown' ? Math.max(0, r.top - fBottom) : Math.max(0, from.top - rBottom);
                const overlap = rRight > from.left && r.left < fRight;
                cross = overlap ? 0 : Math.min(Math.abs(r.left - fRight), Math.abs(from.left - rRight));
            }
            const score = horiz ? (primary + cross * 2) : (primary * 4 + cross);
            if (score < bestScore) { bestScore = score; best = el; }
        }
        if (best) {
            best.focus();
            if (typeof best.scrollIntoView === 'function') best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
    }

    let activeSelectOpen = false;
    document.addEventListener('change', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = false;
    });
    document.addEventListener('blur', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = false;
    }, true);
    document.addEventListener('mousedown', event => {
        if (event.target?.tagName === 'SELECT') activeSelectOpen = true;
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            activeSelectOpen = false;
            if (shade && !shade.hidden) {
                closeShortcuts();
                return;
            }
        }
        const target = event.target;
        const tag = target?.tagName;
        const inputType = tag === 'INPUT' ? String(target.type || 'text').toLowerCase() : '';
        const textInput = (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(inputType))
            || tag === 'TEXTAREA' || target?.isContentEditable;
        if (tag === 'SELECT' && (event.key === 'Enter' || event.key === ' ')) {
            activeSelectOpen = true;
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const arrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key);
        if (focusMode && !event.defaultPrevented && arrow && (!shade || shade.hidden)) {
            const allowFromTextInput = tag === 'INPUT' && textInput && (event.key === 'ArrowUp' || event.key === 'ArrowDown');
            const allowFromSelect = tag === 'SELECT' && !activeSelectOpen;
            if ((!textInput && tag !== 'SELECT') || allowFromTextInput || allowFromSelect) {
                event.preventDefault();
                moveSpatialFocus(event.key);
                return;
            }
        }
        if (!focusMode && !event.defaultPrevented && event.key === 'ArrowLeft' && !textInput && tag !== 'SELECT' && sidebar && (!shade || shade.hidden)) {
            const insideContent = target && typeof target.closest === 'function' && target.closest('.portal-content');
            if (insideContent) {
                const backToMenu = sidebar.querySelector('a.active, a[href]');
                if (backToMenu && backToMenu.offsetParent !== null) {
                    event.preventDefault();
                    backToMenu.focus();
                    return;
                }
            }
        }
        if (focusMode && event.key === 'Enter' && target?.id === 'resourceSearch') {
            event.preventDefault();
            moveSpatialFocus('ArrowDown');
            return;
        }
        if (textInput || tag === 'SELECT') return;
        if (event.key === '/') {
            const search = document.getElementById('resourceSearch') || document.getElementById('dashSearch');
            if (search) {
                event.preventDefault();
                search.focus();
                if (typeof search.select === 'function') search.select();
            }
        } else if (event.key === 'f' || event.key === 'F') {
            event.preventDefault();
            setFocusMode(!focusMode);
        } else if (event.key === '?') {
            event.preventDefault();
            openShortcuts(document.activeElement);
        }
    });

    syncFocusUi();
})();


/* Quick jumps follow the actual rendered categories, including cached/API refreshes. */
(function () {
    const shell = document.querySelector('.portal-sidebar > .sidebar-scroll-shell');
    if (!shell) return;
    const scroller = shell.querySelector('.sidebar-fold');
    const rail = shell.querySelector('.sidebar-dot-rail');
    const library = shell.querySelector('.sidebar-library');
    if (!scroller || !rail || !library) return;
    const desktop = matchMedia('(min-width: 901px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const definitions = [
        ['Overview', () => shell.querySelector('.sidebar-nav-zone > ul a')],
        ['Library', () => category(/^(timetable|lecture videos?|lecture notes?)$/i)],
        ['Notes', () => category(/^(short notes?|kuppi classes)$/i)],
        ['Papers', () => category(/past paper|student handbook|other documents|other session/i)],
        ['Pin Board', () => shell.querySelector('#menuPins')],
        ['Account', () => shell.querySelector('.sidebar-account-zone > .sidebar-eyebrow')]
    ];
    function category(pattern) {
        if (!library.open) return null;
        return Array.from(library.querySelectorAll('a[data-category]')).find(a => pattern.test((a.dataset.label || '').trim())) || null;
    }
    const entries = definitions.map(([label, resolve]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.dotTarget = label.toLowerCase().replace(/ /g, '-');
        button.setAttribute('aria-label', 'Jump to ' + label);
        button.setAttribute('aria-controls', scroller.id);
        const indicator = document.createElement('span');
        indicator.className = 'sidebar-dot-indicator';
        indicator.setAttribute('aria-hidden', 'true');
        const tip = document.createElement('span');
        tip.className = 'sidebar-dot-tooltip';
        tip.textContent = label;
        tip.setAttribute('aria-hidden', 'true');
        button.append(indicator, tip);
        rail.append(button);
        return {button, resolve};
    });
    let frame = 0, pending = null, lockTimer = 0, initialReveal = false;
    function unlock() { pending = null; clearTimeout(lockTimer); schedule(); }
    function activate(entry) {
        entries.forEach(e => {
            e.button.classList.toggle('is-active', e === entry);
            if (e === entry) e.button.setAttribute('aria-current', 'location');
            else e.button.removeAttribute('aria-current');
        });
    }
    function position(target) {
        return target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    }
    function sync() {
        frame = 0;
        const visible = entries.filter(e => {
            e.target = e.resolve();
            e.button.hidden = !e.target || e.target.offsetParent === null || !e.target.getClientRects().length;
            return !e.button.hidden;
        });
        const max = scroller.scrollHeight - scroller.clientHeight;
        const enabled = desktop.matches && max > 8 && visible.length > 1 && scroller.clientHeight > 0;
        if (!enabled && rail.contains(document.activeElement)) scroller.focus({preventScroll:true});
        rail.hidden = !desktop.matches;
        rail.setAttribute('aria-hidden', String(!enabled));
        rail.inert = !enabled;
        shell.classList.toggle('can-scroll-top', desktop.matches && scroller.scrollTop > 4);
        shell.classList.toggle('can-scroll-bottom', desktop.matches && max - scroller.scrollTop > 6);
        shell.classList.toggle('has-dot-rail', enabled);
        if (!enabled) { pending = null; activate(null); return; }
        visible.sort((a,b) => position(a.target) - position(b.target));
        if (pending && visible.includes(pending.entry) && performance.now() < pending.until) {
            activate(pending.entry); return;
        }
        pending = null;
        let current = visible[0];
        if (scroller.scrollTop <= 4) current = visible[0];
        else if (scroller.scrollTop >= max - 6) current = visible[visible.length - 1];
        else for (const e of visible) {
            if (e.target.getBoundingClientRect().top <= scroller.getBoundingClientRect().top + scroller.clientHeight * .32) current = e;
        }
        activate(current);
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(sync); }
    entries.forEach(entry => entry.button.addEventListener('click', () => {
        const target = entry.resolve();
        if (!target) return;
        const top = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, position(target) - 16));
        pending = {entry, top, until: performance.now() + 450};
        clearTimeout(lockTimer);
        lockTimer = setTimeout(unlock, 450);
        activate(entry);
        scroller.scrollTo({top, behavior: reduced.matches ? 'auto' : 'smooth'});
        schedule();
    }));
    scroller.tabIndex = 0;
    scroller.addEventListener('scroll', schedule, {passive:true});
    for (const event of ['wheel','touchstart','keydown','pointerdown']) scroller.addEventListener(event, unlock, {passive:true});
    scroller.addEventListener('scrollend', unlock);
    library.addEventListener('toggle', unlock);
    library.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule, {passive:true});
    function revealCurrent() {
        if (initialReveal || !desktop.matches || !library.open) return;
        const slug = new URLSearchParams(location.search).get('class');
        const active = Array.from(library.querySelectorAll('a[data-category]')).find(a => a.dataset.category === slug || a.classList.contains('active'));
        if (!active) return;
        initialReveal = true;
        active.classList.add('active');
        active.setAttribute('aria-current','page');
        const top = position(active), bottom = top + active.offsetHeight;
        if (top < scroller.scrollTop + 16) scroller.scrollTop = Math.max(0,top - 16);
        else if (bottom > scroller.scrollTop + scroller.clientHeight - 28) scroller.scrollTop = bottom - scroller.clientHeight + 28;
    }
    window.addEventListener('ullms-menu-ready', () => { revealCurrent(); schedule(); });
    if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(schedule);
        [scroller, library, shell.querySelector('.sidebar-account-zone')].filter(Boolean).forEach(el => observer.observe(el));
    }
    if (typeof MutationObserver === 'function') new MutationObserver(() => { revealCurrent(); schedule(); }).observe(scroller, {childList:true,subtree:true});
    revealCurrent();
    schedule();
})();
