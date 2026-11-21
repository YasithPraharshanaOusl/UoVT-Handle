import { adminMay, adminUsername } from '../lib/admin-auth.js';
import { parseId, cleanString as cleanTextStrict } from '../lib/api-validate.js';

const SESSION_COOKIE = 'sessionToken';
const MAX_SUBMISSIONS = 50;

// "" when the link can be used, otherwise one sentence that says what is wrong with it.
export function videoLinkProblem(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return 'Paste a video link.';
    let url;
    try { url = new URL(text); } catch { return 'That is not a web address. Paste the whole link, starting with https://.'; }
    if (url.protocol === 'http:') return 'The link must start with https:// (not http://).';
    if (url.protocol !== 'https:') return 'That is not a web address. Paste the whole link, starting with https://.';
    const host = url.hostname.toLowerCase();
    const allowed = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')
        || host === 'drive.google.com' || host === 'docs.google.com';
    return allowed ? '' : 'Only YouTube and Google Drive links are accepted.';
}

export function isRepresentativeVideoUrl(value) {
    return typeof value === 'string' && videoLinkProblem(value) === '';
}

const cleanText = cleanTextStrict;

// Course and semester are checked on their own so the message names the field that is wrong (one sentence per problem).
function courseAndSemesterProblems(entry) {
    const problems = [];
    if (!cleanText(entry?.course, 160)) problems.push('Add the course name.');
    const semester = parseId(entry?.semester); // true, [3], " 3 " and "3.0" are not semesters
    if (!semester || semester > 8) problems.push('Choose a semester from 1 to 8.');
    return problems;
}

function parseSubmission(entry) {
    const problems = [];
    if (!cleanText(entry?.title, 120)) problems.push('Add a title for the video.');
    problems.push(...courseAndSemesterProblems(entry));
    const url = cleanText(entry?.url, 2048);
    const linkProblem = videoLinkProblem(url);
    if (linkProblem) problems.push(linkProblem);
    if (problems.length) return { error: problems.join(' ') };
    return { value: { title: cleanText(entry.title, 120), course: cleanText(entry.course, 160), semester: parseId(entry.semester), url, note: cleanText(entry?.note, 500) } };
}

export function parseRepresentativeSubmissions(body = {}) {
    if (body.mode === 'bulk') {
        const links = typeof body.links === 'string' ? body.links.split(/\r?\n/).map(line => line.trim()).filter(Boolean) : [];
        if (!links.length) return { error: 'Paste at least one video link, one on each line.' };
        if (links.length > MAX_SUBMISSIONS) return { error: `Add at most ${MAX_SUBMISSIONS} video links at a time (you added ${links.length}).` };
        const shared = { course: body.course, semester: body.semester, note: body.note || '' };
        const sharedProblems = courseAndSemesterProblems(shared);
        if (sharedProblems.length) return { error: sharedProblems.join(' ') };
        const entries = links.map((url, index) => {
            const parsed = parseSubmission({ ...shared, title: `${cleanText(body.course, 120)} video ${index + 1}`, url });
            return parsed.value || { error: `Line ${index + 1}: ${parsed.error}` };
        });
        const errors = entries.filter(entry => entry.error);
        return errors.length ? { error: errors.map(entry => entry.error).join(' ') } : { entries };
    }
    const parsed = parseSubmission(body);
    return parsed.error ? parsed : { entries: [parsed.value] };
}

export function registerRepresentativeApi(app) {
    const store = app.locals.portalStore;
    const security = app.locals.security;

    async function getStudent(req) {
        const token = security.parseCookies(req)[SESSION_COOKIE];
        if (!token) return null;
        const username = await store.getSession(token, 'student');
        if (!username) return null;
        const profile = await store.getStudentProfile(username);
        return profile?.department_id ? { username, profile } : null;
    }

    function errorResponse(res, error, fallback) {
        console.error('Representative API request failed:', error);
        if (!res.headersSent) return res.status(503).json({ error: fallback });
    }

    app.get('/api/representative/me', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in with a complete student account to continue.' });
            await store.initialize();
            const workspace = await store.getRepresentativeDashboard(student.username);
            return res.json({
                profile: student.profile,
                request: workspace.request,
                dashboard: workspace.dashboard,
                submissions: workspace.submissions,
                messages: workspace.messages
            });
        } catch (error) {
            return errorResponse(res, error, 'The representative workspace is temporarily unavailable.');
        }
    });

    app.post('/api/representative/request', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'representative-request', 5, 3600)) return;
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in with a complete student account to request representative access.' });
            await store.initialize();
            const request = await store.requestRepresentativeAccess(student.username);
            if (request.status === 'ineligible') return res.status(400).json({ error: 'Complete your student account and choose a department before applying.' });
            if (request.status === 'needs_degree_course') return res.status(400).json({ error: 'Your department has more than one degree course, with one representative for each. Choose your degree course in Settings, then apply again.' });
            return res.status(request.status === 'pending' ? 202 : 200).json(request);
        } catch (error) {
            return errorResponse(res, error, 'Your representative request could not be saved.');
        }
    });

    app.post('/api/representative/submissions', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'representative-submission', 20, 3600)) return;
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to send department video links.' });
            const settings = await store.getSystemSettings();
            if (settings.featureSubmissions === false) return res.status(503).json({ error: 'New resource submissions are currently turned off.' });
            const parsed = parseRepresentativeSubmissions(req.body);
            if (parsed.error) return res.status(400).json({ error: parsed.error });
            await store.initialize();
            const saved = await store.createRepresentativeSubmissions(student.username, parsed.entries);
            if (!saved) return res.status(403).json({ error: 'An admin must approve your representative request before you can send links.' });
            return res.status(201).json({ submissions: saved });
        } catch (error) {
            return errorResponse(res, error, 'Your video links could not be saved. Please try again.');
        }
    });

    app.get('/api/representative/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to open representative chat.' });
            const request = await store.getRepresentativeRequest(student.username);
            if (request?.status !== 'approved') return res.status(403).json({ error: 'Representative access must be approved before opening chat.' });
            const after = Math.max(0, Number.parseInt(req.query.after, 10) || 0);
            return res.json({ messages: await store.listRepresentativeMessages(student.username, { markRead: after === 0, after }) });
        } catch (error) {
            return errorResponse(res, error, 'Representative chat is temporarily unavailable.');
        }
    });

    app.post('/api/representative/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'representative-message', 30, 60)) return;
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to send an admin message.' });
            const message = await store.addRepresentativeMessage(
                student.username, 'representative', student.profile.display_name || student.username, req.body?.message
            );
            if (!message) return res.status(403).json({ error: 'Representative access must be approved and messages must be 1–1,000 characters.' });
            return res.status(201).json({ message });
        } catch (error) {
            return errorResponse(res, error, 'Your message could not be sent.');
        }
    });

    app.get('/team/admin/api/representatives', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            await store.initialize();
            return res.json({
                requests: await store.getAdminRepresentativeRequests(),
                submissions: await store.listAdminRepresentativeSubmissions(),
                conversations: await store.listAdminRepresentativeMessages()
            });
        } catch (error) {
            return errorResponse(res, error, 'Representative administration is temporarily unavailable.');
        }
    });

    app.post('/team/admin/api/representatives/:username/request', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const decision = req.body?.decision;
            if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'Choose approve or reject.' });
            const changed = await store.reviewRepresentativeRequest(
                req.params.username, decision === 'approve', (await adminUsername(req.app.locals.portalStore) || 'admin')
            );
            if (!changed) return res.status(409).json({ error: 'That request has already been reviewed.' });
            return res.json({ ok: true });
        } catch (error) {
            return errorResponse(res, error, 'The representative request could not be reviewed.');
        }
    });

    app.post('/team/admin/api/representatives/submissions/:id', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const id = parseId(req.params.id);
            const decision = req.body?.decision;
            if (!id || !['approve', 'reject'].includes(decision)) {
                return res.status(400).json({ error: 'A valid submission and decision are required.' });
            }
            // An approved video is saved under "Lecture videos"; if the admin hid or deleted that category, students would never see it.
            if (decision === 'approve' && typeof store.getResourceCategories === 'function') {
                const shown = await store.getResourceCategories();
                if (!shown.some(category => category.slug === 'lectureVideo')) {
                    return res.status(409).json({ error: 'The "Lecture videos" category is hidden or deleted. Show it again under Document categories, then approve.' });
                }
            }
            const changed = await store.reviewRepresentativeSubmission(
                id, decision === 'approve', (await adminUsername(req.app.locals.portalStore) || 'admin'), cleanText(req.body?.note, 500)
            );
            if (!changed) return res.status(409).json({ error: 'That video has already been reviewed.' });
            return res.json({ ok: true });
        } catch (error) {
            return errorResponse(res, error, 'The video could not be reviewed.');
        }
    });

    app.get('/team/admin/api/representatives/:username/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const request = await store.getRepresentativeRequest(req.params.username);
            if (request?.status !== 'approved') return res.status(404).json({ error: 'Approved representative not found.' });
            return res.json({ messages: await store.getAdminRepresentativeMessages(req.params.username, { markRead: true }) });
        } catch (error) {
            return errorResponse(res, error, 'Representative messages are temporarily unavailable.');
        }
    });

    // Admin-only: remove one representative's whole chat.
    app.delete('/team/admin/api/representatives/:username/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const removed = await store.clearRepresentativeMessages(req.params.username);
            await store.recordSecurityEvent({ eventType: 'representative_messages_cleared', severity: 'warning', actor: (await adminUsername(req.app.locals.portalStore) || 'admin'), subject: req.params.username, detail: `Removed ${removed} messages.` });
            return res.json({ removed });
        } catch (error) {
            return errorResponse(res, error, 'The chat could not be cleared.');
        }
    });

    app.post('/team/admin/api/representatives/:username/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await adminMay(req, store, 'admin.representatives.manage')) return res.status(401).json({ error: 'Admin authentication is required.' });
            const message = await store.addRepresentativeMessage(
                req.params.username, 'admin', (await adminUsername(req.app.locals.portalStore) || 'Student Hub Admin'), req.body?.message
            );
            if (!message) return res.status(400).json({ error: 'Messages must be 1–1,000 characters and the representative must be approved.' });
            return res.status(201).json({ message });
        } catch (error) {
            return errorResponse(res, error, 'The admin message could not be sent.');
        }
    });
}
