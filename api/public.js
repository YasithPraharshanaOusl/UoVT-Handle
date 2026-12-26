// Public + student JSON API: lists for the sign-up form, translations, and signed-in student actions.
// Every route returns JSON only (no HTML). The browser scripts in pages/js call these.
// Answers: no session -> 401, a request that is not understood -> 400, something missing -> 404, the database down -> 503 (never cached).
import { PUBLIC_CACHE } from './helpers.js';
import { clearLibraryCache } from '../lib/library-data.js';
import { parseId, parseFlag } from '../lib/api-validate.js';
import { renderMain } from '../lib/site-pages.js';
import { SITE_KEYS } from '../lib/site-content.js';
import { getSessionUsername } from '../lib/student-signin.js';
import { builtInTranslations } from '../lib/site-phrases-si.js';
import { registerSpecialDaysApi } from './special-days.js';
import { validPlaylistId, resolvePlaylistThumbnail } from '../lib/playlist-thumbnail.js';

export function registerPublicApi(app) {
    registerSpecialDaysApi(app);
    // The 503 of a public list must never be kept by a browser or CDN like the list itself.
    const unavailable = (res, message) => {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: message });
    };
    // The signed-in student's username, or null: the same sign-in rule as the account pages (an account that still has to
    // verify its e-mail is not let in).
    const studentOf = req => getSessionUsername(req, app.locals.portalStore);
    const signInNeeded = res => res.status(401).json({ error: 'Sign in with your student account first.' });

    // The endpoint returns a public image URL, never image bytes or private Drive metadata.
    app.get('/api/resource-thumbnail', async (req, res) => {
        const id = req.query?.playlist;
        if (!validPlaylistId(id)) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({ error: 'Invalid YouTube playlist.' });
        }
        const url = await resolvePlaylistThumbnail(id);
        res.setHeader('Cache-Control', url ? 'public, max-age=3600, s-maxage=3600' : 'public, max-age=60, s-maxage=60');
        return res.json({ url });
    });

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
                isHome: department.is_home
            })));
        } catch (error) {
            console.error('Department list request failed:', error);
            return unavailable(res, 'The department list is temporarily unavailable.');
        }
    });

    app.get('/api/organization-options', async (req, res) => {
        try {
            const options = await app.locals.portalStore.getSignupOrganizationOptions();
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json(options);
        } catch (error) {
            console.error('Organization option request failed:', error);
            return unavailable(res, 'Campus, faculty, and department choices are temporarily unavailable.');
        }
    });

    // The notices the home page shows to everybody (no sign-in). The page itself holds no data: its script asks here.
    // Answer: at most 3 of { id, severity, title, message }; severity is always one of info, success, warning, critical.
    const SEVERITIES = new Set(['info', 'success', 'warning', 'critical']);
    app.get('/api/announcements', async (req, res) => {
        try {
            const rows = await app.locals.portalStore.getStudentAnnouncements(null);
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json(rows.slice(0, 3).map(row => ({
                id: row.id,
                severity: SEVERITIES.has(row.severity) ? row.severity : 'info',
                title: String(row.title ?? ''),
                message: String(row.message ?? '')
            })));
        } catch (error) {
            console.error('Announcement list request failed:', error);
            return unavailable(res, 'Announcements are temporarily unavailable.');
        }
    });

    // The finished <main> block of About, Services or Contact (the text the admin edits in Admin > Site pages).
    // The text is escaped and the links are checked by lib/site-content.js before it gets here. ?page= must be one of the three, else 400.
    app.get('/api/site-content', async (req, res) => {
        const page = typeof req.query?.page === 'string' ? req.query.page : '';
        if (!SITE_KEYS.includes(page)) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(400).json({ error: 'page must be one of: ' + SITE_KEYS.join(', ') + '.' });
        }
        try {
            const html = await renderMain(req, page);
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json({ page, html });
        } catch (error) {
            console.error('Site content request failed:', error);
            return unavailable(res, 'This page is temporarily unavailable.');
        }
    });

    app.get('/api/site-languages', async (req, res) => {
        try {
            const languages = await app.locals.portalStore.getSiteLanguages({ includeDisabled: false });
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ defaultLanguage: 'en', languages: languages.map(({ code, name }) => ({ code, name })) });
        } catch (error) {
            console.error('Site language list request failed:', error);
            return unavailable(res, 'Language choices are temporarily unavailable.');
        }
    });

    app.get('/api/translations', async (req, res) => {
        try {
            const languages = await app.locals.portalStore.getSiteLanguages({ includeDisabled: false });
            const requestedLocale = typeof req.query.locale === 'string' ? req.query.locale : 'en';
            const locale = languages.some(language => language.code === requestedLocale) ? requestedLocale : 'en';
            const translations = await app.locals.portalStore.getTranslationMap(locale);
            // Built-in Sinhala for the study-period words comes first, so a translation an admin saved always replaces it.
            const map = { ...builtInTranslations(locale), ...Object.fromEntries(translations.map(item => [item.source_text, item.translated_text])) };
            res.setHeader('Cache-Control', PUBLIC_CACHE);
            return res.json({ locale, translations: map });
        } catch (error) {
            console.error('Translation lookup failed:', error);
            return unavailable(res, 'Language choices are temporarily unavailable.');
        }
    });

    app.post('/api/resource-rating', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const resourceId = parseId(req.body?.resourceId);
            const remove = req.body?.remove === true && req.body?.helpful === undefined;
            const helpful = remove ? null : parseFlag(req.body?.helpful);
            if (!resourceId || (!remove && (helpful === null || req.body?.remove !== undefined))) return res.status(400).json({ error: 'A resource and a helpful / not helpful choice or remove request are required.' });
            await app.locals.portalStore.initialize();
            const saved = await app.locals.portalStore.rateResource(resourceId, username, helpful);
            if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
            clearLibraryCache();
            const rating = await app.locals.portalStore.getResourceRating(resourceId);
            return res.json({ helpful: Number(rating.helpful), notHelpful: Number(rating.not_helpful), total: Number(rating.total), myRating: helpful });
        } catch (error) {
            console.error('Resource rating request failed:', error);
            return res.status(503).json({ error: 'Resource feedback is temporarily unavailable.' });
        }
    });

    app.post('/api/resource-report', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const resourceId = parseId(req.body?.resourceId);
            if (!resourceId) return res.status(400).json({ error: 'A valid resource is required.' });
            await app.locals.portalStore.initialize();
            const result = await app.locals.portalStore.reportBrokenLink(resourceId, username);
            if (!result.ok && result.reason === 'missing') return res.status(404).json({ error: 'That resource is no longer available.' });
            return res.status(result.ok ? 201 : 200).json({ reported: true, already: !result.ok });
        } catch (error) {
            console.error('Broken link report failed:', error);
            return res.status(503).json({ error: 'Reports are temporarily unavailable.' });
        }
    });

    app.post('/api/student-pins', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const resourceId = parseId(req.body?.resourceId);
            if (!resourceId) return res.status(400).json({ error: 'A valid resource is required.' });
            await store.initialize();
            const profile = await store.getStudentProfile(username);
            if (!profile?.department_id) return res.status(403).json({ error: 'Complete your profile before pinning resources.' });
            const saved = await store.pinStudentResource(username, resourceId, profile.department_id, profile.degree_course_id);
            if (!saved) {
                const pins = await store.getStudentPins(username, profile.department_id, profile.degree_course_id);
                return res.status(pins.length >= 5 ? 409 : 404).json({
                    error: pins.length >= 5 ? 'Your Pin Board is full. Unpin a resource before adding another.' : 'That resource is not available to your account.'
                });
            }
            return res.status(201).json({ resourceId: Number(saved.resource_id) });
        } catch (error) {
            console.error('Student pin request failed:', error);
            return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
        }
    });

    app.delete('/api/student-pins', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const resourceId = parseId(req.body?.resourceId);
            if (!resourceId) return res.status(400).json({ error: 'A valid resource is required.' });
            await store.initialize();
            const removed = await store.unpinStudentResource(username, resourceId);
            return res.json({ resourceId, removed: Boolean(removed) });
        } catch (error) {
            console.error('Student unpin request failed:', error);
            return res.status(503).json({ error: 'Pin Board is temporarily unavailable.' });
        }
    });

    app.post('/api/resource-click', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const resourceId = parseId(req.body?.resourceId);
            if (!resourceId) return res.status(400).json({ error: 'A valid resource is required.' });
            await store.initialize();
            if ((await store.getSystemSettings()).featureResourceDownloads === false) {
                return res.status(503).json({ error: 'Resource downloads are temporarily disabled.' });
            }
            const saved = await store.recordResourceClick(resourceId, username);
            if (!saved) return res.status(404).json({ error: 'That resource is no longer available.' });
            return res.status(204).end();
        } catch (error) {
            console.error('Resource click tracking failed:', error);
            return res.status(503).json({ error: 'Resource usage tracking is temporarily unavailable.' });
        }
    });

    // "Mark all read" in the announcements bell: remembers the time on the student's account (so it follows them to another device).
    app.post('/api/announcements/read', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            await store.initialize();
            if (typeof store.markAnnouncementsRead === 'function') await store.markAnnouncementsRead(username);
            if (typeof store.markLinkReportNoticesRead === 'function') await store.markLinkReportNoticesRead(username);
            return res.status(204).end();
        } catch (error) {
            console.error('Marking announcements read failed:', error);
            return res.status(503).json({ error: 'Announcements could not be marked as read.' });
        }
    });

    app.post('/api/announcements/:id/dismiss', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await studentOf(req);
            if (!username) return signInNeeded(res);
            const id = parseId(req.params.id);
            if (!id) return res.status(400).json({ error: 'A valid announcement is required.' });
            await store.initialize();
            await store.dismissAnnouncement(id, username);
            return res.status(204).end();
        } catch (error) {
            console.error('Announcement dismissal failed:', error);
            return res.status(503).json({ error: 'Announcement could not be dismissed.' });
        }
    });
}
