// Learning library (/account/learn). The page is a frame (menu, semester tabs, search box); the subjects and the pin state come from
// GET /api/student/library. A copy of the last answer is kept in sessionStorage so moving between tabs is instant; the fresh answer
// replaces it a moment later. Everything the data holds is written with textContent (never as markup).
(function () {
    const root = document.getElementById('library');
    if (!root) return;
    const cacheKey = root.dataset.cacheKey || 'uovt-library-v4';
    const searchInput = document.getElementById('resourceSearch');
    const resultCount = document.getElementById('resourceCount');
    const results = document.getElementById('resourceResults');
    const state = { category: root.dataset.category, semester: root.dataset.semester };
    const pinnedIds = new Set();
    const semesterLinks = [...document.querySelectorAll('a[data-semester]')]; // links only: the library frame and the menu list carry data-semester too
    // The menu (portal-menu.js) may be drawn or redrawn at any time, so the category links are read again whenever they are needed.
    let categoryLinks = [];
    let categoryLabels = {};
    let allowedCategories = new Set();
    function readMenu() {
        categoryLinks = [...document.querySelectorAll('[data-category]')];
        categoryLabels = Object.fromEntries(categoryLinks.map(link => [link.dataset.category, link.dataset.label || link.dataset.category]));
        allowedCategories = new Set(Object.keys(categoryLabels));
        if (allowedCategories.size && !allowedCategories.has(state.category)) state.category = categoryLinks[0].dataset.category;
    }
    let portalData = {};
    let loaded = false;
    let shownText = '';

    // Signing out (here or in another tab) clears every 'uovt-' key and goes to sign-in: app-runtime.js does that on every page.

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

    function resourceButtonStyle(type) {
        return ({
            yt: 'btn-yt',
            telegram: 'btn-telegram',
            drive: 'btn-drive',
            whatsapp: 'btn-whatsapp'
        })[type] || 'btn-default';
    }

    function isSafeResourceUrl(value) {
        try {
            return new URL(value).protocol === 'https:';
        } catch {
            return false;
        }
    }

    function renderResources() {
        if (!loaded) {
            showMessage('Loading the library…');
            resultCount.textContent = '';
            return;
        }
        const query = searchInput.value.trim().toLocaleLowerCase();
        const subjects = portalData[state.category]?.[state.semester] || [];
        const matchingSubjects = subjects.filter(subject =>
            [subject.title, ...(subject.links || []).map(link => link.label)]
                .join(' ')
                .toLocaleLowerCase()
                .includes(query)
        );
        const title = document.createElement('h2');
        title.className = 'subject-list-title';
        title.textContent = 'Semester ' + state.semester + ' subjects';
        results.replaceChildren(title);

        if (!subjects.length) {
            const empty = document.createElement('div');
            empty.className = 'empty-state library-empty-state';
            empty.textContent = 'No resources have been added for this semester yet.';
            results.append(empty);
        } else if (!matchingSubjects.length) {
            const empty = document.createElement('div');
            empty.className = 'empty-state library-empty-state';
            empty.textContent = 'No subjects match your search. Try another word.';
            results.append(empty);
        } else {
            const grid = document.createElement('section');
            grid.className = 'subject-grid';
            grid.setAttribute('aria-label', 'Learning resources');
            for (const subject of matchingSubjects) {
                const card = document.createElement('article');
                card.className = 'subject-card';
                const heading = document.createElement('h3');
                heading.textContent = subject.title || 'Untitled subject';
                card.append(heading);
                const links = document.createElement('div');
                links.className = 'btn-group';
                for (const link of subject.links || []) {
                    if (!isSafeResourceUrl(link.url)) continue;
                    const anchor = document.createElement('a');
                    anchor.href = link.url;
                    anchor.target = '_blank';
                    anchor.rel = 'noopener noreferrer';
                    anchor.className = 'btn ' + resourceButtonStyle(link.type);
                    anchor.textContent = link.label || 'Open resource';
                    anchor.addEventListener('click', () => {
                        fetch('/api/resource-click', {
                            method: 'POST',
                            credentials: 'same-origin',
                            keepalive: true,
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ resourceId: link.id })
                        }).catch(() => {});
                    });
                    links.append(anchor);
                    if (link.id) {
                        const pinButton = document.createElement('button');
                        pinButton.type = 'button';
                        pinButton.className = 'resource-pin' + (pinnedIds.has(Number(link.id)) ? ' is-pinned' : '');
                        pinButton.textContent = pinnedIds.has(Number(link.id)) ? '★ Pinned' : '☆ Pin';
                        pinButton.setAttribute('aria-pressed', String(pinnedIds.has(Number(link.id))));
                        pinButton.addEventListener('click', async () => {
                            const shouldPin = !pinnedIds.has(Number(link.id));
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
                                pinButton.classList.toggle('is-pinned', shouldPin);
                                pinButton.textContent = shouldPin ? '★ Pinned' : '☆ Pin';
                                pinButton.setAttribute('aria-pressed', String(shouldPin));
                            } catch (error) {
                                pinButton.title = error.message;
                            } finally {
                                pinButton.disabled = false;
                            }
                        });
                        links.append(pinButton);
                        const feedback = document.createElement('span');
                        feedback.className = 'resource-feedback';
                        feedback.innerHTML = '<button type="button" data-helpful="true" aria-label="Mark helpful">👍</button><button type="button" data-helpful="false" aria-label="Mark not helpful">👎</button><small>Helpful?</small>';
                        feedback.querySelectorAll('button').forEach(button => button.addEventListener('click', async () => {
                            button.disabled = true;
                            try {
                                const response = await fetch('/api/resource-rating', {
                                    method: 'POST', credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                                    body: JSON.stringify({ resourceId: link.id, helpful: button.dataset.helpful })
                                });
                                if (!response.ok) throw new Error('Feedback could not be saved.');
                                feedback.classList.add('is-saved');
                                feedback.querySelector('small').textContent = 'Thanks for your feedback';
                            } catch (error) {
                                feedback.querySelector('small').textContent = error.message;
                            } finally {
                                feedback.querySelectorAll('button').forEach(item => item.disabled = false);
                            }
                        }));
                        card.append(feedback);
                        // "This link does not work": one tap tells the admin (one report per student and link).
                        const reportButton = document.createElement('button');
                        reportButton.type = 'button';
                        reportButton.className = 'resource-pin';
                        reportButton.textContent = '⚠ Report broken link';
                        reportButton.addEventListener('click', async () => {
                            reportButton.disabled = true;
                            try {
                                const response = await fetch('/api/resource-report', {
                                    method: 'POST', credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                                    body: JSON.stringify({ resourceId: link.id })
                                });
                                if (!response.ok) throw new Error('The report could not be sent.');
                                reportButton.textContent = '✓ Reported, thank you';
                            } catch (error) {
                                reportButton.textContent = error.message;
                                reportButton.disabled = false;
                            }
                        });
                        links.append(reportButton);
                    }
                }
                card.append(links);
                grid.append(card);
            }
            results.append(grid);
        }

        resultCount.textContent = matchingSubjects.length
            + (matchingSubjects.length === 1 ? ' subject' : ' subjects');
    }

    function renderSelection(updateUrl = true) {
        readMenu();
        renderHeading();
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
            if (selected) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
            link.href = '/account/learn?class=' + encodeURIComponent(state.category) + '&semNumber=' + link.dataset.semester;
        });
        renderResources();
        if (updateUrl) {
            const url = new URL(window.location.href);
            url.searchParams.set('class', state.category);
            url.searchParams.set('semNumber', state.semester);
            window.history.pushState({ ...state }, '', url);
        }
    }

    const menuList = document.getElementById('menuCategories');
    if (menuList) menuList.addEventListener('click', event => {
        const link = event.target && event.target.closest ? event.target.closest('a[data-category]') : null;
        if (!link) return;
        event.preventDefault();
        state.category = link.dataset.category;
        renderSelection();
    });
    window.addEventListener('uovt-menu-ready', () => renderSelection(false));
    semesterLinks.forEach(link => link.addEventListener('click', event => {
        event.preventDefault();
        state.semester = link.dataset.semester;
        renderSelection();
    }));
    searchInput.addEventListener('input', renderResources);
    window.addEventListener('popstate', () => {
        const url = new URL(window.location.href);
        const category = url.searchParams.get('class');
        const semester = url.searchParams.get('semNumber');
        if (allowedCategories.has(category)) state.category = category;
        if (/^[1-8]$/.test(semester || '')) state.semester = semester;
        renderSelection(false);
    });

    function applyAnswer(answer) {
        portalData = answer.database && typeof answer.database === 'object' ? answer.database : {};
        pinnedIds.clear();
        for (const id of Array.isArray(answer.pinnedIds) ? answer.pinnedIds : []) pinnedIds.add(Number(id));
        loaded = true;
    }

    try {
        const kept = sessionStorage.getItem(cacheKey);
        if (kept) { shownText = kept; applyAnswer(JSON.parse(kept)); }
    } catch (error) {
        console.error('Learning library cache unavailable:', error);
    }
    renderSelection(false);
    if (window.uovtScroll) window.uovtScroll.restore();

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
            renderResources();
            if (window.uovtScroll) window.uovtScroll.restore();
        })
        .catch(error => {
            console.error('Learning library could not be loaded:', error);
            if (!loaded) showMessage('The library could not be loaded. Please reload the page.');
        });
})();
