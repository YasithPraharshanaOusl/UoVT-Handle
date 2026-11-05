// Admin JSON API (the dashboard polls this). Pages live in pages/team/admin.
import { isAdminAuthenticated } from '../lib/admin-auth.js';

export function registerAdminApi(app) {
    app.get('/team/admin/api/stats', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await isAdminAuthenticated(req, store)) {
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
