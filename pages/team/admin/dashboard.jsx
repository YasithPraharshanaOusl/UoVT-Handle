import { escapeHtml } from '../../../lib/html.js';
import { adminMay } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.dashboard.use')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();

        const [capacity, notifications, unreadCount, lockedAccounts, announcements] = await Promise.all([
            store.getUserCapacity(),
            store.getNotifications('admin', { limit: 12 }),
            store.countUnreadNotifications('admin'),
            store.getAdminUsers({ scope: 'locked' }),
            store.getAdminAnnouncements()
        ]);
        const limitNotice = {
            saved: '<div class="admin-alert success" role="status">Account limit saved.</div>',
            locked: '<div class="admin-alert error" role="alert">The developer set this limit, so only the developer can change it.</div>',
            invalid: '<div class="admin-alert error" role="alert">Enter a whole number from 0 to 10,000,000 (0 means no limit).</div>'
        }[req.query.limit] || '';
        const usedPercent = capacity.effectiveLimit ? Math.min(100, capacity.total / capacity.effectiveLimit * 100) : 0;
        const notificationItems = notifications.length
            ? notifications.map(item => `<li class="${item.read_at ? '' : 'is-unread'} is-${escapeHtml(item.severity)}">
                    <strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.message)}</p>
                    <small>${escapeHtml(new Date(item.created_at).toISOString().replace('T', ' ').slice(0, 16))} UTC</small></li>`).join('')
            : '<li class="admin-empty-state">All quiet. New alerts will appear here.</li>';
        const alertsSection = `
        <section class="admin-chart-card admin-alerts-card" id="admin-alerts" aria-label="Alerts and account limit">
            <div class="admin-card-heading"><div><h2>Alerts ${unreadCount ? `<span class="admin-status is-inactive">${unreadCount} new</span>` : ''}</h2>
                <p>${lockedAccounts.length
                    ? `<a href="/team/admin/users?scope=locked"><strong>${lockedAccounts.length}</strong> locked account${lockedAccounts.length === 1 ? '' : 's'} waiting for your approval</a>`
                    : 'No accounts are waiting for approval.'}</p></div>
                ${unreadCount ? '<form action="/team/admin/notifications" method="POST"><button class="admin-secondary-button" type="submit">Mark all read</button></form>' : ''}</div>
            <ul class="admin-notification-list">${notificationItems}</ul>
            <div class="admin-limit-box">
                <h3>Student account limit</h3>
                ${limitNotice}
                <p>${capacity.total} account${capacity.total === 1 ? '' : 's'} registered${capacity.effectiveLimit ? ` of ${capacity.effectiveLimit} allowed (${capacity.remaining} places left)` : ' · no limit set'}.</p>
                ${capacity.effectiveLimit ? `<div class="admin-meter is-${usedPercent >= 90 ? 'danger' : usedPercent >= 70 ? 'warn' : 'ok'}"><span style="width:${usedPercent.toFixed(1)}%"></span></div>` : ''}
                ${capacity.lockedByDeveloper
                    ? `<p class="admin-limit-locked">🔒 The developer set the limit to <strong>${capacity.developerLimit}</strong>. You can see it but cannot change it.</p>`
                    : `<form action="/team/admin/account-limit" method="POST" class="admin-limit-form">
                        <label>Limit (0 = no limit)
                            <input type="number" name="limit" min="0" max="10000000" step="1" value="${capacity.adminLimit}" required></label>
                        <button class="admin-button" type="submit">Save limit</button>
                       </form>`}
            </div>
        </section>`;
        const accountsLine = capacity.effectiveLimit ? `${capacity.total} of ${capacity.effectiveLimit}` : String(capacity.total);
        const allClear = lockedAccounts.length === 0 && unreadCount === 0;
        const todaySection = `
        <section class="admin-today" aria-labelledby="adminTodayHeading">
            <h2 id="adminTodayHeading">Today</h2>
            <p class="admin-today-note">${allClear ? 'Nothing needs you right now. You can take a breath.' : 'These are the things that are waiting for you. One at a time is fine.'}</p>
            <div class="admin-today-grid">
                <a class="admin-today-item${lockedAccounts.length ? ' needs-you' : ''}" href="/team/admin/users?scope=locked"><strong>${lockedAccounts.length}</strong><span>Locked account${lockedAccounts.length === 1 ? '' : 's'}</span></a>
                <a class="admin-today-item${unreadCount ? ' needs-you' : ''}" href="#admin-alerts"><strong>${unreadCount}</strong><span>New alert${unreadCount === 1 ? '' : 's'}</span></a>
                <a class="admin-today-item" href="#admin-alerts"><strong>${accountsLine}</strong><span>Student accounts${capacity.effectiveLimit ? ' used' : ''}</span></a>
            </div>
            <div class="admin-today-actions" aria-label="Quick actions">
                <a class="admin-button" href="/team/admin/submit">Add resource</a>
                <a class="admin-secondary-button" href="#admin-announcements">Post announcement</a>
                <a class="admin-secondary-button" href="/team/admin/representatives#representative-requests">Representative requests</a>
            </div>
        </section>`;
        const announcementNotice = req.query.announcement === 'saved'
            ? '<div class="admin-alert success" role="status">Announcement saved.</div>'
            : req.query.announcement === 'invalid'
                ? '<div class="admin-alert error" role="alert">Enter an announcement title and message.</div>'
                : req.query.announcement === 'error'
                    ? '<div class="admin-alert error" role="alert">The announcement could not be saved.</div>'
                    : '';
        const announcementRows = announcements.length
            ? announcements.map(item => `<li class="${item.active ? 'is-active' : 'is-inactive'}">
                <div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.message)}</p><small>${escapeHtml(item.severity)} · ${item.active ? 'Visible' : 'Hidden'}</small></div>
                <form action="/team/admin/announcements" method="POST"><input type="hidden" name="action" value="toggle"><input type="hidden" name="id" value="${item.id}"><input type="hidden" name="active" value="${item.active ? 'false' : 'true'}"><button class="admin-secondary-button" type="submit">${item.active ? 'Hide' : 'Show'}</button></form>
            </li>`).join('')
            : '<li class="admin-empty-state">No announcements yet. Write one above and students will see it on their dashboard.</li>';
        const announcementSection = `
        <section class="admin-chart-card admin-announcements-card" id="admin-announcements">
            <div class="admin-card-heading"><div><h2>Student announcements</h2><p>Broadcast dismissible notices on the student dashboard.</p></div></div>
            ${announcementNotice}
            <form action="/team/admin/announcements" method="POST" class="admin-announcement-form">
                <input type="hidden" name="action" value="create">
                <label class="admin-field admin-field-wide">Title<input name="title" maxlength="160" placeholder="Exam timetable released" required></label>
                <label class="admin-field admin-field-wide">Message<textarea name="message" maxlength="2000" rows="4" placeholder="Share the important details with students." required></textarea></label>
                <label class="admin-field">Severity<select name="severity"><option value="info">Information</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option></select></label>
                <label class="admin-field">Expires (optional)<input type="datetime-local" name="expiresAt"></label>
                <button class="admin-button admin-announcement-submit" type="submit">Publish announcement</button>
            </form>
            <ul class="admin-notification-list">${announcementRows}</ul>
        </section>`;

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Overview')}
</head>
<body>
    ${adminTopbar('dashboard')}
    <main id="admin-main" tabindex="-1" class="admin-container admin-dashboard-container">
        <section class="admin-welcome" aria-label="Welcome">
            <span class="admin-welcome-role">Administrator · UoVT</span>
            <h2 data-admin-greeting>Welcome back</h2>
            <p>You are in charge here, and everything is in one place. Take it one step at a time; the numbers below are kept up to date for you.</p>
        </section>
        <script>
            (() => {
                const heading = document.querySelector('[data-admin-greeting]');
                if (!heading) return;
                const hour = new Date().getHours();
                heading.textContent = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
            })();
        </script>
        ${todaySection}
        <header class="admin-dashboard-heading">
            <div>
                <h1>Overview</h1>
                <p>Enrollment and account activity across every university.</p>
            </div>
            <div class="admin-live-status"><span class="admin-live-dot"></span><span id="refreshStatus" aria-live="polite">Loading live statistics…</span><a class="admin-secondary-button" href="/team/admin/collaboration">Message Developer</a></div>
        </header>
        <div id="dashboardError" class="admin-alert" role="alert" hidden></div>
        ${alertsSection}
        ${announcementSection}
        <section class="admin-stat-grid" aria-label="Student account totals">
            <article class="admin-stat-card"><span>Total students</span><strong id="totalUsers">—</strong><small>Registered accounts</small></article>
            <article class="admin-stat-card"><span>UoVT students</span><strong id="uovtUsers">—</strong><small>University of Vocational Technology</small></article>
            <article class="admin-stat-card"><span>Other universities</span><strong id="otherUsers">—</strong><small>Registered outside UoVT</small></article>
            <article class="admin-stat-card"><span>Active accounts</span><strong id="activeUsers">—</strong><small id="disabledSummary">Disabled: —</small></article>
            <article class="admin-stat-card"><span>Joined in 7 days</span><strong id="newUsersWeek">—</strong><small>New student accounts</small></article>
            <article class="admin-stat-card"><span>Joined in 30 days</span><strong id="newUsersMonth">—</strong><small>New student accounts</small></article>
            <a class="admin-stat-card admin-stat-card-link" href="/team/admin/settings#organization-requests"><span>Campus verification</span><strong id="pendingOrganizationUsers">—</strong><small>Student accounts awaiting organization approval · review requests</small></a>
        </section>
        <section class="admin-chart-card admin-representative-overview" aria-labelledby="representativeOverviewHeading">
            <div class="admin-card-heading">
                <div><h2 id="representativeOverviewHeading">Department representatives</h2><p>Review access requests, lecture videos, and admin conversations.</p></div>
                <a class="admin-secondary-button" href="/team/admin/representatives">Open representative management</a>
            </div>
            <div class="admin-stat-grid" aria-label="Representative workspace totals">
                <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-requests"><span>Access requests waiting</span><strong id="pendingRepresentativeRequests">—</strong><small>Review representative approvals</small></a>
                <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-conversations"><span>Approved representatives</span><strong id="approvedRepresentatives">—</strong><small>Open the representative conversations</small></a>
                <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-submissions"><span>Videos awaiting review</span><strong id="pendingRepresentativeVideos">—</strong><small>Review and publish lecture videos</small></a>
                <a class="admin-stat-card admin-stat-card-link" href="/team/admin/representatives#representative-conversations"><span>Unread representative messages</span><strong id="unreadRepresentativeMessages">—</strong><small>Reply to representatives</small></a>
            </div>
        </section>
        <section class="admin-dashboard-grid">
            <article class="admin-chart-card">
                <div class="admin-card-heading"><div><h2>Students by university</h2><p>Share of all registered accounts</p></div></div>
                <div class="admin-donut-layout">
                    <div class="admin-donut" id="universityDonut" role="img" aria-label="Student distribution by university"><span id="universityTotal">—</span></div>
                    <ul class="admin-chart-legend" id="universityLegend"></ul>
                </div>
            </article>
            <article class="admin-chart-card">
                <div class="admin-card-heading"><div><h2>New signups</h2><p>Daily totals · last 14 days</p></div></div>
                <div class="admin-registration-chart" id="registrationChart" role="img" aria-label="Daily student signups over the last 14 days"></div>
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
                <div class="admin-card-heading"><div><h2>Popular resources</h2><p>Student clicks in the last 30 days</p></div></div>
                <ol class="admin-popular-resources" id="popularResources"><li class="is-empty">Loading usage data…</li></ol>
            </article>
        </section>
        <section class="admin-structure-summary" aria-label="Portal structure totals">
            <h2>Portal structure</h2>
            <div><span>Active universities</span><strong id="activeUniversities">—</strong></div>
            <div><span>Active faculties</span><strong id="activeFaculties">—</strong></div>
            <div><span>Active departments</span><strong id="activeDepartments">—</strong></div>
            <div><span>Learning resources</span><strong id="totalResources">—</strong></div>
        </section>
    </main>
    <script>
        const numberFormat = new Intl.NumberFormat();
        const palette = ['#2563eb', '#0f766e', '#7c3aed', '#ea580c', '#0891b2', '#be123c', '#4d7c0f', '#9333ea', '#ca8a04', '#475569', '#0284c7', '#c026d3'];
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
            donut.style.background = segments.length ? 'conic-gradient(' + segments.join(', ') + ')' : 'var(--admin-track, #e2e8f0)';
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
        function renderBars(containerId, rows, labelFor) {
            const container = document.getElementById(containerId);
            container.replaceChildren();
            const max = Math.max(1, ...rows.map(row => Number(row.user_count) || 0));
            rows.forEach((row, index) => {
                const item = document.createElement('div');
                item.className = 'admin-bar-row';
                const text = document.createElement('div');
                text.className = 'admin-bar-label';
                const label = document.createElement('span');
                label.textContent = labelFor(row);
                const count = document.createElement('strong');
                count.textContent = numberFormat.format(Number(row.user_count) || 0);
                text.append(label, count);
                const track = document.createElement('div');
                track.className = 'admin-bar-track';
                const fill = document.createElement('span');
                fill.style.width = Math.max(0, (Number(row.user_count) || 0) / max * 100) + '%';
                fill.style.backgroundColor = palette[index % palette.length];
                track.append(fill);
                item.append(text, track);
                container.append(item);
            });
            if (!rows.length) container.textContent = 'No active organization data yet.';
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
        const statsCacheKey = 'uovt-cache-admin-stats-' + (document.documentElement.dataset.appVersion || 'dev');
        function renderDashboardData(data, source = 'Live') {
            const status = document.getElementById('refreshStatus');
            const errorBox = document.getElementById('dashboardError');
            const totals = data.totals || {};
            setText('totalUsers', totals.total_users);
            setText('uovtUsers', totals.uovt_users);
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
            const total = Number(totals.total_users) || 0;
            const universityRows = [...(data.universities || [])];
            const classifiedUsers = universityRows.reduce((sum, university) => sum + (Number(university.user_count) || 0), 0);
            if (classifiedUsers < total) universityRows.push({ name: 'University not selected', user_count: total - classifiedUsers, active: false });
            renderDonut(universityRows, total);
            renderRegistrations(data.registrations || []);
            renderBars('facultyChart', data.faculties || [], row => row.university + ' · ' + row.name);
            renderBars('departmentChart', data.departments || [], row => row.university + ' · ' + row.faculty + ' · ' + row.name);
            const popular = document.getElementById('popularResources');
            popular.replaceChildren();
            (data.analytics || []).forEach(item => {
                const row = document.createElement('li');
                row.innerHTML = '<strong></strong><span></span>';
                row.querySelector('strong').textContent = item.link_label || item.subject_title;
                row.querySelector('span').textContent = numberFormat.format(Number(item.recent_clicks) || 0) + ' clicks · ' + (item.subject_title || 'Resource');
                popular.append(row);
            });
            if (!popular.children.length) popular.innerHTML = '<li class="is-empty">No resource clicks recorded yet.</li>';
            errorBox.hidden = true;
            status.textContent = source + ' · updated ' + new Date().toLocaleTimeString();
        }
        async function refreshDashboard({ force = false } = {}) {
            const status = document.getElementById('refreshStatus');
            const errorBox = document.getElementById('dashboardError');
            try {
                if (!force) {
                    const cached = JSON.parse(sessionStorage.getItem(statsCacheKey) || 'null');
                    if (cached?.savedAt && Date.now() - cached.savedAt < 60000 && cached.data) {
                        renderDashboardData(cached.data, 'Cached');
                        return;
                    }
                }
                const response = await fetch('/team/admin/api/stats', { credentials: 'same-origin', cache: 'no-store' });
                if (!response.ok) throw new Error(response.status === 401 ? 'Admin session expired. Please sign in again.' : 'Statistics could not be loaded. Please try again.');
                const data = await response.json();
                sessionStorage.setItem(statsCacheKey, JSON.stringify({ savedAt: Date.now(), data }));
                renderDashboardData(data);
            } catch (error) {
                errorBox.textContent = error.message || 'Statistics could not be loaded.';
                errorBox.hidden = false;
                status.textContent = 'Refresh failed';
            }
        }
        refreshDashboard();
        window.setInterval(() => refreshDashboard({ force: true }), 60000);
    </script>
</body>
</html>`);
    } catch (error) {
        console.error('Admin dashboard error:', error);
        if (!res.headersSent) return res.status(500).send(adminErrorPage({ active: 'dashboard', requestId: req.id, message: 'Admin dashboard is unavailable. Please try again later.' }));
    }
}
