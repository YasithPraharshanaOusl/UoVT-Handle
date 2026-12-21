// GET /api/special-days -> public visual celebrations active on the current Sri Lankan date.
import { colomboDateString, getSpecialDayTimeline } from '../lib/special-day-effects.js';
import { getPublishedCalendar, mergePublishedCalendar } from '../lib/special-day-calendar.js';

export function registerSpecialDaysApi(app) {
    app.get('/api/special-days', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const now = new Date();
            const today = colomboDateString(now);
            const settings = await app.locals.portalStore.getSystemSettings();
            const year = Number(today.slice(0,4));
            const published = await getPublishedCalendar(year, { saved: settings.specialDayCalendars });
            const schedule = mergePublishedCalendar(settings.specialDaySchedule, year, published);
            return res.json({ today, timeZone: 'Asia/Colombo', ...getSpecialDayTimeline(schedule, now) });
        } catch (error) {
            app.locals.runtimeMonitor?.recordError(error, { path: req.path, kind: 'special-days' });
            return res.status(503).json({ events: [] });
        }
    });
}
