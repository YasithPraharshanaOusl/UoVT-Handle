// GET /api/birthday  ->  { today, birthday, name, age }
// Called at most about once per few hours per browser by pages/js/birthday.js, and only for signed-in students.
// It reveals nothing but the student's own birthday status.
import { getSessionUsername } from '../lib/student-signin.js';
import { isBirthdayToday, colomboToday, ageToday } from '../lib/birthday.js';

export function registerBirthdayApi(app) {
    app.get('/api/birthday', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const username = await getSessionUsername(req, app.locals.portalStore);
            const today = colomboToday().text;
            if (!username) return res.json({ today, birthday: false, signedIn: false });
            const profile = await app.locals.portalStore.getStudentProfile(username);
            const birthday = isBirthdayToday(profile?.date_of_birth);
            return res.json({
                today, signedIn: true, birthday,
                name: birthday ? String(profile.display_name || username).split(/\s+/)[0] : null,
                age: birthday ? ageToday(profile.date_of_birth) : null
            });
        } catch (error) {
            app.locals.runtimeMonitor?.recordError(error, { path: req.path, kind: 'birthday' });
            return res.status(503).json({ birthday: false });
        }
    });
}
