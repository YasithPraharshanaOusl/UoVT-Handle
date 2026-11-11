import { escapeHtml } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar } from '../../../lib/admin-layout.js';

export default async function (req, res) {
    const store = req.app.locals.portalStore;
    if (!await adminMay(req, store, 'admin.sessions.manage')) return res.redirect(302, '/team/admin/login');
    await store.initialize();
    const username = (await adminUsername(req.app.locals.portalStore) || 'admin');
    const token = getToken(req);
    let message = '';
    if (req.method === 'POST') {
        if (req.body?.action === 'logout-all') {
            const count = await store.deleteOtherPanelSessions('admin', username, token);
            return res.redirect(303, `/team/admin/sessions?count=${count}`);
        }
        if (req.body?.action === 'logout-one') {
            const hash = typeof req.body?.tokenHash === 'string' ? req.body.tokenHash : '';
            const sessions = await store.getPanelSessions('admin', username, token);
            const target = sessions.find(session => session.token_hash === hash);
            if (!target || target.is_current || !await store.deletePanelSessionHash('admin', username, hash)) {
                return res.status(400).send('That session cannot be terminated.');
            }
            return res.redirect(303, '/team/admin/sessions?count=1');
        }
        return res.status(400).send('Unknown session action.');
    }
    const sessions = await store.getPanelSessions('admin', username, token);
    if (/^\d+$/.test(String(req.query?.count || ''))) message = `${req.query.count} remote session(s) terminated.`;
    const rows = sessions.length ? sessions.map(session => `<li class="admin-session-row">
        <div><strong>${session.is_current ? 'This device' : 'Remote device'}</strong>
        <small>${escapeHtml(session.user_agent || 'Unknown browser')} · Signed in ${escapeHtml(new Date(session.created_at).toLocaleString())}</small></div>
        ${session.is_current ? '<span class="admin-status is-active">Current</span>' : `<form method="POST"><input type="hidden" name="action" value="logout-one"><input type="hidden" name="tokenHash" value="${escapeHtml(session.token_hash)}"><button class="admin-secondary-button" type="submit">Terminate</button></form>`}
    </li>`).join('') : '<li class="admin-empty-state">Nothing here yet. Active sign-ins will show up in this list.</li>';
    return res.send(`<!doctype html><html lang="en"><head>${adminHead('Active sessions')}</head><body>${adminTopbar('sessions')}
    <main id="admin-main" tabindex="-1" class="admin-container"><h1>Active sessions</h1><p class="admin-page-intro">Review admin logins and terminate devices you no longer trust.</p>
    ${message ? `<div class="admin-alert success" role="status">${escapeHtml(message)}</div>` : ''}
    <section class="admin-management-card"><ul class="admin-session-list">${rows}</ul>
    <form method="POST"><input type="hidden" name="action" value="logout-all"><button class="admin-danger-button" type="submit">Terminate all other sessions</button></form></section></main>
    </body></html>`);
}

function getToken(req) {
    const cookie = (req.headers?.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith('adminSessionToken='));
    return cookie ? cookie.slice('adminSessionToken='.length) : '';
}
