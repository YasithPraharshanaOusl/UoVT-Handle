import { pageTitle } from '../../../lib/ui-config.js';
import { escapeHtml } from '../../../lib/html.js'; // renderDeveloperError (below, outside the handler) needs it too
export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.console.use' });
        if (!username) return;
        const { escapeHtml, formatDate, layout, notice, badge, statCard, sectionHead, icon } = devUi;
        let initializationError = null;
        try {
            await store.initialize();
        } catch (error) {
            initializationError = error;
            console.error('Developer dashboard initialization failed:', error.code || error.message);
        }

        if (req.method === 'POST') {
            if (req.body?.action === 'read-notifications' && !initializationError) {
                try {
                    await store.markNotificationsRead('developer');
                } catch (error) {
                    console.error('Developer notification update failed:', error.code || error.message);
                }
            }
            return res.redirect(303, '/team/develop/dashboard');
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const defaults = {
            settings: {
                maintenanceMode: false,
                emailVerificationRequired: true,
                requireAdminApproval: false,
                maintenanceMessage: 'Maintenance notice is unavailable until the database reconnects.'
            },
            notifications: [],
            events: [],
            unread: 0
        };
        const dashboardData = initializationError
            ? defaults
            : await Promise.all([
                store.getSystemSettings().catch(error => {
                    console.error('Developer settings load failed:', error.code || error.message);
                    return defaults.settings;
                }),
                store.getNotifications('developer', { limit: 20 }).catch(error => {
                    console.error('Developer notifications load failed:', error.code || error.message);
                    return [];
                }),
                store.getSecurityEvents(8).catch(error => {
                    console.error('Developer security events load failed:', error.code || error.message);
                    return [];
                }),
                store.countUnreadNotifications('developer').catch(error => {
                    console.error('Developer unread count load failed:', error.code || error.message);
                    return 0;
                })
            ]);
        const [settings, notifications, events, unread] = dashboardData;
        const tone = { critical: 'danger', warning: 'warn', info: 'info' };

        const notificationMarkup = notifications.length
            ? notifications.map(item => `<li class="${item.read_at ? 'is-read' : 'is-unread'}">
                    <div>${badge(item.severity, tone[item.severity] || 'neutral')} <strong>${escapeHtml(item.title)}</strong></div>
                    <p>${escapeHtml(item.message)}</p><small>${escapeHtml(formatDate(item.created_at))}</small></li>`).join('')
            : '<li class="dev-empty">You are all caught up. No alerts yet.</li>';
        const eventMarkup = events.length
            ? events.map(item => `<tr><td>${escapeHtml(formatDate(item.created_at))}</td><td>${badge(String(item.event_type).replace(/_/g, ' '), item.severity === 'warning' ? 'warn' : 'neutral')}</td><td>${escapeHtml(item.subject || item.actor || '—')}</td><td>${escapeHtml(item.detail || '')}</td></tr>`).join('')
            : '<tr><td colspan="4" class="dev-empty">No security events recorded.</td></tr>';
        const saved = notice(req.query.saved === '1' ? 'System settings saved successfully.' : '');
        const dataWarning = initializationError
            ? notice('The dashboard loaded in recovery mode because the data service is temporarily unavailable. Use Refresh to retry.', 'error')
            : '';

        const chip = (label, value, state) =>
            `<span class="dev-chip is-${state}"><span class="dev-chip-dot"></span>${escapeHtml(label)}: <strong>${escapeHtml(value)}</strong></span>`;
        const chips = `<div class="dev-chips">
            ${chip('Site', settings.maintenanceMode ? 'Maintenance' : 'Online', settings.maintenanceMode ? 'warn' : 'ok')}
            ${chip('Email verification', settings.emailVerificationRequired ? 'Required' : 'Optional', settings.emailVerificationRequired ? 'ok' : 'warn')}
            ${chip('New accounts', settings.requireAdminApproval ? 'Need approval' : 'Active immediately', 'ok')}
            ${chip('Registrations', settings.featureRegistrations ? 'Enabled' : 'Paused', settings.featureRegistrations ? 'ok' : 'warn')}
            ${chip('Downloads', settings.featureResourceDownloads ? 'Enabled' : 'Paused', settings.featureResourceDownloads ? 'ok' : 'warn')}
            ${chip('Support bot', settings.supportBotEnabled ? 'Enabled' : 'Paused', settings.supportBotEnabled ? 'ok' : 'warn')}
        </div>`;

        const segmented = (name, label, options, current) =>
            `<div class="dev-segmented" role="radiogroup" aria-label="${escapeHtml(label)}">${options.map(([value, text, warning]) =>
                `<label><input type="radio" name="${name}" value="${value}"${current === value ? ' checked' : ''}${warning ? ' class="is-warning"' : ''}><span>${escapeHtml(text)}</span></label>`
            ).join('')}</div>`;

        const actions = `<a class="dev-btn is-ghost" href="/team/develop/collaboration">Message Admin</a>
            <span class="dev-live" id="liveStatus"><span class="dev-live-dot"></span><span id="updatedAt">Connecting…</span></span>
            <button class="dev-btn is-ghost" type="button" id="refreshButton">${icon('refresh', 16)}Refresh</button>`;

        const body = `
        <div id="developerError" class="dev-alert is-error" role="alert" hidden>${icon('alert', 18)}<span id="developerErrorText"></span></div>
        ${dataWarning}
        ${chips}

        <section class="dev-section">
            ${sectionHead('Live platform', 'System overview', 'Refreshes every 30 seconds')}
            <div class="dev-stats">
                ${statCard({ label: 'Student accounts', icon: 'users', tone: 'blue', valueId: 'totalUsers', hint: 'All registered accounts', hintId: 'capacityLine',
                    extra: '<div class="dev-meter is-ok is-slim" role="progressbar" aria-label="Account capacity used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="capacityMeter" hidden><span id="capacityBar" style="width:0%"></span></div>' })}
                ${statCard({ label: 'Active accounts', icon: 'userCheck', tone: 'green', valueId: 'activeUsers', hint: 'Disabled: —', hintId: 'disabledUsers' })}
                ${statCard({ label: 'Locked accounts', icon: 'lock', tone: 'amber', valueId: 'lockedUsers', hint: 'Waiting for admin approval' })}
                ${statCard({ label: 'Blocked devices', icon: 'ban', tone: 'red', valueId: 'blockedDevices', hint: 'Failed sign-ins (24h): —', hintId: 'failedLogins' })}
                ${statCard({ label: 'New this week', icon: 'trending', tone: 'violet', valueId: 'newUsersWeek', hint: 'Registrations in the last 7 days' })}
                ${statCard({ label: 'Learning resources', icon: 'book', tone: 'teal', valueId: 'totalResources', hint: 'Active resources' })}
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Health', 'Live request performance', 'Bounded in-process metrics · refreshes every 30 seconds')}
            <div class="dev-stats">
                ${statCard({ label: 'Requests / min', icon: 'activity', tone: 'blue', valueId: 'requestsPerMinute', hint: 'Recent traffic' })}
                ${statCard({ label: 'Error rate', icon: 'alert', tone: 'red', valueId: 'errorRate', hint: 'HTTP 4xx/5xx in the last minute' })}
                ${statCard({ label: 'P95 latency', icon: 'clock', tone: 'amber', valueId: 'p95Latency', hint: 'Milliseconds' })}
                ${statCard({ label: 'Recent exceptions', icon: 'shield', tone: 'violet', valueId: 'recentErrors', hint: 'Last five minutes' })}
            </div>
            <div class="dev-card dev-prose" id="deploymentStatus">Deployment status is loading…</div>
        </section>

        <section class="dev-section dev-grid-2">
            <article class="dev-card">
                <div class="dev-card-head">
                    <div><p class="dev-kicker">Growth</p><h2 class="dev-card-title">Daily registrations</h2></div>
                    <span class="dev-caption">Last 14 days</span>
                </div>
                <div id="signupChart" class="dev-chart" role="img" aria-label="Daily registrations over the last 14 days"></div>
                <div class="dev-chart-summary"><span>Total: <strong id="signupTotal">—</strong></span><span>Best day: <strong id="signupPeak">—</strong></span><span>Daily average: <strong id="signupAverage">—</strong></span></div>
            </article>
            <article class="dev-card">
                <div class="dev-card-head">
                    <div><p class="dev-kicker">Notifications</p><h2 class="dev-card-title">Developer alerts ${unread ? badge(unread + ' new', 'danger') : ''}</h2></div>
                    <form action="/team/develop/dashboard" method="POST"><input type="hidden" name="action" value="read-notifications"><button class="dev-btn is-ghost is-small" type="submit"${unread ? '' : ' disabled'}>Mark all read</button></form>
                </div>
                <ul class="dev-notifications">${notificationMarkup}</ul>
            </article>
        </section>

        <section class="dev-section">
            ${sectionHead('Operations', 'Platform controls', 'Changes apply across the student-facing application')}
            ${saved}
            <div class="dev-card">
                <form action="/team/develop/settings" method="POST">
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Email verification</h3><p>Require students to verify their email before they can sign in. Needs SMTP configured on the server.</p></div>
                        ${segmented('emailVerificationRequired', 'Email verification', [['true', 'Required'], ['false', 'Optional']], settings.emailVerificationRequired ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Student registrations</h3><p>Kill switch for new student account creation. Existing users are not affected.</p></div>
                        ${segmented('featureRegistrations', 'Student registrations', [['true', 'Enabled'], ['false', 'Paused', true]], settings.featureRegistrations ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Resource submissions</h3><p>Disable admin resource creation during maintenance or an incident.</p></div>
                        ${segmented('featureSubmissions', 'Resource submissions', [['true', 'Enabled'], ['false', 'Paused', true]], settings.featureSubmissions ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Resource downloads</h3><p>Disable tracked resource access immediately while preserving the library.</p></div>
                        ${segmented('featureResourceDownloads', 'Resource downloads', [['true', 'Enabled'], ['false', 'Paused', true]], settings.featureResourceDownloads ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Support bot</h3><p>Enable or pause the student-facing support bot entry point. Paused or unavailable services show a safe fallback message.</p></div>
                        ${segmented('supportBotEnabled', 'Support bot', [['true', 'Enabled'], ['false', 'Paused', true]], settings.supportBotEnabled ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Admin approval for new accounts</h3><p>When on, every new sign-up stays inactive until an admin approves it. Locked accounts always need admin approval.</p></div>
                        ${segmented('requireAdminApproval', 'Admin approval for new accounts', [['false', 'Active immediately'], ['true', 'Need approval']], settings.requireAdminApproval ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting">
                        <div class="dev-setting-text"><h3>Maintenance mode</h3><p>Block student pages and application APIs while keeping the developer and admin consoles available.</p></div>
                        ${segmented('maintenanceMode', 'Maintenance mode', [['false', 'Online'], ['true', 'Maintenance', true]], settings.maintenanceMode ? 'true' : 'false')}
                    </div>
                    <div class="dev-setting" style="border-bottom:0;display:block">
                        <label class="dev-field" for="maintenanceMessage">Maintenance notice
                            <textarea class="dev-textarea" id="maintenanceMessage" name="maintenanceMessage" maxlength="500" required>${escapeHtml(settings.maintenanceMessage)}</textarea>
                            <small>Shown to visitors while maintenance mode is active. Up to 500 characters.</small>
                        </label>
                    </div>
                    <div class="dev-form-footer">
                        <p>Existing student sessions are preserved and work again when the site returns online.</p>
                        <button class="dev-btn" type="submit">Save system controls</button>
                    </div>
                </form>
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Structure', 'Departments & degree courses', 'Active departments with degree course and student counts')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Departments and degree course counts</caption>
                <thead><tr><th scope="col">Department</th><th scope="col">Faculty</th><th scope="col">Degree courses</th><th scope="col">Students</th></tr></thead>
                <tbody id="departmentDegreesBody"><tr><td colspan="4" class="dev-empty">Loading department structure…</td></tr></tbody>
            </table></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Audit', 'Latest security events', '<a class="dev-btn is-ghost is-small" href="/team/develop/security">Open security centre</a>')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Latest security events</caption>
                <thead><tr><th scope="col">When</th><th scope="col">Event</th><th scope="col">Account / actor</th><th scope="col">Detail</th></tr></thead>
                <tbody>${eventMarkup}</tbody>
            </table></div>
        </section>`;

        const script = `<script>
        const numberFormat = new Intl.NumberFormat();
        const setNumber = (id, value) => { document.getElementById(id).textContent = numberFormat.format(Number(value) || 0); };
        function renderSignupChart(rows) {
            const container = document.getElementById('signupChart');
            container.replaceChildren();
            const counts = rows.map(row => Number(row.user_count) || 0);
            const max = Math.max(1, ...counts);
            rows.forEach((row, index) => {
                const count = counts[index];
                const item = document.createElement('div');
                item.className = 'dev-bar';
                const value = document.createElement('em');
                value.className = 'dev-bar-value';
                value.textContent = count ? String(count) : '';
                const track = document.createElement('div');
                track.className = 'dev-bar-track';
                const bar = document.createElement('span');
                bar.style.height = Math.max(count ? 6 : 2, count / max * 100) + '%';
                track.title = new Date(row.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ': ' + count + ' registrations';
                track.append(bar);
                const label = document.createElement('small');
                label.textContent = new Date(row.date + 'T00:00:00').getDate();
                item.append(value, track, label);
                container.append(item);
            });
            const total = counts.reduce((sum, count) => sum + count, 0);
            const peak = rows[counts.indexOf(Math.max(...counts))];
            document.getElementById('signupTotal').textContent = numberFormat.format(total);
            document.getElementById('signupAverage').textContent = rows.length ? (total / rows.length).toFixed(1) : '0';
            document.getElementById('signupPeak').textContent = total && peak
                ? new Date(peak.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' (' + Math.max(...counts) + ')'
                : '—';
        }
        const developerStatsCacheKey = 'ullms-cache-developer-stats-' + (document.documentElement.dataset.appVersion || 'dev');
        async function refreshDeveloperDashboard({ force = false } = {}) {
            const error = document.getElementById('developerError');
            const live = document.getElementById('liveStatus');
            try {
                let data;
                if (!force) {
                    const cached = JSON.parse(sessionStorage.getItem(developerStatsCacheKey) || 'null');
                    if (cached?.savedAt && Date.now() - cached.savedAt < 60000 && cached.data) data = cached.data;
                }
                if (!data) {
                    const response = await fetch('/team/develop/api/stats', { credentials: 'same-origin', cache: 'no-store' });
                    if (!response.ok) throw new Error(response.status === 401 ? 'Your developer session expired. Please sign in again.' : 'Live dashboard data could not be loaded.');
                    data = await response.json();
                    sessionStorage.setItem(developerStatsCacheKey, JSON.stringify({ savedAt: Date.now(), data }));
                }
                const totals = data.totals || {};
                const overview = data.overview || {};
                setNumber('totalUsers', totals.total_users);
                setNumber('activeUsers', totals.active_users);
                document.getElementById('disabledUsers').textContent = 'Disabled: ' + numberFormat.format(Number(totals.disabled_users) || 0);
                setNumber('lockedUsers', totals.locked_users);
                setNumber('blockedDevices', overview.blocked_devices);
                document.getElementById('failedLogins').textContent = 'Failed sign-ins (24h): ' + numberFormat.format(Number(overview.failed_logins_24h) || 0);
                setNumber('newUsersWeek', totals.new_users_7_days);
                setNumber('totalResources', totals.total_resources);
                const health = data.health || {};
                setNumber('requestsPerMinute', health.requestsLastMinute);
                document.getElementById('errorRate').textContent = (Number(health.errorRatePercent) || 0).toFixed(2) + '%';
                document.getElementById('p95Latency').textContent = numberFormat.format(Number(health.latencyMs?.p95) || 0) + ' ms';
                setNumber('recentErrors', health.errorsWindow);
                const deployment = data.deployment || {};
                document.getElementById('deploymentStatus').textContent = 'Deployment: ' + (deployment.status || 'unknown')
                    + ' · ' + (deployment.provider || 'runtime')
                    + (deployment.commit ? ' · commit ' + deployment.commit.slice(0, 12) : '')
                    + (deployment.branch ? ' · ' + deployment.branch : '');
                const capacity = data.capacity || {};
                const meter = document.getElementById('capacityMeter');
                if (capacity.effectiveLimit) {
                    document.getElementById('capacityLine').textContent = numberFormat.format(capacity.remaining) + ' of ' + numberFormat.format(capacity.effectiveLimit) + ' places left';
                    const percent = Math.min(100, Math.max(0, (Number(capacity.total) || 0) / capacity.effectiveLimit * 100));
                    document.getElementById('capacityBar').style.width = percent.toFixed(1) + '%';
                    meter.setAttribute('aria-valuenow', percent.toFixed(0));
                    meter.className = 'dev-meter is-slim is-' + (percent >= 90 ? 'danger' : percent >= 70 ? 'warn' : 'ok');
                    meter.hidden = false;
                } else {
                    document.getElementById('capacityLine').textContent = 'No account limit set';
                    meter.hidden = true;
                }
                renderSignupChart(data.registrations || []);
                const deptBody = document.getElementById('departmentDegreesBody');
                if (deptBody) {
                    const rows = Array.isArray(data.departments) ? data.departments : [];
                    if (!rows.length) {
                        deptBody.innerHTML = '<tr><td colspan="4" class="dev-empty">No active departments recorded.</td></tr>';
                    } else {
                        deptBody.replaceChildren(...rows.map(row => {
                            const tr = document.createElement('tr');
                            const c1 = document.createElement('td'); c1.textContent = row.name || '—';
                            const c2 = document.createElement('td'); c2.textContent = (row.faculty || '—') + (row.university ? ' · ' + row.university : '');
                            const deg = Number(row.degree_count) || 0;
                            const c3 = document.createElement('td'); c3.textContent = deg + (deg === 1 ? ' degree' : ' degrees');
                            const c4 = document.createElement('td'); c4.textContent = numberFormat.format(Number(row.user_count) || 0);
                            tr.append(c1, c2, c3, c4);
                            return tr;
                        }));
                    }
                }
                document.getElementById('updatedAt').textContent = (force ? 'Live' : 'Cached') + ' · ' + new Date().toLocaleTimeString();
                live.classList.remove('is-error');
                error.hidden = true;
            } catch (issue) {
                document.getElementById('developerErrorText').textContent = issue.message || 'Live dashboard data could not be loaded.';
                error.hidden = false;
                live.classList.add('is-error');
                document.getElementById('updatedAt').textContent = 'Connection issue';
            }
        }
        document.getElementById('refreshButton').addEventListener('click', refreshDeveloperDashboard);
        refreshDeveloperDashboard();
        window.setInterval(() => refreshDeveloperDashboard({ force: true }), 60000);
    </script>`;

        return res.send(layout({
            title: 'Control center',
            subtitle: 'Live health, sign-ups and platform controls for ULLMS.',
            active: 'dashboard', username, unread, body, script, actions
        }));
    } catch (error) {
        console.error('Developer control center error:', error);
        if (!res.headersSent) return res.status(503).send(renderDeveloperError(error));
    }
}

function renderDeveloperError(error) {
    const detail = error?.code === 'PORTAL_DATABASE_NOT_CONFIGURED'
        ? 'The portal database is not configured on this deployment.'
        : 'The control center could not load its data service.';
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(pageTitle('Control center unavailable', { space: 'developer' }))}</title>
<link href="/css/developer.css" rel="stylesheet"></head>
<body class="dev-body dev-login-body"><main class="dev-login-card">
<div class="dev-login-brand"><span class="dev-brand-mark">U</span><div><strong>ULLMS</strong><small>Developer Workspace</small></div></div>
<h1>Control center unavailable</h1>
<p class="dev-login-note">${detail} Your authenticated session is still protected. Retry the dashboard or return to the sign-in page.</p>
<p><a class="dev-btn" href="/team/develop/dashboard">Retry dashboard</a> <a class="dev-login-back" href="/team/develop/login">Sign in again</a></p>
</main></body></html>`;
}
