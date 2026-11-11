export default async function(req, res) {
    try {
        const { portalStore: store, developerAuth, devUi } = req.app.locals;
        const username = await developerAuth.require(req, res, { capability: 'developer.accounts.view' });
        if (!username) return;
        await store.initialize();
        const { escapeHtml, formatDate, layout, notice, badge, meter, sectionHead, emptyRow } = devUi;

        if (req.method === 'POST') {
            if (req.body?.action === 'set-limit') {
                try {
                    await store.updateDeveloperUserLimit(req.body?.limit, username);
                    return res.redirect(303, '/team/develop/accounts?saved=1');
                } catch (error) {
                    if (error instanceof TypeError) {
                        return res.redirect(303, '/team/develop/accounts?' + new URLSearchParams({ error: error.message }));
                    }
                    throw error;
                }
            }
            return res.status(400).send('That account action is not valid.');
        }
        if (req.method !== 'GET') return res.status(405).send('Method not allowed.');

        const statuses = ['all', 'locked', 'awaiting', 'disabled', 'unverified'];
        const statusLabels = { all: 'All', locked: 'Locked', awaiting: 'Awaiting approval', disabled: 'Disabled', unverified: 'Email not verified' };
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
            : emptyRow(6, 'No accounts match.');

        const savedNotice = req.query.saved === '1' ? notice('Account limit saved. Admins have been notified.')
            : typeof req.query.error === 'string' ? notice(req.query.error.slice(0, 200), 'error') : '';
        const limitText = capacity.effectiveLimit ? escapeHtml(String(capacity.effectiveLimit)) : 'no limit';

        const body = `
        <section class="dev-section">
            ${sectionHead('Capacity', 'Student account limit')}
            ${savedNotice}
            <div class="dev-grid-equal">
                <article class="dev-card">
                    <p class="dev-big-number">${escapeHtml(String(capacity.total))}<span> / ${limitText}</span></p>
                    ${capacity.effectiveLimit ? meter(percent, 'Accounts used') : ''}
                    <p class="dev-caption">${capacity.effectiveLimit ? escapeHtml(String(capacity.remaining)) + ' places remaining.' : 'Anyone can still register.'}
                        Admin limit: ${capacity.adminLimit ? escapeHtml(String(capacity.adminLimit)) : 'none'} ·
                        Developer limit: ${capacity.developerLimit ? escapeHtml(String(capacity.developerLimit)) : 'none'}.
                        When both are set, the lower one is enforced.</p>
                </article>
                <article class="dev-card">
                    <form action="/team/develop/accounts" method="POST">
                        <input type="hidden" name="action" value="set-limit">
                        <label class="dev-field" for="limit">Developer-enforced limit (0 = none)
                            <input class="dev-input" id="limit" name="limit" type="number" min="0" max="10000000" step="1" value="${escapeHtml(String(capacity.developerLimit))}" required>
                            <small>While this is above 0, admins can see the limit but cannot change it. Admins are notified when you change it, when it is nearly full and when sign-ups are refused. Existing accounts are never removed.</small>
                        </label>
                        <div class="dev-form-footer"><span></span><button class="dev-btn" type="submit">Save limit</button></div>
                    </form>
                </article>
            </div>
        </section>

        <section class="dev-section">
            ${sectionHead('All accounts', 'Read-only account view', users.length >= 500 ? 'First 500 shown · narrow the search' : users.length + ' shown')}
            <form class="dev-filter" method="GET" action="/team/develop/accounts">
                <label class="dev-field">Search<input class="dev-input" type="search" name="q" value="${escapeHtml(query)}" maxlength="100" placeholder="Username, index number or email"></label>
                <label class="dev-field">Status<select class="dev-select" name="status">${statuses.map(item => `<option value="${item}"${item === status ? ' selected' : ''}>${statusLabels[item]}</option>`).join('')}</select></label>
                <button class="dev-btn" type="submit">Filter</button>
            </form>
            <div class="dev-table-wrap"><table class="dev-table"><caption class="admin-sr-only">Student accounts</caption><thead><tr><th scope="col">Student</th><th scope="col">Email</th><th scope="col">University</th><th scope="col">Status</th><th scope="col">Failed logins</th><th scope="col">Joined</th></tr></thead><tbody>${rows}</tbody></table></div>
        </section>`;
        return res.send(layout({
            title: 'Accounts & limits',
            subtitle: 'Control sign-up capacity and look up any student account.',
            active: 'accounts', username, unread, body
        }));
    } catch (error) {
        console.error('Developer accounts page error:', error);
        if (!res.headersSent) return res.status(500).send('The accounts page is unavailable. Please try again later.');
    }
}
