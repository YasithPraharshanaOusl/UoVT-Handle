// Admin JSON API (the dashboard polls this). Pages live in pages/team/admin.
import { adminMay } from '../lib/admin-auth.js';
import { COVER_MODES, validCoverSelection } from '../lib/resource-cover-store.js';
import { clearLibraryCache } from '../lib/library-data.js';
import { SPECIAL_DAYS, AVURUDU_EFFECTS, avuruduEnabledEffects, colomboDateString, localDateTimeMs } from '../lib/special-day-effects.js';
import { cleanString, parseId } from '../lib/api-validate.js';

export function registerAdminApi(app) {
    app.get('/team/admin/api/resource-studio/resources/:id/placements', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.settings.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            if (process.env.RESOURCE_PLACEMENTS !== 'on') return res.status(404).json({ error: 'Academic access is unavailable.' });
            const resourceId = parseId(req.params?.id);
            const rawQuery = req.query?.q;
            const rawPage = req.query?.page;
            if (!resourceId || (rawQuery !== undefined && (typeof rawQuery !== 'string' || rawQuery.length > 100)) ||
                (rawPage !== undefined && (typeof rawPage !== 'string' || !/^[1-9]\d{0,4}$/.test(rawPage) || Number(rawPage) > 10000))) {
                return res.status(400).json({ error: 'Invalid placement query.' });
            }
            if (typeof store.getResourcePlacementPage !== 'function') return res.status(503).json({ error: 'Academic access is temporarily unavailable.' });
            const result = await store.getResourcePlacementPage(resourceId, {
                query: cleanString(rawQuery, 100), page: rawPage === undefined ? 1 : Number(rawPage), pageSize: 5
            });
            return res.json({
                items: result.items.map(row => ({
                    id: String(row.id), university: row.university_name, faculty: row.faculty_name,
                    department: row.department_name, degree: row.degree_name, degreeId: row.degree_course_id, studyYear: row.study_year,
                    semester: row.semester, subject: row.subject_title, moduleCode: row.module_code,
                    lecturer: row.lecturer_name, curriculum: row.curriculum_label
                })),
                total: result.total, page: result.page, pageSize: result.pageSize, pageCount: result.pageCount
            });
        } catch {
            return res.status(503).json({ error: 'Academic access is temporarily unavailable.' });
        }
    });

    app.get('/team/admin/api/resource-covers', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.settings.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const [counts, issues] = await Promise.all([store.getResourceCoverCounts(), store.getResourceCoverIssues()]);
            return res.json({ counts, issues });
        } catch { return res.status(503).json({ error: 'Cover status is temporarily unavailable.' }); }
    });

    app.post('/team/admin/api/resource-covers', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.settings.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const { mode, after, selectedIds } = req.body || {};
            if (!COVER_MODES.includes(mode) || !Number.isSafeInteger(after) || after < 0 || !validCoverSelection(mode, selectedIds)) return res.status(400).json({ error: 'Invalid generation request.' });
            const result = await store.generateResourceCoverBatch({ mode, after, ...(mode === "selected" ? { selectedIds } : {}) });
            if (result.busy) return res.status(409).json({ error: 'A cover batch is already running. Wait and resume.' });
            clearLibraryCache();
            return res.json(result);
        } catch (error) {
            console.error('Cover generation batch failed:', error.code || error.message);
            return res.status(503).json({ error: 'Cover generation paused. Resume to try again.' });
        }
    });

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

    // The bell in the top bar: what needs the admin, in one small answer.
    app.get('/team/admin/api/notifications', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.dashboard.use')) {
                return res.status(401).json({ error: 'Admin authentication is required.' });
            }
            await store.initialize();
            res.setHeader('Cache-Control', 'no-store');
            const [items, unread, locked, awaiting, campus] = await Promise.all([
                store.getNotifications('admin', { limit: 15 }),
                store.countUnreadNotifications('admin'),
                store.getAdminUsers({ scope: 'locked', paged: true, pageSize: 1 }),
                store.getAdminUsers({ scope: 'approval-pending', paged: true, pageSize: 1 }),
                store.getPendingOrganizationRequests()
            ]);
            const lockedTotal = typeof locked.total === 'number' ? locked.total : 0;
            const awaitingTotal = typeof awaiting.total === 'number' ? awaiting.total : 0;
            const campusTotal = Array.isArray(campus) ? campus.length : 0;
            return res.json({
                unread,
                total: unread + lockedTotal + awaitingTotal + campusTotal,
                tasks: [
                    { key: 'locked', count: lockedTotal, label: 'Locked accounts to approve', href: '/team/admin/users?scope=locked' },
                    { key: 'approval', count: awaitingTotal, label: 'New accounts awaiting approval', href: '/team/admin/users?scope=approval-pending' },
                    { key: 'campus', count: campusTotal, label: 'Campus requests to review', href: '/team/admin/campus-requests' }
                ].filter(task => task.count > 0),
                items: items.map(item => ({
                    id: item.id, severity: String(item.severity || 'info'), title: String(item.title || ''),
                    message: String(item.message || ''), createdAt: item.created_at, read: Boolean(item.read_at)
                }))
            });
        } catch (error) {
            app.locals.runtimeMonitor.recordError(error, { path: req.path, kind: 'admin-notifications' });
            return res.status(503).json({ error: 'Notifications are temporarily unavailable.' });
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
                store.getAdminDashboardStats({ days: req.query?.days }),
                store.getUserCapacity(),
                store.countUnreadNotifications('admin')
            ]);
            return res.json({ ...stats, capacity, unreadNotifications: unread });
        } catch (error) {
            console.error('Admin dashboard statistics request failed:', error);
            return res.status(503).json({ error: 'Dashboard statistics are temporarily unavailable.' });
        }
    });

    // Admin-only visual preview. It never changes the saved public event schedule.
    app.get('/team/admin/api/special-day-preview', async (req, res) => {
        try {
            const store = app.locals.portalStore;
            if (!await adminMay(req, store, 'admin.settings.manage')) {
                res.setHeader('Cache-Control', 'no-store');
                return res.status(401).json({ error: 'Admin authentication is required.' });
            }
            const eventId = typeof req.query?.event === 'string' ? req.query.event : '';
            const event = SPECIAL_DAYS.find(item => item.id === eventId);
            res.setHeader('Cache-Control', 'no-store');
            if (!event) {
                return res.status(400).json({ error: 'This special-day preview is not available.' });
            }
            // Read-only preview of any allowlisted event, even if disabled or off-calendar.
            // Only Avurudu has individual effect preferences; other events need no settings lookup.
            const effects = eventId === 'sinhala-tamil-new-year'
                ? (req.query?.all === '1'
                    ? AVURUDU_EFFECTS.map(effect => effect.id)
                    : avuruduEnabledEffects((await store.getSystemSettings()).specialDaySchedule))
                : undefined;
            return res.json({
                preview: true,
                events: [{ id: event.id, label: event.label, icon: event.icon, message: event.message, ...(effects ? { effects } : {}), ...(eventId === 'new-year' ? { countdownAt: localDateTimeMs((Number(colomboDateString().slice(0,4)) + 1) + '-01-01T00:00') } : {}) }]
            });
        } catch (error) {
            app.locals.runtimeMonitor?.recordError?.(error, { path: req.path, kind: 'admin-special-day-preview' });
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ error: 'The special-day preview is temporarily unavailable.' });
        }
    });

}
