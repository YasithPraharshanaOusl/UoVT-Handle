// Learning library (/account/learn). The page is a frame (menu, semester tabs, search box); the subjects and the pin state come from
// GET /api/student/library. A copy of the last answer is kept in sessionStorage so moving between tabs is instant; the fresh answer
// replaces it a moment later. Everything the data holds is written with textContent (never as markup).
(function () {
    const { KINDS, buildSubjectCard, buildResourceItem: createResourceItem, isSafeResourceUrl, resourceButtonStyle, setResourceAction } = window.ullmsLibraryCard;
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
    const myRatings = new Map();
    const pendingRatings = new Set();
    let votingReady = false;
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

    function buildLibraryEmpty(message, title, key) {
        const box = textNode('div', 'empty-state library-empty-state library-empty-enhanced', '');
        const icons = globalThis.ULLMSCategoryIcons;
        if (icons && icons.CATEGORY_ICON_REGISTRY[key]) {
            const icon = icons.createCategoryIcon({ icon_type: 'library', icon_value: key }, { size: 28 });
            if (icon) box.append(icon);
        }
        box.append(textNode('strong', '', title), textNode('p', '', message));
        return box;
    }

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
        box.replaceChildren(title);
    }

    const tvCategoryBar = document.createElement('nav');
    tvCategoryBar.id = 'tvCategoryBar';
    tvCategoryBar.className = 'tv-category-bar';
    tvCategoryBar.setAttribute('aria-label', 'Library collections');
    const headingBox = typeof document.querySelector === 'function' ? document.querySelector('.content-heading') : null;
    if (headingBox && typeof headingBox.after === 'function') headingBox.after(tvCategoryBar);

    const scrollChipIntoView = (bar, chip) => {
        if (chip && bar.scrollWidth > bar.clientWidth && typeof chip.offsetLeft === 'number') {
            bar.scrollLeft = Math.max(0, chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2);
        }
    };
    const trackOpen = id => fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: id }) }).catch(() => {});
    const blankAnchor = (url, className = '') => {
        const a = document.createElement('a');
        a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        if (className) a.className = className;
        return a;
    };

    function renderTvCategories() {
        if (!categoryLinks.length) { tvCategoryBar.replaceChildren(); return; }
        const existing = [...tvCategoryBar.children];
        const sameOrder = existing.length === categoryLinks.length && categoryLinks.every((link, i) => existing[i]?.dataset?.tvCategory === link.dataset.category);
        if (sameOrder) {
            categoryLinks.forEach((link, i) => {
                const chip = existing[i], selected = link.dataset.category === state.category, empty = typeof link.className === 'string' && /\bis-empty\b/.test(link.className);
                chip.className = 'tv-category-chip' + (selected ? ' is-active' : '') + (empty ? ' is-empty' : '');
                chip.setAttribute('aria-pressed', String(selected));
                if (selected) scrollChipIntoView(tvCategoryBar, chip);
            });
            return;
        }
        const hadFocus = typeof document !== 'undefined' && tvCategoryBar.contains && tvCategoryBar.contains(document.activeElement);
        let activeChip = null;
        const chips = categoryLinks.map(link => {
            const slug = link.dataset.category, selected = slug === state.category, empty = typeof link.className === 'string' && /\bis-empty\b/.test(link.className);
            const chip = textNode('button', 'tv-category-chip' + (selected ? ' is-active' : '') + (empty ? ' is-empty' : ''), link.dataset.label || slug);
            chip.type = 'button'; chip.dataset.tvCategory = slug; chip.setAttribute('aria-pressed', String(selected));
            if (selected) activeChip = chip;
            chip.addEventListener('click', () => { state.category = slug; renderSelection(); });
            chip.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const all = [...tvCategoryBar.children], cur = all.indexOf(chip);
                if (cur === -1) return;
                const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : (cur + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
                const target = all[nextIndex];
                if (target) { target.focus(); state.category = target.dataset.tvCategory; renderSelection('replace'); }
            });
            return chip;
        });
        tvCategoryBar.replaceChildren(...chips);
        scrollChipIntoView(tvCategoryBar, activeChip);
        if (hadFocus && activeChip && typeof activeChip.focus === 'function') activeChip.focus();
    }

    // Code 9 remains Pre-academic; periods 9-24 use storage codes 10-25. The period name comes from the student's degree.
    const semesterFromCode = value => Number(value) >= 10 ? Number(value) - 1 : Number(value);
    const termLabel = root.dataset.termLabel || 'Semester';
    // A "whole study year" resource belongs to every period of that year; a year has as many periods as the student's degree says (2 when unknown).
    const periodsPerYear = Math.min(6, Math.max(1, Number.parseInt(root.dataset.periodsPerYear, 10) || 2));
    const periodName = value => (String(value) === '9' ? 'Pre-academic' : String(value) === '0' ? 'Common (all ' + (termLabel === 'Semester' ? 'semesters' : 'periods') + ')' : termLabel + ' ' + semesterFromCode(value));
    const isSemesterCode = value => {
        const code = Number(value);
        return Number.isInteger(code) && ((code >= 1 && code <= 8) || (code >= 10 && code <= 25));
    };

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
        let list = subjects.map(subject => ({ ...subject, coverLinks: subject.links || [], links: subject.links || [] }));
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
            doneBtn.type = 'button'; doneBtn.id = 'tvSearchDone'; doneBtn.setAttribute('aria-label', 'Exit search and move to results');
            doneBtn.addEventListener('click', () => {
                const next = document.querySelector('#tvSortPills .is-active, #libraryTypeFilters button, #resourceResults a, #resourceResults button');
                if (next && typeof next.focus === 'function') next.focus(); else if (typeof searchInput.blur === 'function') searchInput.blur();
            });
            searchInput.after(doneBtn);
        }
        const label = document.createElement('label'); label.className = 'library-sort'; label.append(textNode('span', '', 'Sort by'));
        const select = document.createElement('select'); select.id = 'resourceSort';
        for (const [value, name] of SORTS) { const option = document.createElement('option'); option.value = value; option.textContent = name; option.selected = value === view.sort; select.append(option); }
        const sortPills = document.createElement('div'); sortPills.id = 'tvSortPills'; sortPills.className = 'tv-sort-pills'; sortPills.setAttribute('role', 'group'); sortPills.setAttribute('aria-label', 'Sort by');
        const syncSortPills = () => [...sortPills.children].forEach(btn => {
            const active = btn.dataset.sortValue === view.sort;
            btn.classList.toggle('is-active', active); btn.setAttribute('aria-pressed', String(active));
        });
        const applySort = val => {
            view.sort = val; select.value = val;
            try { sessionStorage.setItem('ullms-library-sort', view.sort); } catch (error) { /* storage blocked */ }
            syncSortPills(); renderResources();
        };
        SORTS.forEach(([value, name], index) => {
            const pill = textNode('button', 'tv-sort-chip' + (value === view.sort ? ' is-active' : ''), name);
            pill.type = 'button'; pill.dataset.sortValue = value; pill.setAttribute('aria-pressed', String(value === view.sort));
            pill.addEventListener('click', () => applySort(value));
            pill.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                event.preventDefault();
                const all = sortPills.children, target = all[(index + (event.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
                if (target) target.focus();
            });
            sortPills.append(pill);
        });
        select.addEventListener('change', () => applySort(select.value));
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

    // The clipboard API only exists on secure pages and may refuse; an older TV browser has only the select-and-copy way.
    // When neither works the button says so, instead of staying silent or claiming it copied.
    function copyResourceUrl(url, button, idleLabel) {
        const show = copied => {
            if (copied) button.classList.add('is-copied');
            const iconButton = button.className.split(/\s+/).includes('resource-copy');
            if (iconButton) {
                setResourceAction(button, copied ? 'check' : 'error', copied ? 'Copied' : 'Copy failed');
                const status = button.closest?.('.resource-actions')?.querySelector('.resource-feedback-note');
                if (status) status.textContent = copied ? 'Link copied' : 'Copy failed';
            } else button.textContent = copied ? '✓ Copied' : 'Copy failed';
            setTimeout(() => {
                if (!button.isConnected) return;
                button.classList.remove('is-copied');
                if (iconButton) setResourceAction(button, 'copy', 'Copy link');
                else button.textContent = idleLabel;
            }, 2000);
        };
        const selectAndCopy = () => {
            let box = null;
            try {
                box = document.createElement('textarea');
                box.value = url;
                box.setAttribute('readonly', '');
                box.style.position = 'fixed';
                box.style.opacity = '0';
                document.body.append(box);
                box.select();
                return document.execCommand('copy') === true;
            } catch (error) {
                return false;
            } finally {
                if (box) box.remove();
                if (typeof button.focus === 'function') button.focus(); // the arrow keys of a TV remote carry on from this button
            }
        };
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(url).then(() => show(true), () => show(selectAndCopy()));
            return;
        }
        show(selectAndCopy());
    }
    const startHereBox = textNode('section', 'library-start-here', ''); startHereBox.id = 'libraryStartHere'; startHereBox.hidden = true;
    const shelfBox = textNode('section', 'library-shelf', ''); shelfBox.id = 'libraryShelf'; shelfBox.hidden = true;
    const newsBox = textNode('div', 'library-news', ''); newsBox.id = 'libraryNews'; newsBox.hidden = true;
    results.before(startHereBox, shelfBox, newsBox);

    function findEssentialSubject(slug, semStr) {
        const bucket = portalData[slug];
        if (!bucket || typeof bucket !== 'object') return null;
        const yr = isSemesterCode(semStr) ? 'year:' + Math.ceil(semesterFromCode(semStr) / periodsPerYear) : null;
        for (const k of [semStr, yr, 'programme', '0'].filter(Boolean)) {
            const list = bucket[k];
            const safe = Array.isArray(list) && list[0]?.links?.find(l => isSafeResourceUrl(l.url));
            if (safe) return { subject: list[0], link: safe };
        }
        return null;
    }

    function renderStartHere() {
        const handbookHit = findEssentialSubject('degreeHandbook', state.semester);
        const timetableHit = findEssentialSubject('timetable', state.semester);
        const hasCategories = portalData && (Object.hasOwn(portalData, 'degreeHandbook') || Object.hasOwn(portalData, 'timetable'));
        if (!hasCategories || (!handbookHit && !timetableHit)) { startHereBox.hidden = true; startHereBox.replaceChildren(); return; }
        const heading = textNode('h2', '', 'Start here');
        const row = textNode('div', 'library-start-row', '');
        const buildCard = (label, hit, emptyCopy) => {
            const box = textNode('div', 'library-start-item', '');
            box.append(textNode('strong', '', label));
            if (hit) {
                const a = blankAnchor(hit.link.url, 'btn resource-open');
                a.textContent = hit.link.label || label;
                a.addEventListener('click', () => trackOpen(hit.link.id));
                box.append(a);
            } else box.append(textNode('small', '', emptyCopy));
            return box;
        };
        row.append(
            buildCard('Your degree handbook', handbookHit, 'Your degree handbook has not been added yet.'),
            buildCard('Your timetable', timetableHit, 'Your timetable has not been added yet.')
        );
        startHereBox.replaceChildren(heading, row);
        startHereBox.hidden = false;
    }

    /** "My shelf": the links the student pinned, from any category, one tap away. */
    function renderShelf() {
        const found = [];
        for (const [category, semesters] of Object.entries(portalData)) {
            for (const [semester, subjects] of Object.entries(semesters || {})) {
                for (const subject of subjects || []) for (const link of subject.links || []) if (pinnedIds.has(Number(link.id)) && isSafeResourceUrl(link.url)) found.push({ link, subject: subject.title, category, semester });
            }
        }
        shelfBox.hidden = !found.length;
        if (!found.length) { shelfBox.replaceChildren(); return; }
        const head = document.createElement('h2');
        head.append(textNode('span', 'library-shelf-star', '★'), ' My shelf', textNode('small', '', found.length + (found.length === 1 ? ' pinned link' : ' pinned links')));
        const list = document.createElement('ul');
        for (const entry of found) {
            const anchor = blankAnchor(entry.link.url);
            // Three separate pieces, so the page translator can translate the category name and the period name on their own.
            const detail = textNode('small', '', '');
            detail.append(textNode('span', '', entry.subject || ''), ' · ', textNode('span', '', categoryLabels[entry.category] || entry.category), ' · ', textNode('span', '', periodName(entry.semester)));
            anchor.append(textNode('strong', '', entry.link.label || 'Open resource'), detail);
            anchor.addEventListener('click', () => trackOpen(entry.link.id));
            const li = document.createElement('li'); li.append(anchor); list.append(li);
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

    const makeDetailsRow = ([name, value]) => { const row = document.createElement('div'); row.append(textNode('dt', '', name), textNode('dd', '', value)); return row; };
    function openDetails(link, subjectTitle, trigger) {
        const kind = KINDS[link.type] || { name: 'Website', icon: '↗', verb: 'Open' }, added = addedTime(link);
        const up = Number(link.up) || 0, down = Number(link.down) || 0, opens = Number(link.opens) || 0;
        const closeButton = textNode('button', 'library-details-close', '×'); closeButton.type = 'button';
        closeButton.setAttribute('aria-label', 'Close details'); closeButton.addEventListener('click', closeDetails);
        const title = textNode('h2', '', link.label || 'Resource'); title.id = 'libraryDetailsTitle';
        const head = textNode('header', 'library-details-head', ''), heading = document.createElement('div');
        heading.append(title, textNode('p', '', kind.name || 'Website'));
        head.append(textNode('span', 'library-details-icon', kind.icon), heading, closeButton);

        const open = blankAnchor(link.url, 'btn resource-open library-details-open ' + resourceButtonStyle(link.type));
        open.append(textNode('span', 'resource-open-label', (kind.verb || 'Open') + (kind.name ? ' on ' + kind.name : ' resource')), textNode('span', 'resource-open-go', '→'));
        open.addEventListener('click', () => trackOpen(link.id));

        const detailsCopy = textNode('button', 'library-details-copy', 'Copy link'); detailsCopy.type = 'button';
        detailsCopy.addEventListener('click', () => copyResourceUrl(link.url, detailsCopy, 'Copy link'));

        const where = [categoryLabels[state.category] || state.category, periodName(state.semester), subjectTitle].filter(Boolean);
        const rows = [
            ['Name', link.label || 'Resource'], ['Subject', subjectTitle || '—'], ['Location', where.join(' › ')],
            ['Opens on', hostOf(link.url) || '—'], ['Batch', link.batch ? 'Batch ' + link.batch : 'Not recorded'],
            ['Added by', link.addedBy ? link.addedBy + (ROLE_NAMES[link.addedRole] ? ' · ' + ROLE_NAMES[link.addedRole] : '') : 'Not recorded'],
            ['Added on', added ? formatDay(added) + ' (' + howLongAgo(added) + ')' : 'Not recorded'],
            ['Students said', up || down ? up + ' helpful · ' + down + ' not helpful' : 'No votes yet'],
            ['Opened', opens + (opens === 1 ? ' time' : ' times')]
        ];
        const list = textNode('dl', 'library-details-list', '');
        list.append(...rows.map(makeDetailsRow));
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

    function buildResourceItem(link, subjectTitle = '') {
        const { item, anchor, tools, feedback, note, thumbs, pinButton, copyButton, infoButton, reportButton } = createResourceItem(link, {
            isNew: isNewLink(link),
            pinned: pinnedIds.has(Number(link.id))
        });
        anchor.addEventListener('click', () => trackOpen(link.id));
        if (!link.id) { tools.remove(); return item; }

        const ratingId = Number(link.id);
        const paintVotes = () => {
            for (const [value, button] of thumbs) {
                const selected = myRatings.get(ratingId) === (value === 'true');
                const count = Math.max(0, Number(value === 'true' ? link.up : link.down) || 0);
                setResourceAction(button, value === 'true' ? 'like' : 'dislike', (selected ? (value === 'true' ? 'Remove like' : 'Remove dislike') : (value === 'true' ? 'Like' : 'Dislike')), count);
                button.setAttribute('aria-pressed', String(selected));
                button.disabled = !votingReady || pendingRatings.has(ratingId);
            }
        };
        paintVotes();
        for (const [value, button] of thumbs) {
            button.addEventListener('click', async () => {
                if (!votingReady || pendingRatings.has(ratingId)) return;
                const desired = value === 'true';
                const remove = myRatings.get(ratingId) === desired;
                const hadFocus = document.activeElement === button;
                pendingRatings.add(ratingId);
                paintVotes();
                try {
                    const response = await fetch('/api/resource-rating', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(remove ? { resourceId: link.id, remove: true } : { resourceId: link.id, helpful: desired }) });
                    if (!response.ok) throw new Error('Feedback could not be saved.');
                    const rating = await response.json();
                    if (rating.myRating === null) myRatings.delete(ratingId);
                    else if (typeof rating.myRating === 'boolean') myRatings.set(ratingId, rating.myRating);
                    else throw new Error('Feedback state could not be confirmed.');
                    link.up = Math.max(0, Number(rating.helpful) || 0);
                    link.down = Math.max(0, Number(rating.notHelpful) || 0);
                    feedback.classList.remove('has-message');
                    note.textContent = remove ? 'Rating removed' : 'Rating saved';
                    // Save the private state with the existing user-specific session cache.
                    try { sessionStorage.setItem(cacheKey, JSON.stringify({ database: portalData, pinnedIds: [...pinnedIds], lastVisitAt: lastVisitAt ? new Date(lastVisitAt).toISOString() : null, myRatings: Object.fromEntries(myRatings) })); } catch {}
                } catch (error) { feedback.classList.add('has-message'); note.textContent = error.message; } finally {
                    pendingRatings.delete(ratingId);
                    paintVotes();
                    if (!document.contains(button)) renderResources();
                    else if (hadFocus) button.focus();
                }
            });
        }
        const showPin = () => {
            const pinned = pinnedIds.has(Number(link.id));
            pinButton.className = 'resource-pin' + (pinned ? ' is-pinned' : '');
            setResourceAction(pinButton, 'pin', pinned ? 'Unpin' : 'Pin');
            pinButton.setAttribute('aria-pressed', String(pinned));
        };
        showPin();
        pinButton.addEventListener('click', async () => {
            const shouldPin = !pinnedIds.has(Number(link.id)), hadFocus = document.activeElement === pinButton;
            pinButton.disabled = true;
            try {
                const response = await fetch('/api/student-pins', { method: shouldPin ? 'POST' : 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ resourceId: link.id }) });
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Pin update failed.');
                if (shouldPin) pinnedIds.add(Number(link.id)); else pinnedIds.delete(Number(link.id));
                showPin(); renderShelf();
            } catch (error) { setResourceAction(pinButton, 'pin', error.message); } finally {
                pinButton.disabled = false;
                if (hadFocus && document.contains(pinButton)) pinButton.focus();
            }
        });
        reportButton.addEventListener('click', async () => {
            const hadFocus = document.activeElement === reportButton; reportButton.disabled = true;
            try {
                const response = await fetch('/api/resource-report', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ resourceId: link.id }) });
                if (!response.ok) throw new Error('The report could not be sent.');
                setResourceAction(reportButton, 'check', 'Reported, thank you');
                if (hadFocus && document.contains(infoButton)) infoButton.focus();
            } catch (error) {
                setResourceAction(reportButton, 'report', error.message); reportButton.disabled = false;
                if (hadFocus && document.contains(reportButton)) reportButton.focus();
            }
        });
        copyButton.addEventListener('click', () => copyResourceUrl(link.url, copyButton, 'Copy'));
        infoButton.addEventListener('click', () => openDetails(link, subjectTitle, infoButton));
        tools.addEventListener('keydown', event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            const buttons = [...tools.querySelectorAll('button:not(:disabled)')], idx = buttons.indexOf(document.activeElement);
            if (idx === -1) return;
            const nextIdx = idx + (event.key === 'ArrowRight' ? 1 : -1);
            if (nextIdx >= 0 && nextIdx < buttons.length) { event.preventDefault(); buttons[nextIdx].focus(); }
        });
        return item;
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
            grid.append(buildSubjectCard(subject, link => buildResourceItem(link, subject.title || ''), { category: state.category }));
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
        const isNumSem = isSemesterCode(state.semester);
        const yearNum = isNumSem ? Math.ceil(semesterFromCode(state.semester) / periodsPerYear) : null;
        const yearSubjects = yearNum ? (catBucket['year:' + yearNum] || []) : [];
        const progSubjects = (isNumSem || state.semester === '0') ? (catBucket['programme'] || []) : [];
        const combinedSubjects = [...subjects, ...yearSubjects, ...progSubjects];

        renderStartHere(); renderShelf(); renderNews(); renderTypeFilters(combinedSubjects);
        const matchingSemester = arrange(subjects.filter(subject => subjectMatches(subject, query)));
        const matchingYear = arrange(yearSubjects.filter(subject => subjectMatches(subject, query)));
        const matchingProg = arrange(progSubjects.filter(subject => subjectMatches(subject, query)));
        const matchingCount = matchingSemester.length + matchingYear.length + matchingProg.length;

        results.replaceChildren(textNode('h2', 'subject-list-title', periodName(state.semester) + ' subjects'));
        if (!combinedSubjects.length) {
            const msg = state.category === 'timetable' ? 'Your timetable has not been added yet.'
                : state.category === 'degreeHandbook' ? 'Your degree handbook has not been added yet.'
                : state.semester === '0' ? 'No common resources have been added yet.'
                : 'No resources have been added for this ' + (state.semester === '9' ? 'period' : termLabel.toLowerCase()) + ' yet.';
            results.append(buildLibraryEmpty(msg, state.category === 'timetable' ? 'No timetable yet' : 'No resources yet', state.category === 'timetable' ? 'calendar-clock' : 'folder-open'));
        } else if (!matchingCount) {
            results.append(buildLibraryEmpty('No subjects match your search. Try another word.', 'No matching subjects', 'search'));
        } else {
            if (matchingSemester.length) results.append(buildSubjectGrid(matchingSemester));
            if (matchingYear.length) results.append(textNode('h2', 'subject-list-title', 'This year (Year ' + yearNum + ')'), buildSubjectGrid(matchingYear));
            if (matchingProg.length) results.append(textNode('h2', 'subject-list-title', 'Whole degree programme'), buildSubjectGrid(matchingProg));
        }
        const elsewhere = elsewhereLine(query);
        if (elsewhere) results.append(elsewhere);
        resultCount.textContent = matchingCount + (matchingCount === 1 ? ' subject' : ' subjects');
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
        if (semester === '0' || semester === '9' || isSemesterCode(semester)) state.semester = semester;
        renderSelection(false);
    });

    function applyAnswer(answer) {
        myRatings.clear();
        for (const [id, value] of Object.entries(answer.myRatings || {})) {
            if (typeof value === 'boolean') myRatings.set(Number(id), value);
        }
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
            votingReady = true;
            if (loaded && text === shownText) { renderResources(); return; }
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
