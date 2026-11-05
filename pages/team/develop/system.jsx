export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, formatBytes, formatDuration, layout, badge, statCard, sectionHead, icon } = devUi;

        const [overview, settings, capacity, unread] = await Promise.all([
            store.getSystemOverview(),
            store.getSystemSettings(),
            store.getUserCapacity(),
            store.countUnreadNotifications('developer')
        ]);
        const env = process.env;
        const has = name => Boolean(env[name]);
        const smtpReady = Boolean(req.app.locals.mailService?.isConfigured?.());
        const devProblems = developerAuth.configurationProblems();
        const checks = [
            ['Database connection', has('SUPABASE_DB_CONNECTION_STRING') || has('SUPABASE_DB_URL') || has('DATABASE_URL'), 'Set SUPABASE_DB_CONNECTION_STRING.', true],
            ['Database CA certificate', has('SUPABASE_DB_CA_CERT'), 'Optional: SUPABASE_DB_CA_CERT from Supabase → Database → SSL configuration.', false],
            ['E-mail delivery (SMTP)', smtpReady, 'OPTIONAL. Without it, sign-ups wait for admin approval and developer sign-in uses the verification token only. Keys: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, APP_BASE_URL.', false],
            ['Developer credentials', devProblems.length === 0, devProblems.join(' ') || '', true],
            ['Developer e-mailed code', has('DEV_EMAIL'), 'Set DEV_EMAIL to require a one-time code on every developer sign-in.', false],
            ['Admin credentials', has('ADMIN_USERNAME') && has('ADMIN_PASSWORD'), 'Set ADMIN_USERNAME and ADMIN_PASSWORD.', true],
            ['Security hash secret', has('SECURITY_HASH_SECRET'), 'Optional: set SECURITY_HASH_SECRET to a long random string (a private fallback is used otherwise).', false],
            ['HTTPS base URL', /^https:/.test(env.APP_BASE_URL || (env.VERCEL_URL ? 'https://x' : '')), 'Set APP_BASE_URL to the public https:// address.', Boolean(env.VERCEL || env.NODE_ENV === 'production')],
            ['Legacy Redis import', has('UPSTASH_REDIS_REST_URL') && has('UPSTASH_REDIS_REST_TOKEN'), 'Only needed to import data from the old Redis store; safe to remove afterwards.', false]
        ];
        const readyCount = checks.filter(([, ok]) => ok).length;
        const missingRequired = checks.filter(([, ok, , required]) => !ok && required).length;
        const checkItems = checks.map(([label, ok, hint, required]) => {
            const state = ok ? 'ok' : required ? 'danger' : 'neutral';
            return `<li>
                <span class="dev-check-icon is-${state}">${icon(ok ? 'check' : required ? 'alert' : 'sliders', 16)}</span>
                <div class="dev-check-text"><strong>${escapeHtml(label)}</strong>${ok || !hint ? '' : `<small>${escapeHtml(hint)}</small>`}</div>
                ${ok ? badge('configured', 'ok') : badge(required ? 'missing' : 'not set', required ? 'danger' : 'neutral')}</li>`;
        }).join('');

        const memory = process.memoryUsage();
        const stat = (label, value, hint, iconName, tone) => statCard({ label, value: String(value), hint: String(hint ?? ''), icon: iconName, tone });
        const body = `
        <section class="dev-section">
            ${sectionHead('Accounts', 'Platform at a glance')}
            <div class="dev-stats">
                ${stat('Students', overview.total_users, capacity.effectiveLimit ? capacity.effectiveLimit + ' account limit' : 'No account limit', 'users', 'blue')}
                ${stat('Locked', overview.locked_users, 'Waiting for admin approval', 'lock', 'amber')}
                ${stat('Awaiting approval', overview.awaiting_approval_users, settings.requireAdminApproval ? 'Admin approval is required for new accounts' : 'New accounts activate immediately', 'userCheck', 'violet')}
                ${stat('Disabled', overview.disabled_users, 'Turned off by an admin', 'ban', 'red')}
                ${stat('Email not verified', overview.unverified_users, settings.emailVerificationRequired ? 'Cannot sign in yet' : 'Verification optional', 'mail', 'amber')}
                ${stat('Pending campus requests', overview.pending_org_requests, 'Waiting for admin review', 'layers', 'teal')}
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Activity', 'Sessions, content and protection')}
            <div class="dev-stats">
                ${stat('Student sessions', overview.student_sessions, 'Signed in right now (24h sessions)', 'users', 'green')}
                ${stat('Admin sessions', overview.admin_sessions, '8 hour sessions', 'key', 'blue')}
                ${stat('Developer sessions', overview.developer_sessions, 'Only one allowed at a time', 'server', 'violet')}
                ${stat('Active resources', overview.active_resources, overview.inactive_resources + ' deactivated', 'book', 'teal')}
                ${stat('Blocked devices', overview.blocked_devices, overview.throttled_identities + ' sources cooling down', 'ban', 'red')}
                ${stat('Failed sign-ins (24h)', overview.failed_logins_24h, overview.events_24h + ' security events in 24h', 'shield', 'amber')}
                ${stat('Admin notifications', overview.unread_admin_notifications, 'Unread by the admins', 'bell', 'blue')}
                ${stat('Translator phrases', overview.translations, 'Language settings entries', 'globe', 'teal')}
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Configuration', 'Environment readiness', `${badge(readyCount + ' of ' + checks.length + ' configured', missingRequired ? 'danger' : 'ok')} Only whether a value exists is shown, never the value.`)}
            <div class="dev-card"><ul class="dev-checklist">${checkItems}</ul></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Runtime', 'Server')}
            <div class="dev-stats">
                ${stat('Node.js', process.version, process.platform, 'server', 'green')}
                ${stat('Environment', env.VERCEL ? 'Vercel' : 'Self-hosted', env.NODE_ENV || 'NODE_ENV not set', 'globe', 'blue')}
                ${stat('Process uptime', formatDuration(process.uptime()), 'Serverless hosts restart often', 'clock', 'violet')}
                ${stat('Memory', formatBytes(memory.rss), 'Heap ' + formatBytes(memory.heapUsed), 'activity', 'teal')}
                ${stat('Maintenance', settings.maintenanceMode ? 'ON' : 'Off', 'Change it on the Overview page', 'sliders', settings.maintenanceMode ? 'amber' : 'green')}
                ${stat('Email verification', settings.emailVerificationRequired ? 'Required' : 'Optional', 'Change it on the Overview page', 'mail', 'blue')}
            </div>
        </section>`;
        return res.send(layout({
            title: 'System',
            subtitle: 'Environment checks, live sessions and server runtime.',
            active: 'system', username, unread, body
        }));
    } catch (error) {
        console.error('Developer system page error:', error);
        if (!res.headersSent) return res.status(500).send('The system page is unavailable. Please try again later.');
    }
}
