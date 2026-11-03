const HASH_PATTERN = /^[a-f0-9]{64}$/;

export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi, security } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        await store.initialize();
        const { escapeHtml, formatDate, layout, notice, badge } = devUi;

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
            } else if (action === 'clear-throttle' && typeof req.body?.identity === 'string' && /^[a-z]+:[a-z]+:[a-f0-9]{64}$/.test(req.body.identity)) {
                await store.clearAuthThrottles([req.body.identity]);
                message = 'Sign-in cool-down cleared.';
            } else {
                message = 'That security action is not valid.';
                messageType = 'error';
            }
            return res.redirect(303, '/develop/security?' + new URLSearchParams({ msg: message, type: messageType }));
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const [overview, events, unread] = await Promise.all([
            store.getSecurityOverview(),
            store.getSecurityEvents(100),
            store.countUnreadNotifications('developer')
        ]);
        const blockedSet = new Set(overview.blockedDevices.map(item => item.device_hash));
        const ref = hash => escapeHtml(String(hash || '').slice(0, 8)) || '—';
        const postForm = (action, fields, label, className = 'admin-secondary-button', confirmText = '') =>
            `<form action="/develop/security" method="POST"${confirmText ? ` onsubmit="return confirm('${confirmText}')"` : ''}>
                <input type="hidden" name="action" value="${action}">
                ${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`).join('')}
                <button class="${className}" type="submit">${label}</button></form>`;

        const lockedRows = overview.lockedAccounts.length
            ? overview.lockedAccounts.map(item => `<tr>
                <td><strong>${escapeHtml(item.username)}</strong><small>${escapeHtml(item.university_email || '')}</small></td>
                <td>${escapeHtml(formatDate(item.locked_at))}</td>
                <td>${escapeHtml(item.lock_reason || '—')}</td>
                <td><code>${ref(item.locked_device_hash)}</code> ${item.locked_device_hash && blockedSet.has(item.locked_device_hash) ? badge('blocked', 'danger') : ''}</td></tr>`).join('')
            : '<tr><td colspan="4" class="developer-empty">No locked accounts.</td></tr>';

        const blockedRows = overview.blockedDevices.length
            ? overview.blockedDevices.map(item => `<tr>
                <td><code>${ref(item.device_hash)}</code></td>
                <td>${escapeHtml(item.reason)}</td>
                <td>${item.auto_blocked ? badge('automatic', 'warn') : badge('manual', 'neutral')} <small>${escapeHtml(item.blocked_by)}</small></td>
                <td>${escapeHtml(item.last_username || '—')}</td>
                <td>${escapeHtml(formatDate(item.created_at))}</td>
                <td>${postForm('unblock-device', { deviceHash: item.device_hash }, 'Unblock')}</td></tr>`).join('')
            : '<tr><td colspan="6" class="developer-empty">No blocked devices.</td></tr>';

        const throttleRows = overview.throttles.length
            ? overview.throttles.map(item => `<tr>
                <td>${escapeHtml(item.scope)}</td>
                <td><code>${escapeHtml(item.identity_hash.split(':')[0])}:${escapeHtml(item.identity_hash.split(':')[2]?.slice(0, 8) || '')}</code></td>
                <td>${escapeHtml(String(item.failure_count))}</td>
                <td>${item.retry_after > 0 ? badge('waiting ' + Math.ceil(item.retry_after / 60) + ' min', 'danger') : badge('clear', 'ok')}</td>
                <td>${escapeHtml(formatDate(item.last_failure_at))}</td>
                <td>${postForm('clear-throttle', { identity: item.identity_hash }, 'Clear')}</td></tr>`).join('')
            : '<tr><td colspan="6" class="developer-empty">No failed sign-ins recorded.</td></tr>';

        const eventRows = events.length
            ? events.map(item => `<tr>
                <td>${escapeHtml(formatDate(item.created_at))}</td>
                <td>${badge(item.event_type.replace(/_/g, ' '), item.severity === 'warning' ? 'warn' : 'neutral')}</td>
                <td>${escapeHtml(item.subject || item.actor || '—')}</td>
                <td>${escapeHtml(item.detail || '')}</td>
                <td>${item.device_hash ? `<code>${ref(item.device_hash)}</code> ${blockedSet.has(item.device_hash)
                    ? badge('blocked', 'danger')
                    : postForm('block-device', { deviceHash: item.device_hash, reason: 'Blocked from the security log' }, 'Block', 'admin-danger-button', 'Block this device?')}` : '—'}</td></tr>`).join('')
            : '<tr><td colspan="5" class="developer-empty">No security events recorded.</td></tr>';

        const body = `
        <section class="developer-section">
            <div class="developer-section-heading">
                <div><p class="developer-kicker">PROTECTION</p><h2>How sign-in protection works</h2></div>
            </div>
            <div class="developer-card developer-prose">
                <ul>
                    <li><strong>Students:</strong> ${escapeHtml(String(process.env.LOGIN_MAX_ATTEMPTS || 5))} wrong passwords on one account lock it and block the device that did it. A locked account stays locked until an admin approves it.</li>
                    <li><strong>Bots:</strong> a device with ${security.SCOPES.student.deviceBlockAt} failed student sign-ins (across any accounts) is blocked automatically; repeated failures also slow down the network address, with a higher allowance because campuses share addresses.</li>
                    <li><strong>Admin login:</strong> ${security.SCOPES.admin.deviceBlockAt} failed attempts block the device. <strong>Developer login:</strong> ${security.SCOPES.developer.deviceBlockAt} failed attempts block the device and e-mail you if DEV_EMAIL is set.</li>
                    <li>A blocked device sees a "device blocked" page on every route. It is recognised by a private cookie, so a bot that deletes cookies is still held back by the address cool-downs below.</li>
                </ul>
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">LOCKED ACCOUNTS</p><h2>Waiting for admin approval</h2></div><p>Admins unlock these from User management.</p></div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Account</th><th>Locked</th><th>Reason</th><th>Device</th></tr></thead><tbody>${lockedRows}</tbody></table></div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">BLOCKED DEVICES</p><h2>${overview.blockedDevices.length} blocked</h2></div>
                ${overview.blockedDevices.length ? postForm('unblock-all', {}, 'Unblock every device', 'admin-danger-button', 'Remove ALL device blocks?') : ''}</div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Ref</th><th>Reason</th><th>Blocked by</th><th>Last account</th><th>When</th><th></th></tr></thead><tbody>${blockedRows}</tbody></table></div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">COOL-DOWNS</p><h2>Failed sign-in counters</h2></div></div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Area</th><th>Source</th><th>Failures</th><th>State</th><th>Last failure</th><th></th></tr></thead><tbody>${throttleRows}</tbody></table></div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">AUDIT LOG</p><h2>Security events</h2></div><p>Latest 100 · kept for 90 days</p></div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>When</th><th>Event</th><th>Account / actor</th><th>Detail</th><th>Device</th></tr></thead><tbody>${eventRows}</tbody></table></div>
        </section>`;

        const flash = typeof req.query.msg === 'string'
            ? notice(req.query.msg.slice(0, 200), req.query.type === 'error' ? 'error' : 'success') : '';
        return res.send(layout({ title: 'Security centre', active: 'security', username, unread, body, notice: flash }));
    } catch (error) {
        console.error('Developer security page error:', error);
        if (!res.headersSent) return res.status(500).send('The security centre is unavailable. Please try again later.');
    }
}
