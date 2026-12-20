// GET /api/special-days -> public visual celebrations active on the current Sri Lankan date.
import { colomboDateString, getSpecialDaysForDate } from '../lib/special-day-effects.js';

export function registerSpecialDaysApi(app) {
    app.get('/api/special-days', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const today = colomboDateString();
            const settings = await app.locals.portalStore.getSystemSettings();
            const events = getSpecialDaysForDate(settings.specialDaySchedule, today);
            return res.json({ today, timeZone: 'Asia/Colombo', events });
        } catch (error) {
            app.locals.runtimeMonitor?.recordError(error, { path: req.path, kind: 'special-days' });
            return res.status(503).json({ events: [] });
        }
    });
}
