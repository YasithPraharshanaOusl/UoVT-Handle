// /team/develop/hall — "Hacker hall": who has walked into the hacker trap (see lib/hacker-trap.js).
// Block / unblock buttons post to /team/develop/security (same actions as the Security centre).
export default async function (req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.console.use' });
        if (!username) return;
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const { escapeHtml, formatDate, layout, badge, statCard, sectionHead, emptyRow } = devUi;
        const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
        const [hall, overview, unread] = await Promise.all([store.getTrapHall(days), store.getSecurityOverview(), store.countUnreadNotifications('developer')]);
        const blockedSet = new Set(overview.blockedDevices.map(item => item.device_hash));
        const ref = hash => escapeHtml(String(hash || '').slice(0, 8)) || '—';
        const postForm = (action, deviceHash, label, className) => `<form action="/team/develop/security" method="POST"><input type="hidden" name="action" value="${action}"><input type="hidden" name="deviceHash" value="${escapeHtml(deviceHash)}"><input type="hidden" name="reason" value="Blocked from the Hacker hall"><button class="${className}" type="submit">${label}</button></form>`;

        const sourceRows = hall.sources.length ? hall.sources.map((item, index) => `<tr>
            <td>${index + 1}</td>
            <td><code>${escapeHtml(String(item.source || '').replace(/^ip:/, ''))}</code><small>${item.devices} device${item.devices === 1 ? '' : 's'}</small></td>
            <td><strong>${item.hits}</strong></td>
            <td>${(item.samples || []).map(sample => `<code>${escapeHtml(sample)}</code>`).join('<br>')}</td>
            <td>${escapeHtml(formatDate(item.first_seen))}<small>to ${escapeHtml(formatDate(item.last_seen))}</small></td>
            <td>${item.last_device ? (blockedSet.has(item.last_device)
                ? `${badge('blocked', 'danger')} ${postForm('unblock-device', item.last_device, 'Unblock', 'dev-btn is-ghost is-small')}`
                : postForm('block-device', item.last_device, 'Block device', 'dev-btn is-danger is-small')) : '—'}</td></tr>`).join('')
            : emptyRow(6, 'Nobody has touched the trap in this period.');
        const pathRows = hall.paths.length ? hall.paths.map(item => `<tr><td><code>${escapeHtml(item.path || '')}</code></td><td>${item.hits}</td></tr>`).join('') : emptyRow(2, 'No probes yet.');
        const periods = [7, 30, 90].map(n => `<a class="dev-btn ${n === days ? '' : 'is-ghost '}is-small" href="/team/develop/hall?days=${n}">${n} days</a>`).join(' ');

        const body = `
        <section class="dev-section"><div class="dev-stats">
            ${statCard({ label: 'Trap hits (24 h)', value: String(hall.totals.hits_24h), hint: 'Scanner and bot requests', icon: 'activity', tone: 'red' })}
            ${statCard({ label: `Trap hits (${days} d)`, value: String(hall.totals.hits_period), hint: 'All probes and attack strings', icon: 'shield', tone: 'amber' })}
            ${statCard({ label: 'Different sources', value: String(hall.totals.sources), hint: 'Network addresses (shown only as a short code)', icon: 'monitor', tone: 'blue' })}
            ${statCard({ label: 'Devices blocked by trap', value: String(hall.totals.blocked), hint: 'Unblock them in Security', icon: 'ban', tone: 'violet' })}
        </div></section>
        <section class="dev-section">
            ${sectionHead('How the trap works', 'Bait paths and attack strings', periods)}
            <div class="dev-info-grid">
                <article class="dev-info-card"><h3>Bait</h3><p>Requests for pages this site never had (<code>/wp-login.php</code>, <code>/.env</code>, <code>/phpmyadmin</code>, any <code>.php</code> file, and bait folders listed in robots.txt) are logged and answered 404 after a short delay.</p></article>
                <article class="dev-info-card"><h3>Attack strings</h3><p>Addresses containing <code>../</code>, <code>/etc/passwd</code>, script tags or SQL tricks get a 400 and are logged too.</p></article>
                <article class="dev-info-card"><h3>Escalation</h3><p>4 hits jail the network address for visitors with no cookie (5 min, then longer). 3 hits from one device block that device. Students who already use the site are not affected.</p></article>
            </div>
        </section>
        <section class="dev-section">
            ${sectionHead('Hacker hall', `Top sources, last ${days} days`, 'Most active first')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Request sources</caption><thead><tr><th scope="col">#</th><th scope="col">Source</th><th scope="col">Hits</th><th scope="col">Latest requests</th><th scope="col">When</th><th scope="col">Device</th></tr></thead><tbody>${sourceRows}</tbody></table></div>
        </section>
        <section class="dev-section">
            ${sectionHead('Most probed paths', 'What attackers look for')}
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Most requested paths</caption><thead><tr><th scope="col">Path</th><th scope="col">Hits</th></tr></thead><tbody>${pathRows}</tbody></table></div>
        </section>`;
        return res.send(layout({ title: 'Hacker hall', subtitle: 'Scanners and bots caught by the hacker trap.', active: 'hall', username, unread, body, notice: '' }));
    } catch (error) {
        console.error('Hacker hall page error:', error);
        if (!res.headersSent) return res.status(500).send('The hacker hall is unavailable. Please try again later.');
    }
}
