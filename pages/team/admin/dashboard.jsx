import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();

        // Alerts live in the bell at the top; this page only needs the three numbers of "Today".
        const [capacity, unreadCount, locked] = await Promise.all([
            store.getUserCapacity(),
            store.countUnreadNotifications('admin'),
            store.getAdminUsers({ scope: 'locked', paged: true, pageSize: 1 })
        ]);
        const lockedCount = typeof locked.total === 'number' ? locked.total : 0;
        const accountsLine = capacity.effectiveLimit ? `${capacity.total} of ${capacity.effectiveLimit}` : String(capacity.total);
        const allClear = lockedCount === 0 && unreadCount === 0;
        const todaySection = `
        <section class="admin-today" aria-labelledby="adminTodayHeading">
            <h2 id="adminTodayHeading">Today</h2>
            <p class="admin-today-note">${allClear ? 'No locked accounts or unread alerts.' : 'These items are waiting for your review.'}</p>
            <div class="admin-today-grid">
                <a class="admin-today-item${lockedCount ? ' needs-you' : ''}" href="/team/admin/users?scope=locked"><strong>${lockedCount}</strong><span>Locked account${lockedCount === 1 ? '' : 's'}</span></a>
                <a class="admin-today-item${unreadCount ? ' needs-you' : ''}" href="#" data-open-bell><strong>${unreadCount}</strong><span>New alert${unreadCount === 1 ? '' : 's'}</span></a>
                <a class="admin-today-item" href="/team/admin/student-settings"><strong>${escapeHtml(accountsLine)}</strong><span>Student accounts${capacity.effectiveLimit ? ' used' : ''}</span></a>
            </div>
            <div class="admin-today-actions" aria-label="Quick actions">
                <a class="admin-button" href="/team/admin/submit">Add resource</a>
                <a class="admin-secondary-button" href="/team/admin/announcements">Post announcement</a>
                <a class="admin-secondary-button" href="/team/admin/translation-review">Review translations</a>
                <a class="admin-secondary-button" href="/team/translator/admin">Translator workspace</a>
            </div>
        </section>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Overview')}
</head>
<body>
    ${adminTopbar('dashboard')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-dashboard-container">
        <header class="admin-dashboard-heading">
            <div>
                <h1>Overview</h1>
                <p class="p1-dashboard-greeting">Administrator · ULLMS</p>
                <p>Choose a queue to review requests or open Team Chat.</p>
            </div>
            <div class="admin-live-status"><span class="admin-live-dot"></span><span id="refreshStatus" aria-live="polite">Loading live statistics…</span><button class="admin-secondary-button" id="refreshDashboard" type="button">Refresh</button></div>
        </header>
        <div id="dashboardError" class="admin-alert" role="alert" hidden></div>
        <section class="admin-stat-grid admin-action-row" aria-label="Items needing action">
            <a class="admin-stat-card admin-stat-card-link" href="/team/admin/campus-requests"><span>Campus verification</span><strong id="pendingOrganizationUsers">—</strong><small>Student accounts awaiting campus approval</small></a>
            <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-requests"><span>Access requests waiting</span><strong id="pendingRepresentativeRequests">—</strong><small>Review representative approvals</small></a>
            <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-submissions"><span>Videos awaiting review</span><strong id="pendingRepresentativeVideos">—</strong><small>Review and publish lecture videos</small></a>
            <a class="admin-stat-card admin-stat-card-link" href="/team/admin/chat"><span>Team Chat</span><strong id="unreadRepresentativeMessages">—</strong><small>Open the shared team conversation</small></a>
        </section>
        ${todaySection}
        <p class="p1-coverage-warning" id="missingEssentialsLine" role="status" hidden></p>
        <details class="admin-fold">
            <summary>Student &amp; representative totals <small>Registered, active, recent sign-ups &amp; approved representatives</small></summary>
            <section class="admin-stat-grid" aria-label="Student account totals">
                <article class="admin-stat-card"><span>Total students</span><strong id="totalUsers">—</strong><small>Registered accounts</small></article>
                <article class="admin-stat-card"><span>Home university students</span><strong id="homeUsers">—</strong><small>The home university</small></article>
                <article class="admin-stat-card"><span>Other universities</span><strong id="otherUsers">—</strong><small>Registered outside the home university</small></article>
                <article class="admin-stat-card"><span>Active accounts</span><strong id="activeUsers">—</strong><small id="disabledSummary">Disabled: —</small></article>
                <article class="admin-stat-card"><span>Joined in 7 days</span><strong id="newUsersWeek">—</strong><small>New student accounts</small></article>
                <article class="admin-stat-card"><span>Joined in 30 days</span><strong id="newUsersMonth">—</strong><small>New student accounts</small></article>
                <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-requests"><span>Approved representatives</span><strong id="approvedRepresentatives">—</strong><small>Review representative access</small></a>
            </section>
        </details>
        <details class="admin-fold">
            <summary>Charts &amp; popular resources <small>Universities, sign-ups, faculties, departments &amp; top clicks</small></summary>
            <div class="p3-controls"><label for="analyticsRange">Activity period</label><select id="analyticsRange"><option value="7">Last 7 days</option><option selected value="30">Last 30 days</option><option value="90">Last 90 days</option></select><span id="activitySummary" role="status">Loading activity…</span></div>
            <section class="admin-dashboard-grid">
                <article class="admin-chart-card">
                    <div class="admin-card-heading"><div><h2>Students by university</h2><p>Share of all registered accounts</p></div></div>
                    <div class="admin-donut-layout">
                        <div class="admin-donut" id="universityDonut" role="img" aria-label="Student distribution by university"><span id="universityTotal">—</span></div>
                        <ul class="admin-chart-legend" id="universityLegend"></ul>
                    </div>
                </article>
                <article class="admin-chart-card">
                    <div class="admin-card-heading"><div><h2>New signups</h2><p id="signupPeriod">Daily totals</p></div></div>
                    <div class="admin-registration-chart" id="registrationChart" role="img" aria-label="Daily student signups"></div>
                </article>
                <article class="admin-chart-card">
                    <div class="admin-card-heading"><div><h2>Largest faculties</h2><p>Student accounts by selected faculty</p></div></div>
                    <div class="admin-bar-chart" id="facultyChart"></div>
                </article>
                <article class="admin-chart-card">
                    <div class="admin-card-heading"><div><h2>Largest departments</h2><p>Student accounts by selected department</p></div></div>
                    <div class="admin-bar-chart" id="departmentChart"></div>
                </article>
                <article class="admin-chart-card admin-chart-card-wide">
                    <div class="admin-card-heading"><div><h2>Popular resources</h2><p id="clickPeriod">Student clicks</p></div></div>
                    <ol class="admin-popular-resources" id="popularResources"><li class="is-empty">Loading usage data…</li></ol>
                </article>
            </section>
        </details>
        <details class="admin-fold">
            <summary>Portal structure <small>Active universities, faculties, departments &amp; learning resources</small></summary>
            <section class="admin-structure-summary" aria-label="Portal structure totals">
                <h2>Portal structure</h2>
                <div><span>Active universities</span><strong id="activeUniversities">—</strong></div>
                <div><span>Active faculties</span><strong id="activeFaculties">—</strong></div>
                <div><span>Active departments</span><strong id="activeDepartments">—</strong></div>
                <div><span>Learning resources</span><strong id="totalResources">—</strong></div>
            </section>
        </details>
    </main>
    <script>
        const numberFormat = new Intl.NumberFormat();
        // First category follows the active palette; secondary categories retain distinct colours and labels.
        const palette = ['var(--t-accent)', '#0f766e', '#7c3aed', '#ea580c', '#0891b2', '#be123c', '#4d7c0f', '#9333ea', '#ca8a04', '#475569', '#0284c7', '#c026d3'];
        const setText = (id, value) => { document.getElementById(id).textContent = numberFormat.format(Number(value) || 0); };
        const setOptionalCount = (id, value) => {
            const count = Number(value);
            document.getElementById(id).textContent = Number.isFinite(count) ? numberFormat.format(count) : '—';
        };
        const svgElement = (name, attributes = {}) => {
            const element = document.createElementNS('http://www.w3.org/2000/svg', name);
            Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
            return element;
        };
        function renderDonut(universities, total) {
            const donut = document.getElementById('universityDonut');
            const legend = document.getElementById('universityLegend');
            const segments = [];
            let current = 0;
            universities.forEach((university, index) => {
                const count = Number(university.user_count) || 0;
                if (!count || !total) return;
                const end = current + count / total * 100;
                segments.push(palette[index % palette.length] + ' ' + current.toFixed(2) + '% ' + end.toFixed(2) + '%');
                current = end;
            });
            donut.style.background = segments.length ? 'conic-gradient(' + segments.join(', ') + ')' : 'var(--t-border)';
            document.getElementById('universityTotal').textContent = numberFormat.format(total);
            donut.setAttribute('aria-label', universities.map(item => item.name + ': ' + item.user_count).join(', ') || 'No student accounts');
            legend.replaceChildren();
            universities.forEach((university, index) => {
                const item = document.createElement('li');
                const swatch = document.createElement('span');
                swatch.className = 'admin-legend-swatch';
                swatch.style.backgroundColor = palette[index % palette.length];
                const label = document.createElement('span');
                label.textContent = university.name + (university.active === false ? ' (inactive)' : '');
                const count = document.createElement('strong');
                count.textContent = numberFormat.format(Number(university.user_count) || 0);
                item.append(swatch, label, count);
                legend.append(item);
            });
            if (!universities.length) legend.innerHTML = '<li>No universities have been added.</li>';
        }
        const TOP_ROWS = 5;
        function renderBars(containerId, rows, labelFor, subFor) {
            const container = document.getElementById(containerId);
            container.replaceChildren();
            const max = Math.max(1, ...rows.map(row => Number(row.user_count) || 0));
            const used = rows.filter(row => Number(row.user_count) > 0);
            let expanded = false;
            const draw = () => {
                container.replaceChildren();
                const shown = expanded ? rows : used.slice(0, TOP_ROWS);
                shown.forEach((row, index) => container.append(barRow(row, index)));
                if (!rows.length) container.textContent = 'No active organization data yet.';
                else if (!used.length) container.textContent = 'No students have chosen one yet.';
                const hidden = rows.length - Math.min(used.length, TOP_ROWS);
                if (hidden > 0 && rows.length > TOP_ROWS || expanded) {
                    const toggle = document.createElement('button');
                    toggle.type = 'button';
                    toggle.className = 'admin-link-button';
                    toggle.textContent = expanded ? 'Show top ' + TOP_ROWS : 'Show all ' + rows.length;
                    toggle.setAttribute('aria-expanded', String(expanded));
                    toggle.addEventListener('click', () => { expanded = !expanded; draw(); });
                    container.append(toggle);
                }
            };
            const barRow = (row, index) => {
                const item = document.createElement('div');
                item.className = 'admin-bar-row';
                const text = document.createElement('div');
                text.className = 'admin-bar-label';
                const label = document.createElement('span');
                label.textContent = labelFor(row);
                label.title = labelFor(row) + (subFor ? ' · ' + subFor(row) : '');
                if (subFor) { const sub = document.createElement('small'); sub.textContent = subFor(row); label.append(sub); }
                const count = document.createElement('strong');
                count.textContent = numberFormat.format(Number(row.user_count) || 0);
                text.append(label, count);
                const track = document.createElement('div');
                track.className = 'admin-bar-track';
                const fill = document.createElement('span');
                fill.style.width = Math.max(0, (Number(row.user_count) || 0) / max * 100) + '%';
                fill.style.backgroundColor = 'var(--t-accent)';
                track.append(fill);
                item.append(text, track);
                return item;
            };
            draw();
        }
        function renderRegistrations(rows) {
            const container = document.getElementById('registrationChart');
            container.replaceChildren();
            const svg = svgElement('svg', { viewBox: '0 0 640 220', role: 'presentation', focusable: 'false' });
            const values = rows.map(row => Number(row.user_count) || 0);
            const max = Math.max(1, ...values);
            const points = values.map((value, index) => {
                const x = rows.length < 2 ? 320 : 34 + index * 572 / (rows.length - 1);
                const y = 172 - value / max * 132;
                return { x, y, value, row: rows[index] };
            });
            [0, 1, 2, 3].forEach(index => {
                const y = 40 + index * 44;
                svg.append(svgElement('line', { x1: 32, x2: 610, y1: y, y2: y, class: 'admin-chart-gridline' }));
            });
            const areaPoints = points.map(point => point.x + ',' + point.y).join(' ');
            if (points.length) {
                const area = svgElement('polygon', { points: '34,174 ' + areaPoints + ' 606,174', class: 'admin-chart-area' });
                const line = svgElement('polyline', { points: areaPoints, class: 'admin-chart-line' });
                svg.append(area, line);
                points.forEach(point => {
                    const circle = svgElement('circle', { cx: point.x, cy: point.y, r: 4, class: 'admin-chart-point' });
                    const title = svgElement('title');
                    title.textContent = point.row.date + ': ' + point.value + ' signups';
                    circle.append(title);
                    svg.append(circle);
                });
            }
            container.append(svg);
            const labels = document.createElement('div');
            labels.className = 'admin-chart-date-labels';
            [rows[0], rows[Math.floor((rows.length - 1) / 2)], rows[rows.length - 1]].filter(Boolean).forEach(row => {
                const label = document.createElement('span');
                label.textContent = new Date(row.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                labels.append(label);
            });
            container.append(labels);
            const summary = document.createElement('p');
            summary.className = 'admin-chart-text-summary';
            summary.textContent = rows.map(row => row.date + ': ' + row.user_count + ' signups').join('; ') || 'No registrations recorded.';
            container.append(summary);
        }
        const rangeControl = document.getElementById('analyticsRange');
        const refreshButton = document.getElementById('refreshDashboard');
        let requestVersion = 0;
        const rangeCache = new Map();
        function renderDashboardData(data, source = 'Live') {
            const status = document.getElementById('refreshStatus');
            const errorBox = document.getElementById('dashboardError');
            const totals = data.totals || {};
            setText('totalUsers', totals.total_users);
            setText('homeUsers', totals.home_users);
            setText('otherUsers', totals.other_university_users);
            setText('activeUsers', totals.active_users);
            document.getElementById('disabledSummary').textContent = 'Disabled: ' + numberFormat.format(Number(totals.disabled_users) || 0);
            setText('newUsersWeek', totals.new_users_7_days);
            setText('newUsersMonth', totals.new_users_30_days);
            setText('pendingOrganizationUsers', totals.pending_organization_users);
            setText('activeUniversities', totals.active_universities);
            setText('activeFaculties', totals.active_faculties);
            setText('activeDepartments', totals.active_departments);
            setText('totalResources', totals.total_resources);
            const representativeStats = data.representatives || {};
            setOptionalCount('pendingRepresentativeRequests', representativeStats.pending_requests);
            setOptionalCount('approvedRepresentatives', representativeStats.approved_representatives);
            setOptionalCount('pendingRepresentativeVideos', representativeStats.pending_submissions);
            setOptionalCount('unreadRepresentativeMessages', representativeStats.unread_messages);
            for (const card of document.querySelectorAll('.admin-action-row a')) {
                card.classList.toggle('has-work', /[1-9]/.test(card.querySelector('strong').textContent));
            }
            const total = Number(totals.total_users) || 0;
            const universityRows = [...(data.universities || [])];
            const classifiedUsers = universityRows.reduce((sum, university) => sum + (Number(university.user_count) || 0), 0);
            if (classifiedUsers < total) universityRows.push({ name: 'University not selected', user_count: total - classifiedUsers, active: false });
            renderDonut(universityRows, total);
            const registrations = data.registrations || [];
            renderRegistrations(registrations);
            document.getElementById('signupPeriod').textContent = 'Daily totals · last ' + data.registrationDays + ' days';
            document.getElementById('clickPeriod').textContent = 'Student clicks in the last ' + data.analyticsDays + ' days';
            document.getElementById('activitySummary').textContent = numberFormat.format(registrations.reduce((sum, row) => sum + (Number(row.user_count) || 0), 0)) + ' signups in this period';
            // With one university the prefix says nothing, so it is only shown when there are several.
            const several = new Set((data.faculties || []).map(row => row.university)).size > 1;
            renderBars('facultyChart', data.faculties || [], row => row.name, several ? row => row.university : null);
            renderBars('departmentChart', data.departments || [], row => row.name, row => (several ? row.university + ' · ' : '') + row.faculty + (Number.isFinite(Number(row.degree_count)) ? ' · ' + Number(row.degree_count) + (Number(row.degree_count) === 1 ? ' degree' : ' degrees') : ''));
            const popular = document.getElementById('popularResources');
            popular.replaceChildren();
            (data.analytics || []).forEach(item => {
                const row = document.createElement('li');
                row.innerHTML = '<strong></strong><span></span>';
                row.querySelector('strong').textContent = item.subject_title || item.link_label;
                row.querySelector('span').textContent = numberFormat.format(Number(item.clicks) || 0) + ' clicks · ' + (item.link_label || 'Resource');
                popular.append(row);
            });
            if (!popular.children.length) popular.innerHTML = '<li class="is-empty">No resource clicks recorded yet.</li>';
            const missingEl = document.getElementById('missingEssentialsLine');
            if (missingEl) {
                const me = data.missingEssentials || {};
                const parts = [];
                if (Number(me.missing_handbooks) > 0) parts.push('handbook for ' + me.missing_handbooks + ' department' + (Number(me.missing_handbooks) === 1 ? '' : 's'));
                if (Number(me.missing_timetables) > 0) parts.push('timetable for ' + me.missing_timetables + ' department' + (Number(me.missing_timetables) === 1 ? '' : 's'));
                missingEl.textContent = parts.length ? 'Missing: ' + parts.join(' · ') + '.' : '';
                missingEl.hidden = !parts.length;
            }
            errorBox.hidden = true;
            status.textContent = source + ' · updated ' + new Date().toLocaleTimeString();
        }
        async function refreshDashboard({ force = false } = {}) {
            const status = document.getElementById('refreshStatus');
            const errorBox = document.getElementById('dashboardError');
            const version = ++requestVersion;
            refreshButton.disabled = true;
            const days = rangeControl.value;
            status.textContent = 'Refreshing…';
            document.getElementById('activitySummary').textContent = 'Loading selected period…';
            try {
                const cached = rangeCache.get(days);
                if (!force && cached && Date.now() - cached.savedAt < 60000) {
                    renderDashboardData(cached.data, 'Cached');
                    return;
                }
                const response = await fetch('/team/admin/api/stats?days=' + encodeURIComponent(days), { credentials: 'same-origin', cache: 'no-store' });
                if (!response.ok) throw new Error(response.status === 401 ? 'Admin session expired. Please sign in again.' : 'Statistics could not be loaded. Please try again.');
                const data = await response.json();
                if (version !== requestVersion) return;
                rangeCache.set(days, { data, savedAt: Date.now() });
                renderDashboardData(data);
            } catch (error) {
                if (version !== requestVersion) return;
                errorBox.textContent = error.message || 'Statistics could not be loaded.';
                errorBox.hidden = false;
                document.getElementById('activitySummary').textContent = 'Selected period unavailable; previous figures may remain visible.';
                status.textContent = 'Refresh failed';
            } finally {
                if (version === requestVersion) refreshButton.disabled = false;
            }
        }
        refreshButton.addEventListener('click', () => refreshDashboard({ force: true }));
        document.addEventListener('visibilitychange', () => {
            const last = rangeCache.get(rangeControl.value);
            if (!document.hidden && !refreshButton.disabled && (!last || Date.now() - last.savedAt >= 60000)) refreshDashboard({ force:true });
        });
        rangeControl.addEventListener('change', () => refreshDashboard());
        refreshDashboard();
        window.setInterval(() => { if (!document.hidden && !refreshButton.disabled) refreshDashboard({ force: true }); }, 60000);
    </script>
</body>
</html>`);
    } catch (error) {
        console.error('Admin dashboard error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'dashboard', requestId: req.id, message: 'Admin dashboard is unavailable. Please try again later.' }));
    }
}
