// Public + student JSON API: lists for the sign-up form, translations, and signed-in student actions.
// Every route returns JSON only (no HTML). The browser scripts in pages/js call these.
import { PUBLIC_CACHE } from './helpers.js';

export function registerPublicApi(app) {
    app.get('/api/departments', async (req, res) => {
        try {
            const departments = await app.locals.portalStore.getActiveDepartments();
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json(departments.map(department => ({
                id: department.id,
                name: department.name,
                faculty: department.faculty,
                university: department.university,
                universityId: department.university_id,
                isUovt: department.is_uovt
            })));
        } catch (error) {
            console.error('Department list request failed:', error);
            return res.status(503).json({ error: 'The department list is temporarily unavailable.' });
        }
    });

    app.get('/api/organization-options', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json(await store.getSignupOrganizationOptions());
        } catch (error) {
            console.error('Organization option request failed:', error);
            return res.status(503).json({ error: 'Campus, faculty, and department choices are temporarily unavailable.' });
        }
    });

    app.get('/api/site-languages', async (req, res) => {
        try {
            const languages = await app.locals.portalStore.getSiteLanguages({ includeDisabled: false });
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ defaultLanguage: 'en', languages: languages.map(({ code, name }) => ({ code, name })) });
        } catch (error) {
            console.error('Site language list request failed:', error);
            return res.status(503).json({ error: 'Language choices are temporarily unavailable.' });
        }
    });

    app.get('/api/translations', async (req, res) => {
        try {
            const languages = await app.locals.portalStore.getSiteLanguages({ includeDisabled: false });
            const requestedLocale = typeof req.query.locale === 'string' ? req.query.locale : 'en';
            const locale = languages.some(language => language.code === requestedLocale) ? requestedLocale : 'en';
            const translations = await app.locals.portalStore.getTranslationMap(locale);
            const map = Object.fromEntries(translations.map(item => [item.source_text, item.translated_text]));
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json({ locale, translations: map });
        } catch (error) {
            console.error('Translation lookup failed:', error);
            return res.status(503).json({ error: 'Language choices are temporarily unavailable.' });
        }
    });

    app.post('/api/resource-rating', async (req, res) => {
        try {
            const token = app.locals.security.parseCookies(req).sessionToken;
            const username = token ? await app.locals.portalStore.getSession(token, 'student') : null;
            const resourceId = Number(req.body?.resourceId);
            const helpful = req.body?.helpful;
            if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1 || ![true, false, 'true', 'false'].includes(helpful)) {
                return res.status(400).json({ error: 'A valid signed-in resource rating is required.' });
            }
            await app.locals.portalStore.initialize();
            const saved = await app.locals.portalStore.rateResource(resourceId, username, helpful === true || helpful === 'true');
            if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
            const rating = await app.locals.portalStore.getResourceRating(resourceId);
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ helpful: Number(rating.helpful), notHelpful: Number(rating.not_helpful), total: Number(rating.total) });
        } catch (error) {
            console.error('Resource rating request failed:', error);
            return res.status(503).json({ error: 'Resource feedback is temporarily unavailable.' });
        }
    });

    app.post('/api/student-pins', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            const token = app.locals.security.parseCookies(req).sessionToken;
            const username = token ? await store.getSession(token, 'student') : null;
            const resourceId = Number(req.body?.resourceId);
            if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
                return res.status(400).json({ error: 'A valid signed-in resource is required.' });
            }
            await store.initialize();
            const profile = await store.getStudentProfile(username);
            if (!profile?.department_id) return res.status(403).json({ error: 'Complete your profile before pinning resources.' });
            const saved = await store.pinStudentResource(username, resourceId, profile.department_id);
            if (!saved) {
                const pins = await store.getStudentPins(username, profile.department_id);
                return res.status(pins.length >= 5 ? 409 : 404).json({
                    error: pins.length >= 5 ? 'Your Pin Board is full. Unpin a resource before adding another.' : 'That resource is not available to your account.'
                });
            }
            res.setHeader('Cache-Control', 'no-store');
            return res.status(201).json({ resourceId: Number(saved.resource_id) });
        } catch (error) {
            console.error('Student pin request failed:', error);
            return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
        }
    });

    app.delete('/api/student-pins', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            const token = app.locals.security.parseCookies(req).sessionToken;
            const username = token ? await store.getSession(token, 'student') : null;
            const resourceId = Number(req.body?.resourceId);
            if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
                return res.status(400).json({ error: 'A valid signed-in resource is required.' });
            }
            await store.initialize();
            const removed = await store.unpinStudentResource(username, resourceId);
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ resourceId, removed: Boolean(removed) });
        } catch (error) {
            console.error('Student unpin request failed:', error);
            return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
        }
    });

    app.post('/api/resource-click', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            const token = app.locals.security.parseCookies(req).sessionToken;
            const username = token ? await store.getSession(token, 'student') : null;
            const resourceId = Number(req.body?.resourceId);
            if (!username || !Number.isSafeInteger(resourceId) || resourceId < 1) {
                return res.status(400).json({ error: 'A valid signed-in resource is required.' });
            }
            await store.initialize();
            if ((await store.getSystemSettings()).featureResourceDownloads === false) {
                return res.status(503).json({ error: 'Resource downloads are temporarily disabled.' });
            }
            const saved = await store.recordResourceClick(resourceId, username);
            if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
            res.setHeader('Cache-Control', 'no-store');
            return res.status(204).end();
        } catch (error) {
            console.error('Resource click tracking failed:', error);
            return res.status(503).json({ error: 'Resource usage tracking is temporarily unavailable.' });
        }
    });

    app.post('/api/announcements/:id/dismiss', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            const token = app.locals.security.parseCookies(req).sessionToken;
            const username = token ? await store.getSession(token, 'student') : null;
            const id = Number(req.params.id);
            if (!username || !Number.isSafeInteger(id) || id < 1) {
                return res.status(400).json({ error: 'A valid signed-in announcement is required.' });
            }
            await store.initialize();
            await store.dismissAnnouncement(id, username);
            res.setHeader('Cache-Control', 'no-store');
            return res.status(204).end();
        } catch (error) {
            console.error('Announcement dismissal failed:', error);
            return res.status(503).json({ error: 'Announcement could not be dismissed.' });
        }
    });
}
