// Student read routes: the data a signed-in student's pages show. The pages are frames; their scripts fetch from here.
// Answers: no session (or e-mail not verified when that is required) -> 401, profile not complete -> 403, database down -> 503.
// Everything here is private: `Cache-Control: no-store`.
import { getSessionUsername } from '../lib/student-signin.js';
import { isStudentProfileComplete } from '../lib/student-profile.js';
import { getLibraryDatabase, periodCounts } from '../lib/library-data.js';
import { buildDashboard } from '../lib/dashboard-stats.js';

const text = value => (value === null || value === undefined ? '' : String(value));
const SEVERITIES = new Set(['info', 'success', 'warning', 'critical']);
const isoOrEmpty = value => { const time = value ? new Date(value) : null; return time && !Number.isNaN(time.getTime()) ? time.toISOString() : ''; };

export function registerStudentApi(app) {
    // The library of the student's department and the ids of the resources the student pinned.
    app.get('/api/student/library', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await getSessionUsername(req, store);
            if (!username) return res.status(401).json({ error: 'Sign in with your student account first.' });
            await store.initialize();
            const profile = await store.getStudentProfile(username);
            if (!isStudentProfileComplete(profile)) {
                return res.status(403).json({ error: 'Complete your profile first.', redirect: '/account/complete-profile' });
            }
            // Independent reads, asked together.
            const [database, pins, activity, votes] = await Promise.all([
                getLibraryDatabase(store, profile.department_id, profile.degree_course_id),
                typeof store.getStudentPins === 'function' ? store.getStudentPins(username, profile.department_id, profile.degree_course_id) : [],
                typeof store.getStudentActivity === 'function' ? store.getStudentActivity(username).catch(() => null) : null,
                typeof store.getStudentResourceRatings === 'function' ? store.getStudentResourceRatings(username) : []
            ]);
            const pinnedIds = pins.map(pin => Number(pin.resource_id)).filter(id => Number.isSafeInteger(id) && id > 0);
            // "New since your last visit" counts from the sign-in before this one.
            const lastVisitAt = activity?.previous_login_at ? new Date(activity.previous_login_at).toISOString() : null;
            // Personal votes never enter the shared, department-level library cache.
            const visible = new Set(Object.values(database).flatMap(periods =>
                Object.values(periods).flatMap(subjects => subjects.flatMap(subject => (subject.links || []).map(link => Number(link.id))))));
            const myRatings = Object.fromEntries(votes.filter(vote => visible.has(Number(vote.resource_id)))
                .map(vote => [Number(vote.resource_id), vote.helpful === true || vote.helpful === 1 || vote.helpful === '1']));
            return res.json({ database, pinnedIds, lastVisitAt, myRatings });
        } catch (error) {
            console.error('Student library request failed:', error);
            return res.status(503).json({ error: 'The library is temporarily unavailable.' });
        }
    });

    // "Is this student still signed in?" for a page the browser brought back from its back/forward cache (pages/js/portal-menu.js).
    // It reads nothing but the session, so it is cheap: 200 { ok: true } or 401.
    app.get('/api/student/session', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const username = await getSessionUsername(req, app.locals.portalStore);
            if (!username) return res.status(401).json({ error: 'Sign in with your student account first.' });
            return res.json({ ok: true });
        } catch (error) {
            console.error('Student session check failed:', error);
            return res.status(503).json({ error: 'The sign-in check is temporarily unavailable.' });
        }
    });

    // What the student menu shows on every page: the categories, the Pin Board and the announcements (three reads, asked together).
    app.get('/api/student/portal', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await getSessionUsername(req, store);
            if (!username) return res.status(401).json({ error: 'Sign in with your student account first.' });
            await store.initialize();
            const profile = await store.getStudentProfile(username);
            if (!isStudentProfileComplete(profile)) {
                return res.status(403).json({ error: 'Complete your profile first.', redirect: '/account/complete-profile' });
            }
            // A student of a department with several degree courses who has not chosen one yet is asked to (a quiet notice, nothing is hidden).
            // The sign-up choices are kept in memory for a minute, so this costs no extra database read on most page loads.
            let chooseDegreeCourse = false;
            if (!profile.degree_course_id && typeof store.getSignupOrganizationOptions === 'function') {
                try {
                    const options = await store.getSignupOrganizationOptions();
                    chooseDegreeCourse = (options.degreeCourses || []).some(course => String(course.department_id) === String(profile.department_id));
                } catch (error) {
                    console.error('Degree course check failed:', error.message);
                }
            }
            const [categories, pins, announcements, linkNotices, database] = await Promise.all([
                typeof store.getResourceCategories === 'function' ? store.getResourceCategories() : [],
                typeof store.getStudentPins === 'function' ? store.getStudentPins(username, profile.department_id, profile.degree_course_id) : [],
                typeof store.getStudentAnnouncements === 'function' ? store.getStudentAnnouncements(username) : [],
                // Decisions on the links this student reported (N-05): bell lines only, a failure here never hides the menu.
                typeof store.getStudentLinkReportNotices === 'function' ? store.getStudentLinkReportNotices(username).catch(() => []) : [],
                // What each section holds per period (kept in memory for 30 seconds, shared with the library); only used to dim empty sections (S-11),
                // so a failure here never hides the menu.
                typeof store.getPortalDatabase === 'function' ? getLibraryDatabase(store, profile.department_id, profile.degree_course_id).catch(() => null) : null
            ]);
            return res.json({
                chooseDegreeCourse,
                categories: categories.map(item => ({ slug: text(item.slug), label: text(item.label || item.slug), icon: text(item.icon || '•'), ...(item.icon_type ? { icon_type: item.icon_type, icon_value: item.icon_value } : {}), ...(database ? { periods: periodCounts(database, item.slug) } : {}) })),
                pins: pins.slice(0, 5).map(pin => ({
                    resourceId: Number(pin.resource_id),
                    label: text(pin.link_label || pin.subject_title || 'Pinned resource'),
                    subject: text(pin.subject_title),
                    url: text(pin.link_url),
                    category: text(pin.category_label || pin.category || 'Other'),
                    icon: text(pin.category_icon || '★'), ...(pin.icon_type ? { icon_type: pin.icon_type, icon_value: pin.icon_value } : {})
                })),
                // Newest first (the store sorts them). `unread` = published after the student's last "Mark all read"; `publishedAt` is an ISO time.
                announcements: announcements.slice(0, 10).map(item => ({
                    id: Number(item.id), severity: SEVERITIES.has(item.severity) ? item.severity : 'info', title: text(item.title), message: text(item.message),
                    publishedAt: isoOrEmpty(item.published_at || item.created_at), unread: item.unread !== false
                })),
                // The answers to this student's broken-link reports. Shown in the bell only (they are not announcements, so they cannot be dismissed).
                linkNotices: linkNotices.slice(0, 5).map(item => ({
                    id: 'link-' + Number(item.resourceId), severity: SEVERITIES.has(item.severity) ? item.severity : 'info', title: text(item.title), message: text(item.message),
                    publishedAt: isoOrEmpty(item.decidedAt), unread: item.unread !== false
                }))
            });
        } catch (error) {
            console.error('Student portal menu request failed:', error);
            return res.status(503).json({ error: 'The menu is temporarily unavailable.' });
        }
    });

    // The numbers of the student dashboard: the account, this semester's library counts, subjects per semester.
    app.get('/api/student/dashboard', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            const username = await getSessionUsername(req, store);
            if (!username) return res.status(401).json({ error: 'Sign in with your student account first.' });
            await store.initialize();
            const profile = await store.getStudentProfile(username);
            if (!isStudentProfileComplete(profile)) {
                return res.status(403).json({ error: 'Complete your profile first.', redirect: '/account/complete-profile' });
            }
            const [activity, database, categories, recent, whatsNew] = await Promise.all([
                store.getStudentActivity(username),
                getLibraryDatabase(store, profile.department_id, profile.degree_course_id),
                typeof store.getResourceCategories === 'function' ? store.getResourceCategories() : [],
                // The last three resources this student opened (S-10); a failure here only leaves that panel out.
                typeof store.getStudentRecentResources === 'function' ? store.getStudentRecentResources(username, profile.department_id, profile.degree_course_id).catch(() => []) : [],
                // What's new: the newest links added in the last 30 days that this student may see; a failure here only leaves that panel out.
                typeof store.getStudentNewResources === 'function' ? store.getStudentNewResources(profile.department_id, profile.degree_course_id).catch(() => []) : []
            ]);
            return res.json(buildDashboard(profile, activity, database, categories, recent, whatsNew));
        } catch (error) {
            console.error('Student dashboard request failed:', error);
            return res.status(503).json({ error: 'The dashboard is temporarily unavailable.' });
        }
    });
}
