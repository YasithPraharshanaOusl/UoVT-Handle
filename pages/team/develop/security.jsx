const HASH_PATTERN = /^[a-f0-9]{64}$/;

export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi, security } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.security.manage' });
        if (!username) return;
        await store.initialize();
        const { escapeHtml, formatDate, layout, notice, badge, statCard, sectionHead, emptyRow, icon } = devUi;

        let message = '';
        let messageType = 'success';
        if (req.method === 'POST') {
            const action = req.body?.action;
            const deviceHash = typeof req.body?.deviceHash === 'string' ? req.body.deviceHash : '';
            if (action === 'unblock-device' && HASH_PATTERN.test(deviceHash)) {
                await security.unblockDevice(deviceHash, username);
                message = 'Device unblocked.';
            } else if (action === 'block-device' && HASH_PATTERN.test(deviceHash)) {
                const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
                    ? req.body.reason.trim().slice(0, 200) : 'Blocked manually by the developer';
                await security.blockDevice(deviceHash, reason, username);
                message = 'Device blocked. It can no longer open any page.';
            } else if (action === 'unblock-all') {
                const count = await store.clearAllDeviceBlocks();
                security.clearBlockCache();
                await store.recordSecurityEvent({ eventType: 'devices_unblocked_all', actor: username, detail: `${count} device block(s) removed.` });
                message = `${count} device block(s) removed.`;
            } else if (action === 'clear-all-throttles') {
                if (req.body?.confirmation !== 'DELETE ALL') {
                    message = 'Type DELETE ALL to clear all sign-in cool-downs.';
                    messageType = 'error';
                } else {
                    await store.clearAuthThrottles([]);
                    await store.recordSecurityEvent({ eventType: 'throttles_cleared_all', actor: username, detail: 'Developer cleared all sign-in cool-downs.' });
                    message = 'All sign-in cool-downs cleared.';
                }
            } else if (action === 'clear-throttle' && typeof req.body?.identity === 'string' && /^[a-z]+:[a-z]+:[a-f0-9]{64}$/.test(req.body.identity)) {
                await store.clearAuthThrottles([req.body.identity]);
                message = 'Sign-in cool-down cleared.';
            } else {
                message = 'That security action is not valid.';
                messageType = 'error';
            }
            return res.redirect(303, '/team/develop/security?' + new URLSearchParams({ msg: message, type: messageType }));
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const eventFilters = {
            actor: typeof req.query.actor === 'string' ? req.query.actor.trim() : '',
            eventType: typeof req.query.eventType === 'string' ? req.query.eventType.trim() : '',
            severity: ['info', 'warning', 'critical'].includes(req.query.severity) ? req.query.severity : '',
            from: typeof req.query.from === 'string' ? req.query.from : '',
            to: typeof req.query.to === 'string' ? req.query.to : ''
        };
        const [overview, events, unread] = await Promise.all([
            store.getSecurityOverview(),
            store.getSecurityEvents(100, eventFilters),
            store.countUnreadNotifications('developer')
        ]);
        const blockedSet = new Set(overview.blockedDevices.map(item => item.device_hash));
        const ref = hash => escapeHtml(String(hash || '').slice(0, 8)) || '—';
        const postForm = (action, fields, label, className = 'dev-btn is-ghost is-small', confirmText = '') =>
            `<form action="/team/develop/security" method="POST"${confirmText ? ` onsubmit="return confirm('${confirmText}')"` : ''}>
                <input type="hidden" name="action" value="${action}">
                ${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`).join('')}
                <button class="${className}" type="submit">${label}</button></form>`;

        const lockedRows = overview.lockedAccounts.length
            ? overview.lockedAccounts.map(item => `<tr>
                <td><strong>${escapeHtml(item.username)}</strong><small>${escapeHtml(item.university_email || '')}</small></td>
                <td>${escapeHtml(formatDate(item.locked_at))}</td>
                <td>${escapeHtml(item.lock_reason || '—')}</td>
                <td><code>${ref(item.locked_device_hash)}</code> ${item.locked_device_hash && blockedSet.has(item.locked_device_hash) ? badge('blocked', 'danger') : ''}</td></tr>`).join('')
            : emptyRow(4, 'No locked accounts.');

        const blockedRows = overview.blockedDevices.length
            ? overview.blockedDevices.map(item => `<tr>
                <td><code>${ref(item.device_hash)}</code></td>
                <td>${escapeHtml(item.reason)}</td>
                <td>${item.auto_blocked ? badge('automatic', 'warn') : badge('manual', 'neutral')} <small>${escapeHtml(item.blocked_by)}</small></td>
                <td>${escapeHtml(item.last_username || '—')}</td>
                <td>${escapeHtml(formatDate(item.created_at))}</td>
                <td>${postForm('unblock-device', { deviceHash: item.device_hash }, 'Unblock')}</td></tr>`).join('')
            : emptyRow(6, 'No blocked devices.');

        const throttleRows = overview.throttles.length
            ? overview.throttles.map(item => `<tr>
                <td>${escapeHtml(item.scope)}</td>
                <td><code>${escapeHtml(item.identity_hash.split(':')[0])}:${escapeHtml(item.identity_hash.split(':')[2]?.slice(0, 8) || '')}</code></td>
                <td>${escapeHtml(String(item.failure_count))}</td>
                <td>${item.retry_after > 0 ? badge('waiting ' + Math.ceil(item.retry_after / 60) + ' min', 'danger') : badge('clear', 'ok')}</td>
                <td>${escapeHtml(formatDate(item.last_failure_at))}</td>
                <td>${postForm('clear-throttle', { identity: item.identity_hash }, 'Clear')}</td></tr>`).join('')
            : emptyRow(6, 'No failed sign-ins recorded.');

        const eventRows = events.length
            ? events.map(item => `<tr>
                <td>${escapeHtml(formatDate(item.created_at))}</td>
                <td>${badge(String(item.event_type).replace(/_/g, ' '), item.severity === 'warning' ? 'warn' : 'neutral')}</td>
                <td>${escapeHtml(item.subject || item.actor || '—')}</td>
                <td>${escapeHtml(item.detail || '')}</td>
                <td>${item.device_hash ? `<code>${ref(item.device_hash)}</code> ${blockedSet.has(item.device_hash)
                    ? badge('blocked', 'danger')
                    : postForm('block-device', { deviceHash: item.device_hash, reason: 'Blocked from the security log' }, 'Block', 'dev-btn is-danger is-small', 'Block this device?')}` : '—'}</td></tr>`).join('')
            : emptyRow(5, 'No security events recorded.');

        const activeThrottles = overview.throttles.filter(item => item.retry_after > 0).length;
        const maxAttempts = escapeHtml(String(process.env.LOGIN_MAX_ATTEMPTS || 5));

        const body = `
        <section class="dev-section">
            <div class="dev-stats">
                ${statCard({ label: 'Locked accounts', value: String(overview.lockedAccounts.length), hint: 'Waiting for admin approval', icon: 'lock', tone: 'amber' })}
                ${statCard({ label: 'Blocked devices', value: String(overview.blockedDevices.length), hint: 'Cannot open any page', icon: 'ban', tone: 'red' })}
                ${statCard({ label: 'Cooling down', value: String(activeThrottles), hint: `${overview.throttles.length} sources with failed sign-ins`, icon: 'clock', tone: 'violet' })}
                ${statCard({ label: 'Recent events', value: String(events.length), hint: 'Latest 100 · kept for 90 days', icon: 'activity', tone: 'blue' })}
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Protection', 'How sign-in protection works')}
            <div class="dev-info-grid">
                <article class="dev-info-card"><h3>${icon('users', 18)}Students</h3><p>${maxAttempts} wrong passwords on one account lock it and block the device that did it. A locked account stays locked until an admin approves it.</p></article>
                <article class="dev-info-card"><h3>${icon('monitor', 18)}Bots</h3><p>A device with ${escapeHtml(String(security.SCOPES.student.deviceBlockAt))} failed student sign-ins (across any accounts) is blocked automatically. Repeated failures also slow down the network address, with a higher allowance because campuses share addresses.</p></article>
                <article class="dev-info-card"><h3>${icon('key', 18)}Admin &amp; developer login</h3><p>Admin: ${escapeHtml(String(security.SCOPES.admin.deviceBlockAt))} failed attempts block the device. Developer: ${escapeHtml(String(security.SCOPES.developer.deviceBlockAt))} failed attempts block the device and e-mail you if DEV_EMAIL is set.</p></article>
                <article class="dev-info-card"><h3>${icon('shield', 18)}Blocked devices</h3><p>A blocked device sees a "device blocked" page on every route. It is recognised by a private cookie, so a bot that deletes cookies is still held back by the address cool-downs below.</p></article>
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Locked accounts', 'Waiting for admin approval', 'Admins unlock these from User management.')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Locked accounts</caption><thead><tr><th scope="col">Account</th><th scope="col">Locked</th><th scope="col">Reason</th><th scope="col">Device</th></tr></thead><tbody>${lockedRows}</tbody></table></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Blocked devices', `${overview.blockedDevices.length} blocked`, overview.blockedDevices.length ? `${postForm('unblock-all', {}, 'Unblock every device', 'dev-btn is-danger is-small', 'Remove ALL device blocks?')} <a class="dev-btn is-ghost is-small" href="/team/develop/api/export?table=portal_blocked_devices&format=csv" download>Download CSV</a>` : '<a class="dev-btn is-ghost is-small" href="/team/develop/api/export?table=portal_blocked_devices&format=csv" download>Download CSV</a>')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Blocked devices</caption><thead><tr><th scope="col">Ref</th><th scope="col">Reason</th><th scope="col">Blocked by</th><th scope="col">Last account</th><th scope="col">When</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>${blockedRows}</tbody></table></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Cool-downs', 'Failed sign-in counters', overview.throttles.length ? `<form action="/team/develop/security" method="POST" class="dev-inline-clear"><input type="hidden" name="action" value="clear-all-throttles"><input class="dev-input" name="confirmation" required pattern="DELETE ALL" placeholder="DELETE ALL" aria-label="Type DELETE ALL"><button class="dev-btn is-danger is-small" type="submit">Clear all</button></form>` : '')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Sign-in limits in force</caption><thead><tr><th scope="col">Area</th><th scope="col">Source</th><th scope="col">Failures</th><th scope="col">State</th><th scope="col">Last failure</th><th scope="col"><span class="admin-sr-only">Action</span></th></tr></thead><tbody>${throttleRows}</tbody></table></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Audit log', 'Security events', 'Latest 100 · kept for 90 days')}
            <form class="dev-filter" method="GET" action="/team/develop/security">
                <label class="dev-field">Actor or username<input class="dev-input" name="actor" value="${escapeHtml(eventFilters.actor)}" maxlength="100"></label>
                <label class="dev-field">Event type<input class="dev-input" name="eventType" value="${escapeHtml(eventFilters.eventType)}" maxlength="100" placeholder="account_locked"></label>
                <label class="dev-field">Severity<select class="dev-select" name="severity"><option value="">All</option>${['info', 'warning', 'critical'].map(item => `<option value="${item}"${eventFilters.severity === item ? ' selected' : ''}>${item}</option>`).join('')}</select></label>
                <label class="dev-field">From<input class="dev-input" type="date" name="from" value="${escapeHtml(eventFilters.from)}"></label>
                <label class="dev-field">To<input class="dev-input" type="date" name="to" value="${escapeHtml(eventFilters.to)}"></label>
                <button class="dev-btn" type="submit">Filter</button>
                <a class="dev-btn is-ghost" href="/team/develop/api/audit/export?${new URLSearchParams(eventFilters).toString()}&format=csv">Export CSV</a>
                <a class="dev-btn is-ghost" href="/team/develop/api/audit/export?${new URLSearchParams(eventFilters).toString()}&format=json">Export JSON</a>
            </form>
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Security events</caption><thead><tr><th scope="col">When</th><th scope="col">Event</th><th scope="col">Account / actor</th><th scope="col">Detail</th><th scope="col">Device</th></tr></thead><tbody>${eventRows}</tbody></table></div>
        </section>`;

        const flash = typeof req.query.msg === 'string'
            ? notice(req.query.msg.slice(0, 200), req.query.type === 'error' ? 'error' : 'success') : '';
        return res.send(layout({
            title: 'Security centre',
            subtitle: 'Locked accounts, blocked devices and the full audit trail.',
            active: 'security', username, unread, body, notice: flash
        }));
    } catch (error) {
        console.error('Developer security page error:', error);
        if (!res.headersSent) return res.status(500).send('The security centre is unavailable. Please try again later.');
    }
}
