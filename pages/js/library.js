// Learning library (/account/learn). The page is a frame (menu, semester tabs, search box); the subjects and the pin state come from
// GET /api/student/library. A copy of the last answer is kept in sessionStorage so moving between tabs is instant; the fresh answer
// replaces it a moment later. Everything the data holds is written with textContent (never as markup).
(function () {
    const root = document.getElementById('library');
    if (!root) return;
    const cacheKey = root.dataset.cacheKey || 'ullms-library-v4';
    const searchInput = document.getElementById('resourceSearch');
    const resultCount = document.getElementById('resourceCount');
    const results = document.getElementById('resourceResults');
    const state = { category: root.dataset.category, semester: root.dataset.semester };
    // The dashboard search box (S-09) opens this page with ?q=words. The words go into the search box here; when the address names no
    // section, the first section that has a match is shown (and the others that match are listed under the results).
    const startUrl = new URL(window.location.href);
    const startWords = (startUrl.searchParams.get('q') || '').trim().slice(0, 80);
    if (startWords) searchInput.value = startWords;
    let pendingJump = !!startWords && !startUrl.searchParams.get('class');
    const pinnedIds = new Set();
    const semesterLinks = [...document.querySelectorAll('a[data-semester]')]; // links only: the library frame and the menu list carry data-semester too
    // The menu (portal-menu.js) may be drawn or redrawn at any time, so the category links are read again whenever they are needed.
    let categoryLinks = [];
    let categoryLabels = {};
    let allowedCategories = new Set();
    function readMenu() {
        categoryLinks = [...document.querySelectorAll('a[data-category]')]; // links only: the library frame carries data-category too
        categoryLabels = Object.fromEntries(categoryLinks.map(link => [link.dataset.category, link.dataset.label || link.dataset.category]));
        allowedCategories = new Set(Object.keys(categoryLabels));
        if (allowedCategories.size && !allowedCategories.has(state.category)) state.category = categoryLinks[0].dataset.category;
    }
    let portalData = {};
    let lastVisitAt = 0; // when the student's sign-in before this one was (0 = unknown)
    let loaded = false;
    let shownText = '';

    // Signing out (here or in another tab) clears every 'ullms-' key and goes to sign-in: app-runtime.js does that on every page.

    function showMessage(text) {
        const message = document.createElement('div');
        message.className = 'empty-state library-empty-state';
        message.textContent = text;
        results.replaceChildren(message);
    }

    function renderHeading() {
        const label = categoryLabels[state.category];
        const box = document.querySelector('.content-heading');
        if (!label || !box) return;
        const title = document.createElement('h2');
        title.textContent = label;
        const hint = document.createElement('p');
        hint.textContent = 'Browse your ' + label.toLowerCase() + ' in one place.';
        box.replaceChildren(title, hint);
    }

    const tvCategoryBar = document.createElement('nav');
    tvCategoryBar.id = 'tvCategoryBar';
    tvCategoryBar.className = 'tv-category-bar';
    tvCategoryBar.setAttribute('aria-label', 'Library collections');
    const headingBox = typeof document.querySelector === 'function' ? document.querySelector('.content-heading') : null;
    if (headingBox && typeof headingBox.after === 'function') headingBox.after(tvCategoryBar);

    function renderTvCategories() {
        if (!categoryLinks.length) {
            tvCategoryBar.replaceChildren();
            return;
        }
        const existing = [...tvCategoryBar.children];
        const sameOrder = existing.length === categoryLinks.length
            && categoryLinks.every((link, i) => existing[i]?.dataset?.tvCategory === link.dataset.category);
        if (sameOrder) {
            categoryLinks.forEach((link, i) => {
                const chip = existing[i];
                const slug = link.dataset.category;
                const selected = slug === state.category;
                const empty = typeof link.className === 'string' && /\bis-empty\b/.test(link.className);
                chip.className = 'tv-category-chip' + (selected ? ' is-active' : '') + (empty ? ' is-empty' : '');
                chip.setAttribute('aria-pressed', String(selected));
                if (selected && tvCategoryBar.scrollWidth > tvCategoryBar.clientWidth && typeof chip.offsetLeft === 'number') {
                    tvCategoryBar.scrollLeft = Math.max(0, chip.offsetLeft - (tvCategoryBar.clientWidth - chip.offsetWidth) / 2);
                }
            });
            return;
        }
        const hadFocus = typeof document !== 'undefined' && tvCategoryBar.contains && tvCategoryBar.contains(document.activeElement);
        let activeChip = null;
        const chips = categoryLinks.map((link, index) => {
            const slug = link.dataset.category;
            const selected = slug === state.category;
            const empty = typeof link.className === 'string' && /\bis-empty\b/.test(link.className);
            const chip = textNode('button', 'tv-category-chip' + (selected ? ' is-active' : '') + (empty ? ' is-empty' : ''), link.dataset.label || slug);
            chip.type = 'button';
            chip.dataset.tvCategory = slug;
            chip.setAttribute('aria-pressed', String(selected));
            if (selected) activeChip = chip;
            chip.addEventListener('click', () => {
                state.category = slug;
                renderSelection();
            });
            chip.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const all = [...tvCategoryBar.children];
                const cur = all.indexOf(chip);
                if (cur === -1) return;
                const nextIndex = event.key === 'Home' ? 0
                    : event.key === 'End' ? all.length - 1
                    : (cur + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
                const target = all[nextIndex];
                if (target) {
                    target.focus();
                    state.category = target.dataset.tvCategory;
                    renderSelection('replace');
                }
            });
            return chip;
        });
        tvCategoryBar.replaceChildren(...chips);
        if (activeChip && tvCategoryBar.scrollWidth > tvCategoryBar.clientWidth && typeof activeChip.offsetLeft === 'number') {
            tvCategoryBar.scrollLeft = Math.max(0, activeChip.offsetLeft - (tvCategoryBar.clientWidth - activeChip.offsetWidth) / 2);
        }
        if (hadFocus && activeChip && typeof activeChip.focus === 'function') activeChip.focus();
    }

    function resourceButtonStyle(type) {
        return ({
            yt: 'btn-yt',
            telegram: 'btn-telegram',
            drive: 'btn-drive',
            whatsapp: 'btn-whatsapp'
        })[type] || 'btn-default';
    }

    const KINDS = {
        yt: { name: 'YouTube', icon: '▶', verb: 'Watch' },
        telegram: { name: 'Telegram', icon: '➤', verb: 'Open' },
        drive: { name: 'Google Drive', icon: '▤', verb: 'Open' },
        whatsapp: { name: 'WhatsApp', icon: '✆', verb: 'Join' }
    };

    // 0 = COM (common to every semester), 9 = Pre-academic, 1-8 = semesters.
    const periodName = value => (String(value) === '9' ? 'Pre-academic' : String(value) === '0' ? 'Common (all semesters)' : 'Semester ' + value);

    function textNode(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = text;
        return node;
    }

    // ---- Order, "new" marks and the shelf ----------------------------------------------------------------------------------------
    const DAY = 86400000;
    const NEW_DAYS = 7;
    const NEWS_DAYS = 30; // "since your last visit" never reaches back further than this
    const SORTS = [['az', 'A to Z'], ['helpful', 'Most helpful'], ['newest', 'Newest first']];
    const view = { sort: 'az', onlyNew: false, kind: 'all' };
    try { const kept = sessionStorage.getItem('ullms-library-sort'); if (SORTS.some(item => item[0] === kept)) view.sort = kept; } catch (error) { /* storage blocked */ }
    const linkKindKey = link => (KINDS[link.type] ? link.type : 'default');
    const addedTime = link => { const time = Date.parse(link.addedAt || ''); return Number.isFinite(time) ? time : 0; };
    const isNewLink = link => addedTime(link) > Date.now() - NEW_DAYS * DAY;
    const isNewSinceVisit = link => lastVisitAt > 0 && addedTime(link) > Math.max(lastVisitAt, Date.now() - NEWS_DAYS * DAY);
    // Most helpful: more "helpful" than "not helpful" votes first; the number of opens breaks a tie.
    const helpScore = link => [(Number(link.up) || 0) - (Number(link.down) || 0), Number(link.opens) || 0];
    const byHelp = (a, b) => { const x = helpScore(a); const y = helpScore(b); return y[0] - x[0] || y[1] - x[1]; };
    const byNewest = (a, b) => addedTime(b) - addedTime(a);
    const bestOf = (links, compare) => [...links].sort(compare)[0] || {};

    /** The subjects to show, in the chosen order (links inside a subject follow the same order). */
    function arrange(subjects) {
        let list = subjects.map(subject => ({ ...subject, links: subject.links || [] }));
        if (view.kind !== 'all') list = list.map(subject => ({ ...subject, links: subject.links.filter(link => linkKindKey(link) === view.kind) })).filter(subject => subject.links.length);
        if (view.onlyNew) list = list.map(subject => ({ ...subject, links: subject.links.filter(isNewSinceVisit) })).filter(subject => subject.links.length);
        if (view.sort === 'helpful') {
            list = list.map(subject => ({ ...subject, links: [...subject.links].sort(byHelp) }));
            list.sort((a, b) => byHelp(bestOf(a.links, byHelp), bestOf(b.links, byHelp)));
        } else if (view.sort === 'newest') {
            list = list.map(subject => ({ ...subject, links: [...subject.links].sort(byNewest) }));
            list.sort((a, b) => byNewest(bestOf(a.links, byNewest), bestOf(b.links, byNewest)));
        }
        return list;
    }

    // The sort box sits in the search panel; the "new" banner and the shelf sit above the list.
    const toolsBox = document.querySelector('.resource-tools');
    if (toolsBox && !document.getElementById('resourceSort')) {
        if (searchInput && typeof searchInput.after === 'function') {
            const doneBtn = textNode('button', 'tv-search-done', 'Done ↓');
            doneBtn.type = 'button';
            doneBtn.id = 'tvSearchDone';
            doneBtn.setAttribute('aria-label', 'Exit search and move to results');
            doneBtn.addEventListener('click', () => {
                const next = document.querySelector('#tvSortPills .is-active, #libraryTypeFilters button, #resourceResults a, #resourceResults button');
                if (next && typeof next.focus === 'function') next.focus();
                else if (typeof searchInput.blur === 'function') searchInput.blur();
            });
            searchInput.after(doneBtn);
        }
        const label = document.createElement('label');
        label.className = 'library-sort';
        label.append(textNode('span', '', 'Sort by'));
        const select = document.createElement('select');
        select.id = 'resourceSort';
        for (const [value, name] of SORTS) { const option = document.createElement('option'); option.value = value; option.textContent = name; option.selected = value === view.sort; select.append(option); }
        const sortPills = document.createElement('div');
        sortPills.id = 'tvSortPills';
        sortPills.className = 'tv-sort-pills';
        sortPills.setAttribute('role', 'group');
        sortPills.setAttribute('aria-label', 'Sort by');
        const syncSortPills = () => {
            [...sortPills.children].forEach(btn => {
                const active = btn.dataset.sortValue === view.sort;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-pressed', String(active));
            });
        };
        SORTS.forEach(([value, name], index) => {
            const pill = textNode('button', 'tv-sort-chip' + (value === view.sort ? ' is-active' : ''), name);
            pill.type = 'button';
            pill.dataset.sortValue = value;
            pill.setAttribute('aria-pressed', String(value === view.sort));
            pill.addEventListener('click', () => {
                view.sort = value;
                select.value = value;
                try { sessionStorage.setItem('ullms-library-sort', view.sort); } catch (error) { /* storage blocked */ }
                syncSortPills();
                renderResources();
            });
            pill.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                event.preventDefault();
                const all = sortPills.children;
                const target = all[(index + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
                if (target) target.focus();
            });
            sortPills.append(pill);
        });
        select.addEventListener('change', () => {
            view.sort = select.value;
            try { sessionStorage.setItem('ullms-library-sort', view.sort); } catch (error) { /* storage blocked */ }
            syncSortPills();
            renderResources();
        });
        label.append(select, sortPills);
        toolsBox.insertBefore(label, resultCount);
    }
    const typeFiltersBox = document.createElement('div');
    typeFiltersBox.id = 'libraryTypeFilters';
    typeFiltersBox.className = 'library-type-filters';
    typeFiltersBox.setAttribute('role', 'group');
    typeFiltersBox.setAttribute('aria-label', 'Filter by platform');
    typeFiltersBox.hidden = true;
    if (toolsBox) toolsBox.append(typeFiltersBox);

    function renderTypeFilters(subjects) {
        if (!toolsBox) return;
        const counts = new Map();
        for (const subject of subjects) {
            for (const link of subject.links || []) {
                if (!isSafeResourceUrl(link.url)) continue;
                const key = linkKindKey(link);
                counts.set(key, (counts.get(key) || 0) + 1);
            }
        }
        if (view.kind !== 'all' && !counts.get(view.kind)) view.kind = 'all';
        if (counts.size < 2) {
            typeFiltersBox.hidden = true;
            typeFiltersBox.replaceChildren();
            return;
        }
        const totalLinks = [...counts.values()].reduce((sum, count) => sum + count, 0);
        const order = [['all', 'All types', '', totalLinks], ...Object.entries(KINDS).map(([key, info]) => [key, info.name, info.icon, counts.get(key) || 0]), ['default', 'Other', '↗', counts.get('default') || 0]]
            .filter(item => item[0] === 'all' || item[3] > 0);
        typeFiltersBox.replaceChildren(...order.map(([key, name, icon, count]) => {
            const chip = textNode('button', 'library-type-chip' + (view.kind === key ? ' is-active' : ''), (icon ? icon + ' ' : '') + name + ' (' + count + ')');
            chip.type = 'button';
            chip.setAttribute('aria-pressed', String(view.kind === key));
            chip.addEventListener('click', () => { view.kind = key; renderResources(); });
            return chip;
        }));
        typeFiltersBox.hidden = false;
    }

    function copyResourceUrl(url, button, idleLabel) {
        const markCopied = () => {
            button.classList.add('is-copied');
            button.textContent = '✓ Copied';
            setTimeout(() => {
                if (!button.isConnected) return;
                button.classList.remove('is-copied');
                button.textContent = idleLabel;
            }, 2000);
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(url).then(markCopied).catch(() => {});
            return;
        }
        try {
            const box = document.createElement('textarea');
            box.value = url;
            box.setAttribute('readonly', '');
            box.style.position = 'fixed';
            box.style.opacity = '0';
            document.body.append(box);
            box.select();
            document.execCommand('copy');
            box.remove();
            markCopied();
        } catch (error) { /* clipboard blocked */ }
    }
    const startHereBox = document.createElement('section');
    startHereBox.id = 'libraryStartHere';
    startHereBox.className = 'library-start-here';
    startHereBox.hidden = true;
    const shelfBox = document.createElement('section');
    shelfBox.id = 'libraryShelf';
    shelfBox.className = 'library-shelf';
    shelfBox.hidden = true;
    const newsBox = document.createElement('div');
    newsBox.id = 'libraryNews';
    newsBox.className = 'library-news';
    newsBox.hidden = true;
    results.before(startHereBox, shelfBox, newsBox);

    function findEssentialSubject(slug, semStr) {
        const bucket = portalData[slug];
        if (!bucket || typeof bucket !== 'object') return null;
        const yr = /^[1-8]$/.test(semStr) ? 'year:' + Math.ceil(Number(semStr) / 2) : null;
        const keys = [semStr, yr, 'programme', '0'].filter(Boolean);
        for (const k of keys) {
            const list = bucket[k];
            if (Array.isArray(list) && list.length && list[0].links?.length) {
                const safe = list[0].links.find(l => isSafeResourceUrl(l.url));
                if (safe) return { subject: list[0], link: safe };
            }
        }
        return null;
    }

    function renderStartHere() {
        const handbookHit = findEssentialSubject('degreeHandbook', state.semester);
        const timetableHit = findEssentialSubject('timetable', state.semester);
        const hasCategories = portalData && (Object.hasOwn(portalData, 'degreeHandbook') || Object.hasOwn(portalData, 'timetable'));
        if (!hasCategories || (!handbookHit && !timetableHit)) {
            startHereBox.hidden = true;
            startHereBox.replaceChildren();
            return;
        }
        const heading = document.createElement('h2');
        heading.textContent = 'Start here';
        const row = document.createElement('div');
        row.className = 'library-start-row';
        const buildCard = (label, hit, emptyCopy, slug) => {
            const box = document.createElement('div');
            box.className = 'library-start-item';
            const title = document.createElement('strong');
            title.textContent = label;
            box.append(title);
            if (hit) {
                const a = document.createElement('a');
                a.href = hit.link.url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                a.className = 'btn resource-open';
                a.textContent = hit.link.label || label;
                a.addEventListener('click', () => {
                    fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: hit.link.id }) }).catch(() => {});
                });
                box.append(a);
            } else {
                const msg = document.createElement('small');
                msg.textContent = emptyCopy;
                box.append(msg);
            }
            return box;
        };
        row.append(
            buildCard('Your degree handbook', handbookHit, 'Your degree handbook has not been added yet.', 'degreeHandbook'),
            buildCard('Your timetable', timetableHit, 'Your timetable has not been added yet.', 'timetable')
        );
        startHereBox.replaceChildren(heading, row);
        startHereBox.hidden = false;
    }

    /** "My shelf": the links the student pinned, from any category, one tap away. */
    function renderShelf() {
        const found = [];
        for (const [category, semesters] of Object.entries(portalData)) {
            for (const [semester, subjects] of Object.entries(semesters || {})) {
                for (const subject of subjects || []) {
                    for (const link of subject.links || []) if (pinnedIds.has(Number(link.id)) && isSafeResourceUrl(link.url)) found.push({ link, subject: subject.title, category, semester });
                }
            }
        }
        shelfBox.hidden = !found.length;
        if (!found.length) { shelfBox.replaceChildren(); return; }
        const head = document.createElement('h2');
        head.append(textNode('span', 'library-shelf-star', '★'), ' My shelf', textNode('small', '', found.length + (found.length === 1 ? ' pinned link' : ' pinned links')));
        const list = document.createElement('ul');
        for (const entry of found) {
            const anchor = document.createElement('a');
            anchor.href = entry.link.url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer';
            anchor.append(textNode('strong', '', entry.link.label || 'Open resource'), textNode('small', '', (entry.subject || '') + ' · ' + (categoryLabels[entry.category] || entry.category) + ' · ' + periodName(entry.semester)));
            anchor.addEventListener('click', () => { fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: entry.link.id }) }).catch(() => {}); });
            const li = document.createElement('li');
            li.append(anchor);
            list.append(li);
        }
        shelfBox.replaceChildren(head, list);
    }

    /** "3 new links since your last visit" with a button that shows only those. */
    function renderNews() {
        let total = 0;
        for (const semesters of Object.values(portalData)) for (const subjects of Object.values(semesters || {})) for (const subject of subjects || []) total += (subject.links || []).filter(isNewSinceVisit).length;
        newsBox.hidden = !total;
        if (!total) { view.onlyNew = false; newsBox.replaceChildren(); return; }
        const button = textNode('button', 'library-news-button', view.onlyNew ? 'Show everything' : 'Show only the new ones');
        button.type = 'button';
        button.addEventListener('click', () => { view.onlyNew = !view.onlyNew; renderResources(); });
        newsBox.replaceChildren(textNode('span', 'library-news-text', '🆕 ' + total + (total === 1 ? ' new link' : ' new links') + ' since your last visit' + (view.onlyNew ? ' (only these are shown)' : '')), button);
    }


    // ---- Details panel: opens from the (i) of a link, on the right, like the details pane of a file explorer ------------------------
    const ROLE_NAMES = { admin: 'Admin', import: 'Admin (file import)', representative: 'Department representative' };
    const detailsShade = document.createElement('div');
    detailsShade.className = 'library-details-shade';
    detailsShade.hidden = true;
    const details = document.createElement('aside');
    details.className = 'library-details';
    details.id = 'libraryDetails';
    details.hidden = true;
    details.tabIndex = -1;
    details.setAttribute('role', 'dialog');
    details.setAttribute('aria-labelledby', 'libraryDetailsTitle');
    document.body.append(detailsShade, details);
    let detailsReturn = null;

    function formatDay(time) {
        return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Colombo' });
    }
    function howLongAgo(time) {
        const days = Math.floor((Date.now() - time) / DAY);
        if (days < 1) return 'today';
        if (days === 1) return 'yesterday';
        if (days < 31) return days + ' days ago';
        const months = Math.floor(days / 30);
        return months < 12 ? months + (months === 1 ? ' month ago' : ' months ago') : Math.floor(months / 12) + (months < 24 ? ' year ago' : ' years ago');
    }
    function hostOf(url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (error) { return ''; }
    }

    function openDetails(link, subjectTitle, trigger) {
        const kind = KINDS[link.type] || { name: 'Website', icon: '↗', verb: 'Open' };
        const added = addedTime(link);
        const up = Number(link.up) || 0;
        const down = Number(link.down) || 0;
        const opens = Number(link.opens) || 0;
        const closeButton = textNode('button', 'library-details-close', '×');
        closeButton.type = 'button';
        closeButton.setAttribute('aria-label', 'Close details');
        closeButton.addEventListener('click', closeDetails);
        const title = textNode('h2', '', link.label || 'Resource');
        title.id = 'libraryDetailsTitle';
        const head = document.createElement('header');
        head.className = 'library-details-head';
        const heading = document.createElement('div');
        heading.append(title, textNode('p', '', kind.name || 'Website'));
        head.append(textNode('span', 'library-details-icon', kind.icon), heading, closeButton);

        const open = document.createElement('a');
        open.className = 'btn resource-open library-details-open ' + resourceButtonStyle(link.type);
        open.href = link.url; open.target = '_blank'; open.rel = 'noopener noreferrer';
        open.append(textNode('span', 'resource-open-label', (kind.verb || 'Open') + (kind.name ? ' on ' + kind.name : ' resource')), textNode('span', 'resource-open-go', '→'));
        open.addEventListener('click', () => { fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: link.id }) }).catch(() => {}); });

        const detailsCopy = textNode('button', 'library-details-copy', 'Copy link');
        detailsCopy.type = 'button';
        detailsCopy.addEventListener('click', () => copyResourceUrl(link.url, detailsCopy, 'Copy link'));

        const where = [categoryLabels[state.category] || state.category, periodName(state.semester), subjectTitle].filter(Boolean);
        const rows = [
            ['Name', link.label || 'Resource'],
            ['Subject', subjectTitle || '—'],
            ['Location', where.join(' › ')],
            ['Opens on', hostOf(link.url) || '—'],
            ['Batch', link.batch ? 'Batch ' + link.batch : 'Not recorded'],
            ['Added by', link.addedBy ? link.addedBy + (ROLE_NAMES[link.addedRole] ? ' · ' + ROLE_NAMES[link.addedRole] : '') : 'Not recorded'],
            ['Added on', added ? formatDay(added) + ' (' + howLongAgo(added) + ')' : 'Not recorded'],
            ['Students said', up || down ? up + ' helpful · ' + down + ' not helpful' : 'No votes yet'],
            ['Opened', opens + (opens === 1 ? ' time' : ' times')]
        ];
        const list = document.createElement('dl');
        list.className = 'library-details-list';
        for (const [name, value] of rows) {
            const row = document.createElement('div');
            row.append(textNode('dt', '', name), textNode('dd', '', value));
            list.append(row);
        }
        // Who uploaded it and for which batch, in one sentence, before the table: this is what a student wants to know first.
        const roleName = ROLE_NAMES[link.addedRole] || '';
        // "admin (Admin)" says the same thing twice, so a name that is just the role is written once.
        const whoBy = link.addedBy ? (roleName && roleName.toLowerCase() === String(link.addedBy).toLowerCase() ? 'the ' + roleName : link.addedBy + (roleName ? ' (' + roleName + ')' : '')) : '';
        const origin = link.batch || whoBy
            ? textNode('p', 'library-details-origin', 'Uploaded' + (whoBy ? ' by ' + whoBy : '') + (link.batch ? ' for the ' + link.batch + ' batch' : '') + '.')
            : null;
        details.replaceChildren(...[head, open, detailsCopy, origin, list].filter(Boolean));
        detailsReturn = trigger || null;
        detailsShade.hidden = false;
        details.hidden = false;
        requestAnimationFrame(() => { details.classList.add('is-open'); detailsShade.classList.add('is-open'); closeButton.focus(); });
    }

    function closeDetails() {
        if (details.hidden) return;
        details.classList.remove('is-open');
        detailsShade.classList.remove('is-open');
        const back = detailsReturn;
        detailsReturn = null;
        setTimeout(() => { details.hidden = true; detailsShade.hidden = true; }, 200);
        if (back && document.contains(back)) back.focus();
    }
    detailsShade.addEventListener('click', closeDetails);
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !details.hidden) closeDetails(); });

    // One link of a subject: a big, clear "open" button first; the small things (helpful?, pin, report) sit quietly under it.
    function buildResourceItem(link, subjectTitle = '') {
        const kind = KINDS[link.type] || { name: '', icon: '↗', verb: 'Open' };
        const item = document.createElement('div');
        item.className = 'resource-item';
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.className = 'btn resource-open ' + resourceButtonStyle(link.type);
        const text = document.createElement('span');
        text.className = 'resource-open-text';
        const labelLine = textNode('strong', 'resource-open-label', link.label || 'Open resource');
        if (isNewLink(link)) labelLine.append(textNode('span', 'resource-new', 'NEW'));
        text.append(labelLine, textNode('small', 'resource-open-kind', (kind.name ? kind.verb + ' on ' + kind.name : 'Opens in a new tab') + (link.batch ? ' · Batch ' + link.batch : '')));
        anchor.append(textNode('span', 'resource-open-icon', kind.icon), text, textNode('span', 'resource-open-go', '→'));
        anchor.addEventListener('click', () => {
            fetch('/api/resource-click', {
                method: 'POST',
                credentials: 'same-origin',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ resourceId: link.id })
            }).catch(() => {});
        });
        item.append(anchor);
        if (!link.id) return item;

        const tools = document.createElement('div');
        tools.className = 'resource-actions';

        const feedback = document.createElement('span');
        feedback.className = 'resource-feedback';
        const note = textNode('small', 'resource-feedback-note', 'Helpful?');
        const thumbs = [['true', '👍', 'Mark helpful'], ['false', '👎', 'Mark not helpful']].map(([value, face, label]) => {
            const upVotes = Number(link.up) || 0;
            const button = textNode('button', value === 'true' && upVotes > 0 ? 'has-count' : '', value === 'true' && upVotes > 0 ? face + ' ' + upVotes : face);
            button.type = 'button';
            button.setAttribute('aria-label', label);
            return [value, button];
        });
        feedback.append(note, ...thumbs.map(([, button]) => button));
        for (const [value, button] of thumbs) {
            button.addEventListener('click', async () => {
                const hadFocus = document.activeElement === button;
                for (const [, other] of thumbs) other.disabled = true;
                try {
                    const response = await fetch('/api/resource-rating', {
                        method: 'POST', credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                        body: JSON.stringify({ resourceId: link.id, helpful: value })
                    });
                    if (!response.ok) throw new Error('Feedback could not be saved.');
                    feedback.classList.add('is-saved');
                    note.textContent = 'Thanks for your feedback';
                } catch (error) {
                    note.textContent = error.message;
                } finally {
                    for (const [, other] of thumbs) other.disabled = false;
                    if (hadFocus && document.contains(button)) button.focus();
                }
            });
        }

        const pinButton = document.createElement('button');
        pinButton.type = 'button';
        const showPin = () => {
            const pinned = pinnedIds.has(Number(link.id));
            pinButton.className = 'resource-pin' + (pinned ? ' is-pinned' : '');
            pinButton.textContent = pinned ? '★ Pinned' : '☆ Pin';
            pinButton.setAttribute('aria-pressed', String(pinned));
        };
        showPin();
        pinButton.addEventListener('click', async () => {
            const shouldPin = !pinnedIds.has(Number(link.id));
            const hadFocus = document.activeElement === pinButton;
            pinButton.disabled = true;
            try {
                const response = await fetch('/api/student-pins', {
                    method: shouldPin ? 'POST' : 'DELETE',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ resourceId: link.id })
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Pin update failed.');
                if (shouldPin) pinnedIds.add(Number(link.id));
                else pinnedIds.delete(Number(link.id));
                showPin();
                renderShelf();
            } catch (error) {
                pinButton.title = error.message;
            } finally {
                pinButton.disabled = false;
                if (hadFocus && document.contains(pinButton)) pinButton.focus();
            }
        });

        // "This link does not work": one tap tells the admin (one report per student and link).
        const reportButton = textNode('button', 'resource-report', '⚠');
        reportButton.type = 'button';
        reportButton.title = 'Link not working? Tell the admin';
        reportButton.setAttribute('aria-label', 'Link not working? Tell the admin');
        reportButton.addEventListener('click', async () => {
            const hadFocus = document.activeElement === reportButton;
            reportButton.disabled = true;
            try {
                const response = await fetch('/api/resource-report', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ resourceId: link.id })
                });
                if (!response.ok) throw new Error('The report could not be sent.');
                reportButton.textContent = '✓';
                reportButton.title = 'Reported, thank you';
                reportButton.setAttribute('aria-label', 'Reported, thank you');
                if (hadFocus && document.contains(infoButton)) infoButton.focus();
            } catch (error) {
                reportButton.title = error.message;
                reportButton.setAttribute('aria-label', error.message);
                reportButton.disabled = false;
                if (hadFocus && document.contains(reportButton)) reportButton.focus();
            }
        });

        const copyButton = textNode('button', 'resource-copy', 'Copy');
        copyButton.type = 'button';
        copyButton.title = 'Copy link address';
        copyButton.setAttribute('aria-label', 'Copy link for ' + (link.label || 'this resource'));
        copyButton.addEventListener('click', () => copyResourceUrl(link.url, copyButton, 'Copy'));

        const infoButton = textNode('button', 'resource-info', 'i');
        infoButton.type = 'button';
        infoButton.title = 'Details: who added it, for which batch, and when';
        infoButton.setAttribute('aria-label', 'Details of ' + (link.label || 'this resource'));
        infoButton.addEventListener('click', () => openDetails(link, subjectTitle, infoButton));
        const end = document.createElement('span');
        end.className = 'resource-actions-end';
        end.append(infoButton, reportButton);

        tools.append(feedback, pinButton, copyButton, end);
        tools.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            const buttons = [...tools.querySelectorAll('button:not(:disabled)')];
            const idx = buttons.indexOf(document.activeElement);
            if (idx === -1) return;
            const nextIdx = idx + (event.key === 'ArrowRight' ? 1 : -1);
            if (nextIdx >= 0 && nextIdx < buttons.length) {
                event.preventDefault();
                buttons[nextIdx].focus();
            }
        });
        item.append(tools);
        return item;
    }

    function isSafeResourceUrl(value) {
        try {
            return new URL(value).protocol === 'https:';
        } catch {
            return false;
        }
    }

    // The picture on top of a subject card (S-08): the one the admin chose (a sample picture or a secure address), else the default picture.
    // It is decorative (the title says what the card is), loads lazily and sends no referrer; if it cannot load, the default picture takes its place.
    const DEFAULT_PICTURE = '/subject-images/default.svg';
    function subjectPicture(subject) {
        const image = document.createElement('img');
        const given = typeof subject.image === 'string' ? subject.image : '';
        const usable = /^https:\/\/[^\s"'<>]+$/.test(given) || /^\/subject-images\/[a-z]+\.svg$/.test(given);
        image.className = 'subject-card-picture';
        image.src = usable ? given : DEFAULT_PICTURE;
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.width = 320;
        image.height = 180;
        image.referrerPolicy = 'no-referrer';
        if (typeof image.addEventListener === 'function') {
            image.addEventListener('error', () => { if (image.getAttribute('src') !== DEFAULT_PICTURE) image.src = DEFAULT_PICTURE; });
        }
        return image;
    }

    const subjectMatches = (subject, query) => [subject.title, ...(subject.links || []).map(link => link.label)].join(' ').toLocaleLowerCase().includes(query);
    const matchesIn = (slug, query) => (portalData[slug]?.[state.semester] || []).filter(subject => subjectMatches(subject, query)).length;

    // Once, after the data is here: a search that came from the dashboard shows the first section that holds a match.
    function jumpToMatch() {
        if (!pendingJump || !loaded) return false;
        pendingJump = false;
        readMenu();
        const query = searchInput.value.trim().toLocaleLowerCase();
        if (!query || (state.category && matchesIn(state.category, query))) return false;
        const slugs = categoryLinks.length ? categoryLinks.map(link => link.dataset.category) : Object.keys(portalData);
        const hit = slugs.find(slug => matchesIn(slug, query));
        if (!hit || hit === state.category) return false;
        state.category = hit;
        return true;
    }

    // "Also found in": the other sections of this period that hold a match, each one a button that opens it.
    function elsewhereLine(query) {
        if (!query) return null;
        const slugs = categoryLinks.length ? categoryLinks.map(link => link.dataset.category) : Object.keys(portalData);
        const others = slugs.filter(slug => slug !== state.category && matchesIn(slug, query));
        if (!others.length) return null;
        const line = document.createElement('p');
        line.className = 'search-elsewhere';
        line.append('Also found in: ');
        others.forEach((slug, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = (categoryLabels[slug] || slug) + ' (' + matchesIn(slug, query) + ')';
            button.addEventListener('click', () => { state.category = slug; renderSelection(); });
            if (index) line.append(' · ');
            line.append(button);
        });
        return line;
    }

    function buildSubjectGrid(list) {
        const grid = document.createElement('section');
        grid.className = 'subject-grid';
        grid.setAttribute('aria-label', 'Learning resources');
        for (const subject of list) {
            const card = document.createElement('article');
            card.className = 'subject-card';
            card.append(subjectPicture(subject));
            const heading = document.createElement('h3');
            heading.textContent = subject.title || 'Untitled subject';
            const shown = (subject.links || []).filter(link => isSafeResourceUrl(link.url));
            if (shown.length > 1) heading.append(textNode('span', 'subject-count', shown.length + ' links'));
            card.append(heading);
            const links = document.createElement('div');
            links.className = 'resource-links';
            for (const link of subject.links || []) {
                if (!isSafeResourceUrl(link.url)) continue;
                links.append(buildResourceItem(link, subject.title || ''));
            }
            card.append(links);
            grid.append(card);
        }
        return grid;
    }

    function renderResources() {
        if (!loaded) {
            showMessage('Loading the library…');
            resultCount.textContent = '';
            return;
        }
        const query = searchInput.value.trim().toLocaleLowerCase();
        const catBucket = portalData[state.category] || {};
        const subjects = catBucket[state.semester] || [];
        const isNumSem = /^[1-8]$/.test(state.semester);
        const yearNum = isNumSem ? Math.ceil(Number(state.semester) / 2) : null;
        const yearSubjects = yearNum ? (catBucket['year:' + yearNum] || []) : [];
        const progSubjects = (isNumSem || state.semester === '0') ? (catBucket['programme'] || []) : [];
        const combinedSubjects = [...subjects, ...yearSubjects, ...progSubjects];

        renderStartHere();
        renderShelf();
        renderNews();
        renderTypeFilters(combinedSubjects);
        const matchingSemester = arrange(subjects.filter(subject => subjectMatches(subject, query)));
        const matchingYear = arrange(yearSubjects.filter(subject => subjectMatches(subject, query)));
        const matchingProg = arrange(progSubjects.filter(subject => subjectMatches(subject, query)));
        const matchingCount = matchingSemester.length + matchingYear.length + matchingProg.length;

        const title = document.createElement('h2');
        title.className = 'subject-list-title';
        title.textContent = periodName(state.semester) + ' subjects';
        results.replaceChildren(title);

        if (!combinedSubjects.length) {
            const empty = document.createElement('div');
            empty.className = 'empty-state library-empty-state';
            empty.textContent = state.category === 'timetable'
                ? 'Your timetable has not been added yet.'
                : state.category === 'degreeHandbook'
                    ? 'Your degree handbook has not been added yet.'
                    : state.semester === '0'
                        ? 'No common resources have been added yet.'
                        : 'No resources have been added for this ' + (state.semester === '9' ? 'period' : 'semester') + ' yet.';
            results.append(empty);
        } else if (!matchingCount) {
            const empty = document.createElement('div');
            empty.className = 'empty-state library-empty-state';
            empty.textContent = 'No subjects match your search. Try another word.';
            results.append(empty);
        } else {
            if (matchingSemester.length) results.append(buildSubjectGrid(matchingSemester));
            if (matchingYear.length) {
                const yrTitle = document.createElement('h2');
                yrTitle.className = 'subject-list-title';
                yrTitle.textContent = 'This year (Year ' + yearNum + ')';
                results.append(yrTitle, buildSubjectGrid(matchingYear));
            }
            if (matchingProg.length) {
                const progTitle = document.createElement('h2');
                progTitle.className = 'subject-list-title';
                progTitle.textContent = 'Whole degree programme';
                results.append(progTitle, buildSubjectGrid(matchingProg));
            }
        }

        const elsewhere = elsewhereLine(query);
        if (elsewhere) results.append(elsewhere);

        resultCount.textContent = matchingCount
            + (matchingCount === 1 ? ' subject' : ' subjects');
    }

    // The menu (portal-menu.js) puts the sections that are empty in this period last; it is told only when the period changes.
    let announcedPeriod = null;
    function announcePeriod() {
        if (announcedPeriod === state.semester) return;
        announcedPeriod = state.semester;
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('ullms-period-change'));
    }

    function renderSelection(updateUrl = true) {
        readMenu();
        renderHeading();
        renderTvCategories();
        categoryLinks.forEach(link => {
            const selected = link.dataset.category === state.category;
            link.classList.toggle('active', selected);
            if (selected) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
            link.href = '/account/learn?class=' + encodeURIComponent(link.dataset.category) + '&semNumber=' + state.semester;
        });
        semesterLinks.forEach(link => {
            const selected = link.dataset.semester === state.semester;
            link.classList.toggle('active', selected);
            if (selected) {
                link.setAttribute('aria-current', 'page');
                const strip = link.parentElement;
                if (strip && strip.scrollWidth > strip.clientWidth && typeof link.offsetLeft === 'number') {
                    strip.scrollLeft = Math.max(0, link.offsetLeft - (strip.clientWidth - link.offsetWidth) / 2);
                }
            } else {
                link.removeAttribute('aria-current');
            }
            link.href = '/account/learn?class=' + encodeURIComponent(state.category) + '&semNumber=' + link.dataset.semester;
        });
        renderResources();
        if (updateUrl) {
            const url = new URL(window.location.href);
            url.searchParams.set('class', state.category);
            url.searchParams.set('semNumber', state.semester);
            if (updateUrl === 'replace') window.history.replaceState({ ...state }, '', url);
            else window.history.pushState({ ...state }, '', url);
        }
        announcePeriod();
    }

    const menuList = document.getElementById('menuCategories');
    if (menuList) menuList.addEventListener('click', event => {
        const link = event.target && event.target.closest ? event.target.closest('a[data-category]') : null;
        if (!link) return;
        event.preventDefault();
        state.category = link.dataset.category;
        renderSelection();
    });
    window.addEventListener('ullms-menu-ready', () => renderSelection(false));
    semesterLinks.forEach((link, index) => {
        link.addEventListener('click', event => {
            event.preventDefault();
            state.semester = link.dataset.semester;
            renderSelection();
        });
        link.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const nextIndex = event.key === 'Home' ? 0
                : event.key === 'End' ? semesterLinks.length - 1
                : (index + (event.key === 'ArrowRight' ? 1 : -1) + semesterLinks.length) % semesterLinks.length;
            const target = semesterLinks[nextIndex];
            if (target) {
                target.focus();
                state.semester = target.dataset.semester;
                renderSelection('replace');
            }
        });
    });
    searchInput.addEventListener('input', () => {
        renderResources();
        try {
            const url = new URL(window.location.href);
            const words = searchInput.value.trim().slice(0, 80);
            if (words) url.searchParams.set('q', words); else url.searchParams.delete('q');
            window.history.replaceState(window.history.state, '', url);
        } catch (error) { /* the address stays as it is */ }
    });
    window.addEventListener('popstate', () => {
        const url = new URL(window.location.href);
        const category = url.searchParams.get('class');
        const semester = url.searchParams.get('semNumber');
        if (allowedCategories.has(category)) state.category = category;
        if (/^[0-9]$/.test(semester || '')) state.semester = semester;
        renderSelection(false);
    });

    function applyAnswer(answer) {
        portalData = answer.database && typeof answer.database === 'object' ? answer.database : {};
        pinnedIds.clear();
        for (const id of Array.isArray(answer.pinnedIds) ? answer.pinnedIds : []) pinnedIds.add(Number(id));
        lastVisitAt = Date.parse(answer.lastVisitAt || '') || 0;
        loaded = true;
    }

    try {
        const kept = sessionStorage.getItem(cacheKey);
        if (kept) { shownText = kept; applyAnswer(JSON.parse(kept)); }
    } catch (error) {
        console.error('Learning library cache unavailable:', error);
    }
    jumpToMatch();
    renderSelection(false);
    if (window.ullmsScroll) window.ullmsScroll.restore();

    fetch('/api/student/library', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(response => {
            if (response.status === 401) { window.location.assign('/account/login'); return null; }
            if (response.status === 403) { window.location.assign('/account/complete-profile'); return null; }
            if (!response.ok) throw new Error('The library answered ' + response.status);
            return response.json();
        })
        .then(answer => {
            if (!answer) return;
            const text = JSON.stringify(answer);
            if (loaded && text === shownText) return;
            applyAnswer(answer);
            shownText = text;
            try { sessionStorage.setItem(cacheKey, text); } catch (error) { /* storage blocked: the page still works */ }
            if (jumpToMatch()) renderSelection(false); else renderResources();
            if (window.ullmsScroll) window.ullmsScroll.restore();
        })
        .catch(error => {
            console.error('Learning library could not be loaded:', error);
            if (!loaded) showMessage('The library could not be loaded. Please reload the page.');
        });
})();
