export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, formatBytes, formatDuration, layout, badge } = devUi;

        const [overview, settings, capacity, unread] = await Promise.all([
            store.getSystemOverview(),
            store.getSystemSettings(),
            store.getUserCapacity(),
            store.countUnreadNotifications('developer')
        ]);
        const env = process.env;
        const has = name => Boolean(env[name]);
        const smtpReady = has('SMTP_HOST') && has('SMTP_USER') && has('SMTP_PASSWORD') && (has('APP_BASE_URL') || has('VERCEL_URL'));
        const devProblems = developerAuth.configurationProblems();
        const checks = [
            ['Database connection', has('SUPABASE_DB_CONNECTION_STRING') || has('SUPABASE_DB_URL') || has('DATABASE_URL'), 'Set SUPABASE_DB_CONNECTION_STRING.', true],
            ['Database CA certificate', has('SUPABASE_DB_CA_CERT'), 'Optional: SUPABASE_DB_CA_CERT from Supabase → Database → SSL configuration.', false],
            ['E-mail delivery (SMTP)', smtpReady, 'Needed for verification, password reset and developer codes: SMTP_* and APP_BASE_URL.', settings.emailVerificationRequired],
            ['Developer credentials', devProblems.length === 0, devProblems.join(' ') || '', true],
            ['Developer e-mailed code', has('DEV_EMAIL'), 'Set DEV_EMAIL to require a one-time code on every developer sign-in.', false],
            ['Admin credentials', has('ADMIN_USERNAME') && has('ADMIN_PASSWORD'), 'Set ADMIN_USERNAME and ADMIN_PASSWORD.', true],
            ['Security hash secret', has('SECURITY_HASH_SECRET'), 'Optional: set SECURITY_HASH_SECRET to a long random string (a private fallback is used otherwise).', false],
            ['HTTPS base URL', /^https:/.test(env.APP_BASE_URL || (env.VERCEL_URL ? 'https://x' : '')), 'Set APP_BASE_URL to the public https:// address.', Boolean(env.VERCEL || env.NODE_ENV === 'production')],
            ['Legacy Redis import', has('UPSTASH_REDIS_REST_URL') && has('UPSTASH_REDIS_REST_TOKEN'), 'Only needed to import data from the old Redis store; safe to remove afterwards.', false]
        ];
        const checkRows = checks.map(([label, ok, hint, required]) => `<tr>
            <td>${escapeHtml(label)}</td>
            <td>${ok ? badge('configured', 'ok') : badge(required ? 'missing' : 'not set', required ? 'danger' : 'neutral')}</td>
            <td>${ok ? '' : escapeHtml(hint)}</td></tr>`).join('');

        const memory = process.memoryUsage();
        const stat = (label, value, hint = '') => `<article class="developer-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong><small>${escapeHtml(hint)}</small></article>`;
        const body = `
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">ACCOUNTS</p><h2>Platform at a glance</h2></div></div>
            <div class="developer-stat-grid">
                ${stat('Students', overview.total_users, capacity.effectiveLimit ? capacity.effectiveLimit + ' account limit' : 'No account limit')}
                ${stat('Locked', overview.locked_users, 'Waiting for admin approval')}
                ${stat('Awaiting approval', overview.awaiting_approval_users, settings.requireAdminApproval ? 'Admin approval is required for new accounts' : 'New accounts activate immediately')}
                ${stat('Disabled', overview.disabled_users, 'Turned off by an admin')}
                ${stat('Email not verified', overview.unverified_users, settings.emailVerificationRequired ? 'Cannot sign in yet' : 'Verification optional')}
                ${stat('Pending campus requests', overview.pending_org_requests, 'Waiting for admin review')}
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">ACTIVITY</p><h2>Sessions, content and protection</h2></div></div>
            <div class="developer-stat-grid">
                ${stat('Student sessions', overview.student_sessions, 'Signed-in right now (24h sessions)')}
                ${stat('Admin sessions', overview.admin_sessions, '8 hour sessions')}
                ${stat('Developer sessions', overview.developer_sessions, 'Only one allowed at a time')}
                ${stat('Active resources', overview.active_resources, overview.inactive_resources + ' deactivated')}
                ${stat('Blocked devices', overview.blocked_devices, overview.throttled_identities + ' sources cooling down')}
                ${stat('Failed sign-ins (24h)', overview.failed_logins_24h, overview.events_24h + ' security events in 24h')}
                ${stat('Admin notifications', overview.unread_admin_notifications, 'Unread by the admins')}
                ${stat('Translator phrases', overview.translations, 'Language settings entries')}
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">CONFIGURATION</p><h2>Environment readiness</h2></div><p>Only whether a value exists is shown — never the value.</p></div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Setting</th><th>Status</th><th>What to do</th></tr></thead><tbody>${checkRows}</tbody></table></div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">RUNTIME</p><h2>Server</h2></div></div>
            <div class="developer-stat-grid">
                ${stat('Node.js', process.version, process.platform)}
                ${stat('Environment', env.VERCEL ? 'Vercel' : 'Self-hosted', env.NODE_ENV || 'NODE_ENV not set')}
                ${stat('Process uptime', formatDuration(process.uptime()), 'Serverless hosts restart often')}
                ${stat('Memory', formatBytes(memory.rss), 'Heap ' + formatBytes(memory.heapUsed))}
                ${stat('Maintenance', settings.maintenanceMode ? 'ON' : 'Off', 'Change it on the Overview page')}
                ${stat('Email verification', settings.emailVerificationRequired ? 'Required' : 'Optional', 'Change it on the Overview page')}
            </div>
        </section>`;
        return res.send(layout({ title: 'System', active: 'system', username, unread, body }));
    } catch (error) {
        console.error('Developer system page error:', error);
        if (!res.headersSent) return res.status(500).send('The system page is unavailable. Please try again later.');
    }
}
