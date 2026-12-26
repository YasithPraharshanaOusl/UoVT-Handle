// Student dashboard (/account). The page is a frame; the numbers come from GET /api/student/dashboard. A copy of the last answer is kept
// in sessionStorage so the page shows at once, and the fresh answer replaces it a moment later. Everything the data holds is
// written with textContent (never as markup). The menu, Pin Board and notices are drawn by portal-menu.js.
(function () {
    const root = document.getElementById('dashboard');
    if (!root) return;
    const cacheKey = root.dataset.cacheKey || 'ullms-dashboard-v1';
    const nodes = ['dashName', 'dashSubtitle', 'dashProfile', 'dashStats', 'dashLibraryTitle', 'dashCategories', 'dashBars']
        .reduce((all, id) => { all[id] = document.getElementById(id); return all; }, {});
    if (Object.values(nodes).some(node => !node)) return;
    // S-13: a switch above the bars shows only the semesters that hold material. It is optional (the page works without it), and the choice is
    // kept for this visit (sessionStorage, under an "ullms-" key, so signing out removes it; student pages keep nothing on the device after sign-out). The bars keep the scale of the whole list, so switching does not make a bar grow.
    const barsSwitch = document.getElementById('dashBarsOnly');
    const BARS_KEY = 'ullms-dash-bars-only';
    // S-10: "Continue where you left off", the last three resources this student opened (the panel stays hidden until there is one).
    const recentPanel = document.getElementById('dashRecentPanel');
    const recentList = document.getElementById('dashRecent');
    // What's new: the newest links added in the last 30 days, at most six (the panel stays hidden until there is one).
    const newPanel = document.getElementById('dashNewPanel');
    const newList = document.getElementById('dashNew');
    const newMore = document.getElementById('dashNewMore');
    let lastAnswer = null;
    let shownText = '';

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }
    const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');

    // options.meter: a 0-100 number draws a thin progress bar under the value; options.hintHref turns the hint into a link.
    function statCard(label, value, hint, options) {
        const opts = options || {};
        const card = make('div', opts.meter === undefined ? 'dash-stat' : 'dash-stat dash-stat-meter');
        card.append(make('span', 'dash-stat-label', label), make('strong', 'dash-stat-value', String(value)));
        if (opts.meter !== undefined) {
            const fill = make('span', 'dash-meter-fill');
            fill.style.width = Math.max(0, Math.min(100, Number(opts.meter) || 0)) + '%';
            const track = make('span', 'dash-meter');
            track.setAttribute('aria-hidden', 'true');
            track.append(fill);
            card.append(track);
        }
        if (hint) {
            const note = make('small', '', opts.hintHref ? '' : hint);
            if (opts.hintHref) {
                const link = make('a', '', hint);
                link.href = opts.hintHref;
                note.append(link);
            }
            card.append(note);
        }
        return card;
    }

    // Code 9 stays Pre-academic; periods 9-24 use storage codes 10-25. The period name comes with the answer.
    let termLabel = 'Semester';
    const shortTerm = () => (termLabel === 'Semester' ? 'Sem' : termLabel);
    const periodName = value => {
        const code = Number(value);
        return code === 9 ? 'Pre-academic' : code === 0 ? 'Common'
            : termLabel + ' ' + (code >= 10 ? code - 1 : code);
    };
    function render(data) {
        const stats = data.stats || {};
        termLabel = String(data.termLabel || 'Semester');
        const semester = String(data.semester || '1');
        nodes.dashName.textContent = 'Hi, ' + data.name + '!';
        // The first letter of the name, shown inside the "My account" button.
        const accountLink = typeof document.querySelector === 'function' ? document.querySelector('.public-account-link') : null;
        if (accountLink?.dataset && data.name) accountLink.dataset.initial = String(data.name).slice(0, 1).toUpperCase();
        nodes.dashSubtitle.textContent = periodName(semester) + ' · ' + data.department + (data.university ? ' · ' + data.university : '');

        const avatar = make('div', 'dash-profile-avatar', String(data.name || '?').slice(0, 1).toUpperCase());
        const info = make('div');
        const settingsLink = make('a', '', 'Manage profile and security →');
        settingsLink.href = '/account/settings';
        info.append(make('p', 'dash-profile-label', 'Your profile'), make('h2', '', data.name), make('p', '', data.university || 'University not selected'),
            make('p', '', data.faculty + (data.faculty && data.department ? ' · ' : '') + data.department), settingsLink);
        nodes.dashProfile.replaceChildren(avatar, info);

        nodes.dashStats.replaceChildren(
            statCard('Member for', plural(stats.memberDays || 0, 'day'), stats.memberSince ? 'Since ' + stats.memberSince : ''),
            statCard('Total sign-ins', stats.loginCount || 0, stats.lastLogin ? 'Last time: ' + stats.lastLogin : 'This is your first visit'),
            statCard(periodName(semester) + ' subjects', stats.subjectsThisSemester || 0, (stats.linksThisSemester || 0) + ' study links for you'),
            statCard('Profile complete', (stats.profilePercent || 0) + '%', (stats.profilePercent || 0) < 100 ? 'Add the missing details in settings' : 'All details filled in',
                { meter: stats.profilePercent || 0, hintHref: (stats.profilePercent || 0) < 100 ? '/account/settings' : '' })
        );

        nodes.dashLibraryTitle.textContent = 'Your ' + periodName(semester).toLowerCase() + ' library';
        // Sections with material come first; an empty one stays in the list (the menu shows it too) but is dimmed and says so.
        const isEmpty = item => !item.subjects && !item.links;
        const categories = (data.categories || []).slice().sort((a, b) => Number(isEmpty(a)) - Number(isEmpty(b)));
        nodes.dashCategories.replaceChildren(...categories.map(item => {
            const link = make('a', isEmpty(item) ? 'dash-category is-empty' : 'dash-category');
            link.href = '/account/learn?class=' + encodeURIComponent(item.slug) + '&semNumber=' + encodeURIComponent(semester);
            const icon = make('span', 'dash-category-icon');
            if (globalThis.ULLMSCategoryIcons) icon.append(globalThis.ULLMSCategoryIcons.createCategoryIcon(item, {size:22})); else icon.textContent = item.icon;
            icon.setAttribute('aria-hidden', 'true');
            const text = make('span', 'dash-category-text');
            text.append(make('strong', '', item.label), make('small', '', isEmpty(item) ? 'Nothing added yet' : plural(item.subjects, 'subject') + ' · ' + plural(item.links, 'link')));
            link.append(icon, text);
            return link;
        }));

        lastAnswer = data;
        drawQuickBar(semester);
        drawBars();
        drawRecent(data.recent);
        drawNew(data.whatsNew, semester);
    }

    function drawQuickBar(semester) {
        if (typeof root.querySelector !== 'function') return;
        let bar = document.getElementById('dashQuickBar');
        if (!bar) {
            const hero = root.querySelector('.account-hero');
            if (!hero || typeof hero.append !== 'function') return;
            bar = make('nav', 'dash-quick-bar');
            bar.id = 'dashQuickBar';
            bar.setAttribute('aria-label', 'Quick actions');
            hero.append(bar);
        }
        const openLib = make('a', 'dash-quick-btn is-primary', 'Open ' + periodName(semester).toLowerCase() + ' library →');
        openLib.href = '/account/learn?semNumber=' + encodeURIComponent(semester);
        const searchBtn = make('button', 'dash-quick-btn', 'Search subjects');
        searchBtn.type = 'button';
        searchBtn.addEventListener('click', () => {
            const input = document.getElementById('dashSearch');
            if (input) { input.focus(); if (typeof input.scrollIntoView === 'function') input.scrollIntoView({ block: 'center' }); }
        });
        const settingsBtn = make('a', 'dash-quick-btn', 'Profile & settings');
        settingsBtn.href = '/account/settings';
        let focusOn = false;
        try { focusOn = sessionStorage.getItem('ullms-focus-mode') === '1'; } catch (error) { /* storage blocked */ }
        const tvBtn = make('button', 'dash-quick-btn', focusOn ? 'Exit TV view' : 'TV / Focus view');
        tvBtn.type = 'button';
        tvBtn.setAttribute('aria-pressed', String(focusOn));
        tvBtn.addEventListener('click', () => {
            if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('ullms-focus-toggle'));
        });
        if (typeof window.addEventListener === 'function') {
            window.addEventListener('ullms-focus-change', event => {
                const active = !!(event && event.detail && event.detail.focusMode);
                tvBtn.setAttribute('aria-pressed', String(active));
                tvBtn.textContent = active ? 'Exit TV view' : 'TV / Focus view';
            });
        }
        const keysBtn = make('button', 'dash-quick-btn dash-quick-keys', '? Shortcuts');
        keysBtn.type = 'button';
        keysBtn.addEventListener('click', () => {
            if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('ullms-open-shortcuts', { detail: { trigger: keysBtn } }));
        });
        bar.replaceChildren(openLib, searchBtn, settingsBtn, tvBtn, keysBtn);
    }

    function ago(iso) {
        const time = Date.parse(iso || '');
        if (!Number.isFinite(time)) return '';
        const seconds = Math.round((time - Date.now()) / 1000);
        const steps = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
        try {
            const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
            for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
            return 'just now';
        } catch (error) {
            return '';
        }
    }

    function drawRecent(items) {
        if (!recentPanel || !recentList) return;
        const rows = (Array.isArray(items) ? items : []).filter(item => /^https:\/\//.test(String(item.url || ''))).slice(0, 3);
        recentPanel.hidden = rows.length === 0;
        recentList.replaceChildren(...rows.map(item => {
            const entry = make('li');
            const link = make('a', 'dash-recent-item');
            link.href = item.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            const icon = make('span', 'dash-recent-icon');
            if (globalThis.ULLMSCategoryIcons) icon.append(globalThis.ULLMSCategoryIcons.createCategoryIcon(item, {size:20})); else icon.textContent = item.icon || '★';
            icon.setAttribute('aria-hidden', 'true');
            const words = make('span', 'dash-recent-text');
            const when = ago(item.openedAt);
            words.append(make('strong', '', item.label), make('small', '', [item.subject, item.category, when ? 'opened ' + when : ''].filter(Boolean).join(' · ')));
            link.append(icon, words);
            // Opening it again counts as a new open, so it moves to the top the next time (the same call the library makes).
            link.addEventListener('click', () => {
                fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: item.resourceId }) }).catch(() => {});
            });
            entry.append(link);
            return entry;
        }));
    }

    // "added today", "added 3 days ago": whole days are enough for a link that is at most a month old.
    function addedAgo(iso) {
        const time = Date.parse(iso || '');
        if (!Number.isFinite(time)) return '';
        const days = Math.max(0, Math.floor((Date.now() - time) / 86400000));
        if (days < 1) return 'added today';
        if (days === 1) return 'added yesterday';
        if (days < 31) return 'added ' + days + ' days ago';
        const months = Math.floor(days / 30);
        return 'added ' + months + (months === 1 ? ' month ago' : ' months ago');
    }

    function drawNew(items, semester) {
        if (!newPanel || !newList) return;
        const rows = (Array.isArray(items) ? items : []).filter(item => /^https:\/\//.test(String(item.url || ''))).slice(0, 6);
        newPanel.hidden = rows.length === 0;
        if (newMore) newMore.href = '/account/learn?semNumber=' + encodeURIComponent(semester);
        newList.replaceChildren(...rows.map(item => {
            const entry = make('li');
            const link = make('a', 'dash-recent-item');
            link.href = item.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            const icon = make('span', 'dash-recent-icon');
            if (globalThis.ULLMSCategoryIcons) icon.append(globalThis.ULLMSCategoryIcons.createCategoryIcon(item, {size:20})); else icon.textContent = item.icon || '★';
            icon.setAttribute('aria-hidden', 'true');
            const words = make('span', 'dash-recent-text');
            words.append(make('strong', '', item.label), make('small', '', [item.subject, item.category, addedAgo(item.addedAt)].filter(Boolean).join(' · ')));
            link.append(icon, words);
            // Opening it counts like any open in the library (the same call), so it also shows under "Continue where you left off".
            link.addEventListener('click', () => {
                fetch('/api/resource-click', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceId: item.resourceId }) }).catch(() => {});
            });
            entry.append(link);
            return entry;
        }));
    }

    function drawBars() {
        const data = lastAnswer;
        if (!data) return;
        termLabel = String(data.termLabel || 'Semester');
        const semester = String(data.semester || '1');
        const bySemester = Array.isArray(data.bySemester) ? data.bySemester : [];
        const most = Math.max(1, ...bySemester.map(item => item.subjects));
        const onlyFilled = !!(barsSwitch && barsSwitch.checked);
        const rows = onlyFilled ? bySemester.filter(item => item.subjects > 0) : bySemester;
        if (!rows.length) {
            nodes.dashBars.replaceChildren(make('li', 'dash-bars-empty', 'No material has been added for any ' + termLabel.toLowerCase() + ' yet.'));
            return;
        }
        nodes.dashBars.replaceChildren(...rows.map(item => {
            const row = make('li', [String(item.semester) === semester ? 'is-current' : '', item.subjects ? '' : 'is-zero'].filter(Boolean).join(' '));
            const fill = make('span', 'dash-bar-fill');
            fill.style.width = Math.round((item.subjects / most) * 100) + '%';
            const track = make('span', 'dash-bar-track');
            track.append(fill);
            const barLabel = make('a', 'dash-bar-label', Number(item.semester) === 9 ? 'Pre-acd'
                : shortTerm() + ' ' + (Number(item.semester) >= 10 ? Number(item.semester) - 1 : item.semester));
            barLabel.href = '/account/learn?semNumber=' + encodeURIComponent(item.semester);
            row.append(barLabel, track, make('span', 'dash-bar-value', String(item.subjects)));
            return row;
        }));
    }

    if (barsSwitch) {
        try { barsSwitch.checked = sessionStorage.getItem(BARS_KEY) === '1'; } catch (error) { /* storage blocked: the switch starts off */ }
        barsSwitch.addEventListener('change', () => {
            try { sessionStorage.setItem(BARS_KEY, barsSwitch.checked ? '1' : '0'); } catch (error) { /* storage blocked: the choice lasts until the page is left */ }
            drawBars();
        });
    }

    try {
        const kept = sessionStorage.getItem(cacheKey);
        if (kept) { shownText = kept; render(JSON.parse(kept)); if (window.ullmsScroll) window.ullmsScroll.restore(); }
    } catch (error) {
        console.error('Dashboard cache unavailable:', error);
    }

    fetch('/api/student/dashboard', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(response => {
            if (response.status === 401) { window.location.assign('/account/login'); return null; }
            if (response.status === 403) { window.location.assign('/account/complete-profile'); return null; }
            if (!response.ok) throw new Error('The dashboard answered ' + response.status);
            return response.json();
        })
        .then(answer => {
            if (!answer) return;
            const text = JSON.stringify(answer);
            if (text === shownText) return;
            shownText = text;
            render(answer);
            if (window.ullmsScroll) window.ullmsScroll.restore();
            try { sessionStorage.setItem(cacheKey, text); } catch (error) { /* storage blocked: the page still works */ }
        })
        .catch(error => console.error('The dashboard could not be loaded:', error));
})();
