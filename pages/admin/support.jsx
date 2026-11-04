import { escapeHtml } from '../../lib/html.js';
import { isAdminAuthenticated } from '../../lib/admin-auth.js';
import { adminHead, adminTopbar } from '../../lib/admin-layout.js';

export default async function(req, res) {
    const store = req.app.locals.portalStore;
    if (!await isAdminAuthenticated(req, store)) return res.redirect(302, '/admin/login');
    if (!['GET', 'POST'].includes(req.method)) return res.status(405).send('Method not allowed.');

    await store.initialize();
    let message = '';
    let messageType = 'success';
    if (req.method === 'POST') {
        const enabled = req.body?.supportBotEnabled;
        if (!['true', 'false'].includes(enabled)) {
            message = 'Choose a valid support bot status.';
            messageType = 'error';
        } else {
            await store.updateSystemSettings({ supportBotEnabled: enabled === 'true' }, process.env.ADMIN_USERNAME || 'admin');
            await store.recordSecurityEvent({
                eventType: 'support_bot_settings_changed',
                actor: process.env.ADMIN_USERNAME || 'admin',
                detail: `Admin set support bot to ${enabled === 'true' ? 'enabled' : 'paused'}.`
            });
            message = 'Support bot status saved.';
        }
    }

    const settings = await store.getSystemSettings();
    const notice = message
        ? `<p class="admin-alert ${messageType}" role="${messageType === 'error' ? 'alert' : 'status'}">${escapeHtml(message)}</p>`
        : '';
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>${adminHead('Support bot')}</head>
<body>
    ${adminTopbar('support')}
    <main class="admin-container admin-form-container admin-support-container">
        <p class="admin-eyebrow">Admin Workspace</p>
        <h1>Support bot</h1>
        <p class="admin-page-intro">Control the student-facing support bot entry point. When paused or unavailable, students see “Support bot service unavailable” instead of an error.</p>
        ${notice}
        <section class="admin-support-panel" aria-labelledby="support-panel-title">
            <div>
                <h2 id="support-panel-title">Support panel status</h2>
                <p>The support panel is available from the floating support button on the student portal. This switch is shared with Developer Workspace.</p>
            </div>
            <form method="POST" action="/admin/support">
                <label class="admin-support-toggle">
                    <span>Support bot</span>
                    <select name="supportBotEnabled" aria-label="Support bot status">
                        <option value="true"${settings.supportBotEnabled ? ' selected' : ''}>Enabled</option>
                        <option value="false"${settings.supportBotEnabled ? '' : ' selected'}>Paused</option>
                    </select>
                </label>
                <button class="admin-button" type="submit">Save support status</button>
            </form>
        </section>
    </main>
</body>
</html>`);
}
