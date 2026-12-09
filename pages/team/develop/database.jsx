export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.database.view' });
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, formatBytes, formatDuration, layout, badge, meter, statCard, sectionHead, getDatabasePlan } = devUi;

        const started = Date.now();
        const [metrics, capacity, unread] = await Promise.all([
            store.getDatabaseMetrics(),
            store.getUserCapacity(),
            store.countUnreadNotifications('developer')
        ]);
        const latency = Date.now() - started;
        const plan = getDatabasePlan();
        const limitBytes = plan.limitMb * 1024 * 1024;
        const usedBytes = Number(metrics.database_size_bytes);
        const percent = usedBytes / limitBytes * 100;
        const freeBytes = Math.max(0, limitBytes - usedBytes);

        // Rough guide only: how much space one student account needs (profile row, sessions, tokens, indexes).
        const perUserBytes = metrics.account_count > 0
            ? Math.max(4096, Number(metrics.per_user_bytes) / metrics.account_count)
            : 8192;
        const accountsThatFit = Math.floor(freeBytes / perUserBytes);
        const connectionPercent = metrics.current_connections / metrics.max_connections * 100;

        const state = percent >= 100 ? ['Limit reached', 'danger'] : percent >= 90 ? ['Almost full', 'danger'] : percent >= 70 ? ['Getting full', 'warn'] : ['Healthy', 'ok'];
        const advice = [];
        if (percent >= 70) {
            advice.push(plan.paid
                ? 'Disk is above 70%. Paid plans keep running, but extra disk is billed per GB.'
                : 'The Free plan stops accepting writes when the 500 MB limit is exceeded (the database becomes read-only). Delete old data or upgrade to Pro before that happens.');
        }
        if (!plan.configured) advice.push('Set DB_PLAN (free, pro, team or custom) in the environment so this page uses your real limits. Your plan is in the database provider\'s billing page.');
        if (connectionPercent >= 70) advice.push('Connections are nearly exhausted. On Vercel use the pooled connection string (transaction pooler, port 6543) in DATABASE_URL.');
        advice.push('Egress (data sent out) and API traffic are only visible in the database provider\'s dashboard (usage page); the database connection cannot measure them.');

        const tableRows = metrics.tables.map(table => `<tr>
            <td><code>${escapeHtml(table.table_name)}</code></td>
            <td>${escapeHtml(formatBytes(table.total_bytes))}</td>
            <td>${escapeHtml(new Intl.NumberFormat().format(Number(table.estimated_rows)))}</td>
            <td style="min-width:160px">${meter(usedBytes ? Number(table.total_bytes) / usedBytes * 100 : 0, table.table_name + ' share')}</td></tr>`).join('');

        const gaugeTone = percent >= 90 ? 'is-danger' : percent >= 70 ? 'is-warn' : '';
        const gaugeValue = Math.max(0, Math.min(100, percent));

        const body = `
        <section class="dev-section">
            ${sectionHead('Storage', `Database usage ${badge(state[0], state[1])}`, `Plan: <strong>${escapeHtml(plan.label)}</strong>${plan.configured ? '' : ' (assumed)'} · limit ${escapeHtml(formatBytes(limitBytes))}`)}
            <div class="dev-card">
                <div class="dev-usage">
                    <div class="dev-gauge ${gaugeTone}" style="--p:${gaugeValue.toFixed(1)}" role="img" aria-label="${percent.toFixed(1)} percent of the database limit used">
                        <div><strong>${percent.toFixed(1)}%</strong><span>used</span></div>
                    </div>
                    <div class="dev-usage-text">
                        <p class="dev-big-number">${escapeHtml(formatBytes(usedBytes))}<span> of ${escapeHtml(formatBytes(limitBytes))}</span></p>
                        ${meter(percent, 'Database size')}
                        <p class="dev-caption">${escapeHtml(formatBytes(freeBytes))} left. Room for roughly <strong>${escapeHtml(new Intl.NumberFormat().format(accountsThatFit))}</strong> more student accounts at the current per-account size (a rough estimate, not a guarantee).
                            ${capacity.effectiveLimit ? `The configured account limit is ${escapeHtml(String(capacity.effectiveLimit))}.` : ''}</p>
                    </div>
                </div>
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Health', 'Connections and speed')}
            <div class="dev-stats">
                ${statCard({ label: 'Connections', value: `${metrics.current_connections} / ${metrics.max_connections}`, hint: "Database-wide, includes the host's own services", icon: 'activity', tone: connectionPercent >= 70 ? 'amber' : 'green', extra: meter(connectionPercent, 'Connections') })}
                ${statCard({ label: 'Query round trip', value: `${latency} ms`, hint: 'Measured for this page', icon: 'clock', tone: 'blue' })}
                ${statCard({ label: 'Database uptime', value: formatDuration(metrics.uptime_seconds), hint: String(metrics.server_version).split(' ').slice(0, 2).join(' '), icon: 'server', tone: 'teal' })}
                ${statCard({ label: 'Tables', value: String(metrics.public_table_count), hint: `${metrics.account_count} accounts · ${metrics.resource_count} resources · ${metrics.active_session_count} live sessions`, icon: 'layers', tone: 'violet' })}
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Plan limits', 'What your plan allows')}
            <div class="dev-card dev-prose"><ul>
                <li>${escapeHtml(plan.note)}${plan.paid ? '' : ' Upgrade to Pro, or keep a scheduled request alive, if the portal must always answer.'}</li>
                <li><strong>Free:</strong> 500 MB database, 5 GB egress. <strong>Pro (from $25/month):</strong> 8 GB disk, 250 GB egress, never paused. Check <a href="https://supabase.com/pricing" target="_blank" rel="noopener noreferrer">supabase.com/pricing</a> for current numbers.</li>
                ${advice.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
            </ul></div>
        </section>

        <section class="dev-section">
            ${sectionHead('Backups', 'Backups and exports')}
            <div class="dev-card dev-prose">
                <p>Exports are generated as bounded, masked snapshots to avoid runaway serverless memory use. Sensitive columns such as passwords and tokens are replaced with <code>[hidden]</code>. A Vercel cron runs the same snapshot daily when <code>CRON_SECRET</code> and Upstash Redis are configured, retaining the latest copy for seven days.</p>
                <p><strong>Support chat:</strong> conversations and messages are stored in MongoDB (Atlas), not in this database, so they are not part of these exports or of the table list below. Back them up from the Atlas dashboard.</p>
                <div class="dev-btn-row">
                    <a class="dev-btn" href="/team/develop/api/backup?format=json">Download JSON backup</a>
                    <a class="dev-btn is-ghost" href="/team/develop/api/backup?format=csv">Download CSV backup</a>
                    <a class="dev-btn is-ghost" href="/team/develop/api/export?table=portal_users&format=csv">Export users</a>
                    <a class="dev-btn is-ghost" href="/team/develop/api/export?table=portal_resources&format=csv">Export resources</a>
                </div>
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('Breakdown', 'Largest tables', 'Includes indexes · row counts are estimates')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Database tables, their size and rows</caption><thead><tr><th scope="col">Table</th><th scope="col">Size</th><th scope="col">Rows</th><th scope="col">Share of database</th></tr></thead><tbody>${tableRows}</tbody></table></div>
        </section>`;
        return res.send(layout({
            title: 'Database & limits',
            subtitle: 'Storage, connections and the biggest tables in the database.',
            active: 'database', username, unread, body
        }));
    } catch (error) {
        console.error('Developer database page error:', error);
        if (!res.headersSent) return res.status(500).send('The database page is unavailable. Please try again later.');
    }
}
