export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res);
        if (!username) return;
        await store.initialize();
        const { escapeHtml, formatDate, layout, notice, badge, meter } = devUi;

        if (req.method === 'POST') {
            if (req.body?.action === 'set-limit') {
                try {
                    await store.updateDeveloperUserLimit(req.body?.limit, username);
                    return res.redirect(303, '/develop/accounts?saved=1');
                } catch (error) {
                    if (error instanceof TypeError) {
                        return res.redirect(303, '/develop/accounts?' + new URLSearchParams({ error: error.message }));
                    }
                    throw error;
                }
            }
            return res.status(400).send('That account action is not valid.');
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const statuses = ['all', 'locked', 'awaiting', 'disabled', 'unverified'];
        const status = statuses.includes(req.query.status) ? req.query.status : 'all';
        const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
        const [capacity, users, unread] = await Promise.all([
            store.getUserCapacity(),
            store.getDeveloperUsers({ query, status }),
            store.countUnreadNotifications('developer')
        ]);
        const percent = capacity.effectiveLimit ? capacity.total / capacity.effectiveLimit * 100 : 0;
        const rows = users.length
            ? users.map(user => `<tr>
                <td><strong>${escapeHtml(user.username)}</strong><small>${escapeHtml(user.university_index_no || '')}</small></td>
                <td>${escapeHtml(user.university_email || '—')}</td>
                <td>${escapeHtml(user.university || '—')}<small>${escapeHtml(user.department || '')}</small></td>
                <td>${user.account_locked ? badge('locked', 'danger') : !user.account_approved ? badge('awaiting approval', 'warn') : !user.account_active ? badge('disabled', 'neutral') : badge('active', 'ok')}
                    ${user.email_verified ? '' : badge('unverified', 'warn')}</td>
                <td>${escapeHtml(String(user.failed_login_count || 0))}</td>
                <td>${escapeHtml(formatDate(user.created_at))}</td></tr>`).join('')
            : '<tr><td colspan="6" class="developer-empty">No accounts match.</td></tr>';

        const savedNotice = req.query.saved === '1' ? notice('Account limit saved. Admins have been notified.')
            : typeof req.query.error === 'string' ? notice(req.query.error.slice(0, 200), 'error') : '';
        const body = `
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">CAPACITY</p><h2>Student account limit</h2></div></div>
            ${savedNotice}
            <div class="developer-grid">
                <article class="developer-card">
                    <p class="developer-big-number">${escapeHtml(String(capacity.total))}<span> / ${capacity.effectiveLimit ? escapeHtml(String(capacity.effectiveLimit)) : 'no limit'}</span></p>
                    ${capacity.effectiveLimit ? meter(percent, 'Accounts used') : ''}
                    <p class="developer-caption">${capacity.effectiveLimit ? escapeHtml(String(capacity.remaining)) + ' places remaining.' : 'Anyone can still register.'}
                        Admin limit: ${capacity.adminLimit ? escapeHtml(String(capacity.adminLimit)) : 'none'} ·
                        Developer limit: ${capacity.developerLimit ? escapeHtml(String(capacity.developerLimit)) : 'none'}.
                        When both are set, the lower one is enforced.</p>
                </article>
                <article class="developer-card">
                    <form action="/develop/accounts" method="POST" class="developer-settings-form">
                        <input type="hidden" name="action" value="set-limit">
                        <label class="developer-message-label" for="limit">Developer-enforced limit (0 = none)
                            <input id="limit" name="limit" type="number" min="0" max="10000000" step="1" value="${escapeHtml(String(capacity.developerLimit))}" required>
                            <small>While this is above 0, admins can see the limit but cannot change it. Admins are notified when you change it, when it is nearly full and when sign-ups are refused. Existing accounts are never removed.</small>
                        </label>
                        <div class="developer-form-footer"><span></span><button class="admin-button" type="submit">Save limit</button></div>
                    </form>
                </article>
            </div>
        </section>
        <section class="developer-section">
            <div class="developer-section-heading"><div><p class="developer-kicker">ALL ACCOUNTS</p><h2>Read-only account view</h2></div><p>${users.length >= 500 ? 'First 500 shown · narrow the search' : users.length + ' shown'}</p></div>
            <form class="developer-filter" method="GET" action="/develop/accounts">
                <label>Search<input type="search" name="q" value="${escapeHtml(query)}" maxlength="100" placeholder="Username, index number or email"></label>
                <label>Status<select name="status">${statuses.map(item => `<option value="${item}"${item === status ? ' selected' : ''}>${({ all: 'All', locked: 'Locked', awaiting: 'Awaiting approval', disabled: 'Disabled', unverified: 'Email not verified' })[item]}</option>`).join('')}</select></label>
                <button class="admin-button" type="submit">Filter</button>
            </form>
            <div class="developer-table-wrap"><table class="developer-table"><thead><tr><th>Student</th><th>Email</th><th>University</th><th>Status</th><th>Failed logins</th><th>Joined</th></tr></thead><tbody>${rows}</tbody></table></div>
        </section>`;
        return res.send(layout({ title: 'Accounts & limits', active: 'accounts', username, unread, body }));
    } catch (error) {
        console.error('Developer accounts page error:', error);
        if (!res.headersSent) return res.status(500).send('The accounts page is unavailable. Please try again later.');
    }
}
