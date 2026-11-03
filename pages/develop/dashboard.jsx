export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        await store.initialize();
        const { escapeHtml, formatDate, layout, notice, badge } = devUi;

        if (req.method === 'POST') {
            if (req.body?.action === 'read-notifications') await store.markNotificationsRead('developer');
            return res.redirect(303, '/develop/dashboard');
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const [settings, notifications, events, unread] = await Promise.all([
            store.getSystemSettings(),
            store.getNotifications('developer', { limit: 20 }),
            store.getSecurityEvents(8),
            store.countUnreadNotifications('developer')
        ]);
        const tone = { critical: 'danger', warning: 'warn', info: 'neutral' };
        const notificationMarkup = notifications.length
            ? notifications.map(item => `<li class="${item.read_at ? 'is-read' : 'is-unread'}">
                    <div>${badge(item.severity, tone[item.severity] || 'neutral')} <strong>${escapeHtml(item.title)}</strong></div>
                    <p>${escapeHtml(item.message)}</p><small>${escapeHtml(formatDate(item.created_at))}</small></li>`).join('')
            : '<li class="developer-empty">No notifications yet.</li>';
        const eventMarkup = events.length
            ? events.map(item => `<tr><td>${escapeHtml(formatDate(item.created_at))}</td><td>${badge(item.event_type.replace(/_/g, ' '), item.severity === 'warning' ? 'warn' : 'neutral')}</td><td>${escapeHtml(item.subject || item.actor || '—')}</td><td>${escapeHtml(item.detail || '')}</td></tr>`).join('')
            : '<tr><td colspan="4" class="developer-empty">No security events recorded.</td></tr>';
        const saved = notice(req.query.saved === '1' ? 'System settings saved successfully.' : '');

        const body = `
        <div id="developerError" class="developer-alert" role="alert" hidden></div>
        <section class="developer-section">
            <div class="developer-section-heading">
                <div><p class="developer-kicker">LIVE PLATFORM</p><h2>System overview</h2></div>
                <p><span id="updatedAt">Connecting…</span> · refreshes every 30 seconds</p>
            </div>
            <div class="developer-stat-grid">
                <article class="developer-stat"><span>Student accounts</span><strong id="totalUsers">—</strong><small id="capacityLine">All registered accounts</small></article>
                <article class="developer-stat"><span>Active accounts</span><strong id="activeUsers">—</strong><small id="disabledUsers">Disabled: —</small></article>
                <article class="developer-stat"><span>Locked accounts</span><strong id="lockedUsers">—</strong><small>Waiting for admin approval</small></article>
                <article class="developer-stat"><span>Blocked devices</span><strong id="blockedDevices">—</strong><small id="failedLogins">Failed sign-ins (24h): —</small></article>
                <article class="developer-stat"><span>New this week</span><strong id="newUsersWeek">—</strong><small>Registrations in the last 7 days</small></article>
                <article class="developer-stat"><span>Learning resources</span><strong id="totalResources">—</strong><small>Active resources</small></article>
            </div>
        </section>

        <section class="developer-grid">
            <article class="developer-card">
                <div class="developer-section-heading">
                    <div><p class="developer-kicker">GROWTH</p><h2>Daily registrations</h2></div>
                    <span class="developer-caption">Last 14 days</span>
                </div>
                <div id="signupChart" class="developer-chart" role="img" aria-label="Daily registrations over the last 14 days"></div>
            </article>
            <article class="developer-card">
                <div class="developer-section-heading">
                    <div><p class="developer-kicker">NOTIFICATIONS</p><h2>Developer alerts ${unread ? badge(unread + ' new', 'danger') : ''}</h2></div>
                    <form action="/develop/dashboard" method="POST"><input type="hidden" name="action" value="read-notifications"><button class="admin-secondary-button" type="submit"${unread ? '' : ' disabled'}>Mark all read</button></form>
                </div>
                <ul class="developer-notifications">${notificationMarkup}</ul>
            </article>
        </section>

        <section class="developer-section">
            <div class="developer-section-heading">
                <div><p class="developer-kicker">OPERATIONS</p><h2>Platform controls</h2></div>
                <p>Changes apply across the student-facing application.</p>
            </div>
            ${saved}
            <div class="developer-controls-card">
                <form action="/develop/settings" method="POST" class="developer-settings-form">
                    <div class="developer-setting">
                        <div><h3>Email verification</h3><p>Require students to verify their email before they can sign in. Needs SMTP configured on the server.</p></div>
                        <label class="developer-select-label" for="emailVerificationRequired">Requirement
                            <select id="emailVerificationRequired" name="emailVerificationRequired" required>
                                <option value="true"${settings.emailVerificationRequired ? ' selected' : ''}>Required</option>
                                <option value="false"${settings.emailVerificationRequired ? '' : ' selected'}>Optional</option>
                            </select>
                        </label>
                    </div>
                    <div class="developer-setting">
                        <div><h3>Admin approval for new accounts</h3><p>When on, every new sign-up stays inactive until an admin approves it. Locked accounts always need admin approval.</p></div>
                        <label class="developer-select-label" for="requireAdminApproval">New accounts
                            <select id="requireAdminApproval" name="requireAdminApproval" required>
                                <option value="false"${settings.requireAdminApproval ? '' : ' selected'}>Active immediately</option>
                                <option value="true"${settings.requireAdminApproval ? ' selected' : ''}>Need admin approval</option>
                            </select>
                        </label>
                    </div>
                    <div class="developer-setting">
                        <div><h3>Maintenance mode</h3><p>Block student pages and application APIs while keeping the developer and admin consoles available.</p></div>
                        <label class="developer-select-label" for="maintenanceMode">Application status
                            <select id="maintenanceMode" name="maintenanceMode" required>
                                <option value="false"${settings.maintenanceMode ? '' : ' selected'}>Online</option>
                                <option value="true"${settings.maintenanceMode ? ' selected' : ''}>Maintenance</option>
                            </select>
                        </label>
                    </div>
                    <label class="developer-message-label" for="maintenanceMessage">Maintenance notice
                        <textarea id="maintenanceMessage" name="maintenanceMessage" maxlength="500" required>${escapeHtml(settings.maintenanceMessage)}</textarea>
                        <small>Shown to visitors while maintenance mode is active. Up to 500 characters.</small>
                    </label>
                    <div class="developer-form-footer">
                        <p>Existing student sessions are preserved and work again when the site returns online.</p>
                        <button class="admin-button" type="submit">Save system controls</button>
                    </div>
                </form>
            </div>
        </section>

        <section class="developer-section">
            <div class="developer-section-heading">
                <div><p class="developer-kicker">AUDIT</p><h2>Latest security events</h2></div>
                <a class="admin-secondary-button" href="/develop/security">Open security centre</a>
            </div>
            <div class="developer-table-wrap"><table class="developer-table">
                <thead><tr><th>When</th><th>Event</th><th>Account / actor</th><th>Detail</th></tr></thead>
                <tbody>${eventMarkup}</tbody>
            </table></div>
        </section>`;

        const script = `<script>
        const numberFormat = new Intl.NumberFormat();
        const setNumber = (id, value) => { document.getElementById(id).textContent = numberFormat.format(Number(value) || 0); };
        function renderSignupChart(rows) {
            const container = document.getElementById('signupChart');
            container.replaceChildren();
            const max = Math.max(1, ...rows.map(row => Number(row.user_count) || 0));
            rows.forEach(row => {
                const item = document.createElement('div');
                item.className = 'developer-chart-column';
                const bar = document.createElement('span');
                const count = Number(row.user_count) || 0;
                bar.style.height = Math.max(count ? 5 : 2, count / max * 100) + '%';
                bar.title = row.date + ': ' + count + ' registrations';
                const label = document.createElement('small');
                label.textContent = new Date(row.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                item.append(bar, label);
                container.append(item);
            });
        }
        async function refreshDeveloperDashboard() {
            const error = document.getElementById('developerError');
            try {
                const response = await fetch('/develop/api/stats', { credentials: 'same-origin', cache: 'no-store' });
                if (!response.ok) throw new Error(response.status === 401 ? 'Your developer session expired. Please sign in again.' : 'Live dashboard data could not be loaded.');
                const data = await response.json();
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
                const capacity = data.capacity || {};
                document.getElementById('capacityLine').textContent = capacity.effectiveLimit
                    ? numberFormat.format(capacity.remaining) + ' of ' + numberFormat.format(capacity.effectiveLimit) + ' places left'
                    : 'No account limit set';
                renderSignupChart(data.registrations || []);
                document.getElementById('updatedAt').textContent = 'Live · ' + new Date().toLocaleTimeString();
                error.hidden = true;
            } catch (issue) {
                error.textContent = issue.message || 'Live dashboard data could not be loaded.';
                error.hidden = false;
                document.getElementById('updatedAt').textContent = 'Connection issue';
            }
        }
        refreshDeveloperDashboard();
        window.setInterval(refreshDeveloperDashboard, 30000);
    </script>`;

        return res.send(layout({ title: 'Control center', active: 'dashboard', username, unread, body, script }));
    } catch (error) {
        console.error('Developer control center error:', error);
        if (!res.headersSent) return res.status(500).send('Developer control center is unavailable. Please try again later.');
    }
}
