import RepresentativeLayout from './layout.jsx';
import { RepresentativeScreens } from '../../../component/rep-ui.js';
import { departmentCourseChoices, representativeTermScope } from '../../../lib/representative-form.js';

export default async function representativePage(req, res) {
    const store = req.app.locals.portalStore;
    const security = req.app.locals.security;
    try {
        const token = security.parseCookies(req).sessionToken;
        const username = token ? await store.getSession(token, 'student') : null;
        if (!username) return res.redirect(302, '/team/representative/login');

        const profile = await store.getStudentProfile(username);
        if (!profile?.department_id) return res.redirect(302, '/account');
        await store.initialize();
        const [workspace, courses, categories, courseRows] = await Promise.all([
            store.getRepresentativeDashboard(username),
            store.getRepresentativeCourses(profile.department_id, profile.degree_course_id ?? null),
            store.getResourceCategories(),
            // A failed course list must not take the page down: the "selected degree courses" choice is then simply not offered.
            typeof store.getAllDegreeCourseRows === 'function'
                ? store.getAllDegreeCourseRows().catch(error => { console.error('Degree course list failed:', error); return []; })
                : []
        ]);
        const rep = {
            ...profile,
            name: profile.display_name || profile.username,
            department: workspace.request?.department || profile.department,
            degreeCourse: workspace.request?.degree_course || '',
            faculty: workspace.request?.faculty || profile.faculty,
            university: workspace.request?.university || profile.university,
            status: workspace.request?.status || ''
        };
        const termScope = representativeTermScope(courseRows, workspace.request?.department_id ?? profile.department_id, workspace.request?.degree_course_id ?? profile.degree_course_id ?? null);
        const children = RepresentativeScreens({
            rep,
            termLabel: termScope.termLabel,
            periodCount: termScope.periodCount,
            request: workspace.request,
            dashboard: workspace.dashboard,
            submissions: workspace.submissions,
            messages: workspace.messages,
            courses,
            categories,
            degreeCourses: departmentCourseChoices(courseRows, workspace.request?.department_id ?? profile.department_id)
        });
        return res.send(RepresentativeLayout({
            children, rep, dashboard: workspace.dashboard || {}, submissions: workspace.submissions,
            messages: workspace.messages, updatesReadAt: workspace.request?.updates_read_at ?? null, active: 'dashboard'
        }));
    } catch (error) {
        console.error('Representative workspace page failed:', error);
        if (!res.headersSent) return res.status(503).send('The representative workspace is temporarily unavailable. Please try again later.');
    }
}
