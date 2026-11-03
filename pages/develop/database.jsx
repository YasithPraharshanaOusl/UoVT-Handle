export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, formatBytes, formatDuration, layout, badge, meter, getDatabasePlan } = devUi;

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
        if (!plan.paid) advice.push('Free projects pause after one week without activity. Upgrade to Pro, or keep a scheduled request alive, if the portal must always answer.');
        if (!plan.configured) advice.push('Set SUPABASE_PLAN (free, pro, team or custom) in the environment so this page uses your real limits. Plan: Supabase dashboard → Organization → Billing.');
        if (connectionPercent >= 70) advice.push('Connections are nearly exhausted. On Vercel use the Supabase pooled connection string (port 6543) in SUPABASE_DB_CONNECTION_STRING.');
        advice.push('Egress (data sent out) and API traffic are only visible in the Supabase dashboard → Project → Usage; the database connection cannot measure them.');

        const tableRows = metrics.tables.map(table => `<tr>
            <td><code>${escapeHtml(table.table_name)}</code></td>
            <td>${escapeHtml(formatBytes(table.total_bytes))}</td>
            <td>${escapeHtml(new Intl.NumberFormat().format(Number(table.estimated_rows)))}</td>
            <td>${meter(usedBytes ? Number(table.total_bytes) / usedBytes * 100 : 0, table.table_name + ' share')}</td></tr>`).join('');

        const body = `
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">STORAGE</p><h2>Database usage ${badge(state[0], state[1])}</h2></div>
                <p>Plan: <strong>${escapeHtml(plan.label)}</strong>${plan.configured ? '' : ' (assumed)'} · limit ${escapeHtml(formatBytes(limitBytes))}</p></div>
            <div class="developer-card">
                <p class="developer-big-number">${escapeHtml(formatBytes(usedBytes))}<span> of ${escapeHtml(formatBytes(limitBytes))} (${percent.toFixed(1)}%)</span></p>
                ${meter(percent, 'Database size')}
                <p class="developer-caption">${escapeHtml(formatBytes(freeBytes))} left. Room for roughly <strong>${escapeHtml(new Intl.NumberFormat().format(accountsThatFit))}</strong> more student accounts at current per-account size (a rough estimate, not a guarantee).
                    ${capacity.effectiveLimit ? `The configured account limit is ${escapeHtml(String(capacity.effectiveLimit))}.` : ''}</p>
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-stat-grid">
                <article class="developer-stat"><span>Connections</span><strong>${metrics.current_connections} / ${metrics.max_connections}</strong>${meter(connectionPercent, 'Connections')}<small>Database-wide, includes Supabase's own services</small></article>
                <article class="developer-stat"><span>Query round trip</span><strong>${latency} ms</strong><small>Measured for this page</small></article>
                <article class="developer-stat"><span>Database uptime</span><strong>${escapeHtml(formatDuration(metrics.uptime_seconds))}</strong><small>${escapeHtml(String(metrics.server_version).split(' ').slice(0, 2).join(' '))}</small></article>
                <article class="developer-stat"><span>Tables</span><strong>${metrics.public_table_count}</strong><small>${metrics.account_count} accounts · ${metrics.resource_count} resources · ${metrics.active_session_count} live sessions</small></article>
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">PLAN LIMITS</p><h2>What your plan allows</h2></div></div>
            <div class="developer-card developer-prose"><ul>
                <li>${escapeHtml(plan.note)}</li>
                <li><strong>Free:</strong> 500 MB database, 5 GB egress, paused after 1 week idle. <strong>Pro (from $25/month):</strong> 8 GB disk, 250 GB egress, never paused. Check <a href="https://supabase.com/pricing" target="_blank" rel="noopener noreferrer">supabase.com/pricing</a> for current numbers.</li>
                ${advice.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
            </ul></div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">BREAKDOWN</p><h2>Largest tables</h2></div><p>Includes indexes · row counts are estimates</p></div>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Table</th><th>Size</th><th>Rows</th><th>Share of database</th></tr></thead><tbody>${tableRows}</tbody></table></div>
        </section>`;
        return res.send(layout({ title: 'Database & limits', active: 'database', username, unread, body }));
    } catch (error) {
        console.error('Developer database page error:', error);
        if (!res.headersSent) return res.status(500).send('The database page is unavailable. Please try again later.');
    }
}
