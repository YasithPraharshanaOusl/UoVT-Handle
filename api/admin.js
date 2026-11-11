// Admin JSON API (the dashboard polls this). Pages live in pages/team/admin.
import { adminMay } from '../lib/admin-auth.js';

export function registerAdminApi(app) {
    app.get('/team/admin/api/navigation-counts', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.dashboard.use')) {
                return res.status(401).json({ error: 'Admin authentication is required.' });
            }
            const [messages, support] = await Promise.allSettled([
                store.countUnreadWorkspaceMessages('admin'),
                app.locals.supportStore.countOpenAdminHandoffs()
            ]);
            res.setHeader('Cache-Control', 'no-store');
            if (messages.status === 'rejected') throw messages.reason;
            if (support.status === 'rejected') {
                app.locals.runtimeMonitor.recordError(support.reason, { path: req.path, kind: 'admin-support-navigation-counts' });
            }
            return res.json({
                messages: messages.value,
                support: support.status === 'fulfilled' ? support.value : null
            });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'admin-navigation-counts' });
            return res.status(503).json({ error: 'Workspace notifications are temporarily unavailable.' });
        }
    });

    app.get('/team/admin/api/stats', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.dashboard.use')) {
                return res.status(401).json({ error: 'Admin authentication is required.' });
            }
            await store.initialize();
            res.setHeader('Cache-Control', 'no-store');
            const [stats, capacity, unread] = await Promise.all([
                store.getAdminDashboardStats(),
                store.getUserCapacity(),
                store.countUnreadNotifications('admin')
            ]);
            return res.json({ ...stats, capacity, unreadNotifications: unread });
        } catch (error) {
            console.error('Admin dashboard statistics request failed:', error);
            return res.status(503).json({ error: 'Dashboard statistics are temporarily unavailable.' });
        }
    });
}
