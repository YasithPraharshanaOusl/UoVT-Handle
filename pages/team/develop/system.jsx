import { isDbSettingSet } from '../../../lib/db-env.js';

export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.console.use' });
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
        const has = name => isDbSettingSet(name, env);
        const smtpReady = Boolean(req.app.locals.mailService?.isConfigured?.());
        const devProblems = developerAuth.configurationProblems();
        const [adminDefaults, developerDefaults] = await Promise.all([store.staffCredentials.usingDefaults('admin'), store.staffCredentials.usingDefaults('developer')]);
        const checks = [
            ['Database connection', has('DATABASE_URL'), 'Set DATABASE_URL (the PostgreSQL connection string).', true],
            ['Database CA certificate', has('DB_CA_CERT') || has('DB_CA_CERT_FILE'), 'Optional: DB_CA_CERT, only when the database host uses its own certificate authority (see the provider\'s SSL settings).', false],
            ['E-mail delivery (SMTP)', smtpReady, 'OPTIONAL. Without it, sign-ups wait for admin approval and developer sign-in uses the verification token only. Keys: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, APP_BASE_URL.', false],
            ['Admin sign-in details chosen', !adminDefaults, 'The admin still signs in with the default from the server settings. They must choose their own at the next sign-in.', true],
            ['Developer sign-in details chosen', !developerDefaults, 'You still sign in with the default from the server settings. Open "My sign-in" and choose your own.', true],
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
            ${sectionHead('Live check', 'Are the databases answering right now?')}
            <div class="dev-card" id="dev-health">
                <ul class="dev-checklist">
                    <li><div class="dev-check-text"><strong>Main database (MySQL / MariaDB or PostgreSQL)</strong><small data-health-time="postgres">Not checked yet</small></div><span class="dev-badge is-neutral" data-health="postgres">not checked</span></li>
                    <li><div class="dev-check-text"><strong>MongoDB (optional support chat store)</strong><small data-health-time="mongo">Not checked yet</small></div><span class="dev-badge is-neutral" data-health="mongo">not checked</span></li>
                    <li><div class="dev-check-text"><strong>Redis (cache and backup copy)</strong><small data-health-time="redis">Not checked yet</small></div><span class="dev-badge is-neutral" data-health="redis">not checked</span></li>
                </ul>
                <p><button type="button" class="dev-btn" id="dev-health-run">Run live check</button> <small id="dev-health-note">Each service gets one small question. Nothing is changed.</small></p>
            </div>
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
        const script = `<script>
(function () {
    var button = document.getElementById('dev-health-run');
    if (!button) return;
    var tone = { ok: 'ok', slow: 'warn', down: 'danger', off: 'neutral' };
    var label = { ok: 'answering', slow: 'slow', down: 'not answering', off: 'not set up' };
    function show(name, info) {
        var badge = document.querySelector('[data-health="' + name + '"]');
        var time = document.querySelector('[data-health-time="' + name + '"]');
        var status = info && label[info.status] ? info.status : 'down';
        if (badge) { badge.className = 'dev-badge is-' + tone[status]; badge.textContent = label[status]; }
        if (time) time.textContent = status === 'off' ? 'Not configured' : (info && typeof info.ms === 'number' ? info.ms + ' ms' : '') + (info && info.code ? ' (' + info.code + ')' : '');
    }
    button.addEventListener('click', function () {
        button.disabled = true;
        document.getElementById('dev-health-note').textContent = 'Checking...';
        fetch('/team/develop/health', { credentials: 'same-origin', cache: 'no-store' })
            .then(function (response) { return response.json(); })
            .then(function (report) {
                if (!report || !report.services) throw new Error('no report');
                ['postgres', 'mongo', 'redis'].forEach(function (name) { show(name, report.services[name]); });
                document.getElementById('dev-health-note').textContent = 'Checked at ' + new Date(report.checkedAt).toLocaleTimeString() + '.';
            })
            .catch(function () { document.getElementById('dev-health-note').textContent = 'The check could not run. Sign in again and retry.'; })
            .then(function () { button.disabled = false; });
    });
})();
</script>`;
        return res.send(layout({
            title: 'System',
            subtitle: 'Environment checks, live sessions and server runtime.',
            active: 'system', username, unread, body, script
        }));
    } catch (error) {
        console.error('Developer system page error:', error);
        if (!res.headersSent) return res.status(500).send('The system page is unavailable. Please try again later.');
    }
}
