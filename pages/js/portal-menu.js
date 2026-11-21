// Student menu on the learning, settings and dashboard pages: the categories, the Pin Board and the announcements come from GET /api/student/portal. The last
// answer is kept in sessionStorage so the menu shows at once on the next page; the fresh answer replaces it a moment later.
// Everything the data holds is written with textContent (never as markup). When the menu changes, the window event
// 'uovt-menu-ready' tells library.js to read the category links again.
(function () {
    const list = document.getElementById('menuCategories');
    const board = document.getElementById('menuPins');
    const notices = document.getElementById('menuNotices');
    const dashBoard = document.getElementById('dashPins');
    if (!list || !board) return;
    const cacheKey = list.dataset.cacheKey || 'uovt-portal-v1';
    // The semester of the address (learning page), else the student's own (the page frame gives it), else 1.
    const semester = () => {
        const value = new URL(window.location.href).searchParams.get('semNumber');
        return /^[0-9]$/.test(value || '') ? value : /^[0-9]$/.test(list.dataset.semester || '') ? list.dataset.semester : '1';
    };
    let shownText = '';

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function renderCategories(categories) {
        list.replaceChildren(...categories.map(category => {
            const item = make('li');
            const link = make('a');
            link.dataset.category = category.slug;
            link.dataset.label = category.label;
            link.href = '/account/learn?class=' + encodeURIComponent(category.slug) + '&semNumber=' + semester();
            const icon = make('span', '', category.icon);
            icon.setAttribute('aria-hidden', 'true');
            link.append(icon, ' ' + category.label);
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
            parts.push(make('p', 'pin-board-empty', 'Pin up to five resources from the learning library for instant access.'));
        }
        board.replaceChildren(...parts);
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
        renderNotices(Array.isArray(answer.announcements) ? answer.announcements : [], answer.chooseDegreeCourse === true);
        window.dispatchEvent(new CustomEvent('uovt-menu-ready'));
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
