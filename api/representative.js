import { adminMay, adminUsername } from '../lib/admin-auth.js';
import { parseId, cleanString as cleanTextStrict } from '../lib/api-validate.js';
import { readPeriod, periodLabel, semesterNumber } from '../lib/library-period.js';
import { termWord, termTitle } from '../lib/term-structure.js';
import { LINK_TYPES, AUDIENCES, departmentCourseChoices, representativeTermScope } from '../lib/representative-form.js';
import { readBatch } from '../lib/resource-batch.js';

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

// Any secure link is fine for the full form (the admin reviews every link); "" when usable, else one sentence.
export function resourceLinkProblem(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return 'Paste the full link address.';
    let url;
    try { url = new URL(text); } catch { return 'That is not a web address. Paste the whole link, starting with https://.'; }
    if (url.protocol === 'http:') return 'The link must start with https:// (not http://).';
    return url.protocol === 'https:' ? '' : 'That is not a web address. Paste the whole link, starting with https://.';
}

// Course and semester are checked on their own so the message names the field that is wrong (one sentence per problem).
function courseAndSemesterProblems(entry, full, context = null) {
    const problems = [];
    if (!cleanText(entry?.course, 160)) problems.push(full ? 'Add the subject or title.' : 'Add the course name.');
    if (full) {
        const period = readPeriod(String(entry?.semester ?? ''));
        const lastPeriod = Number.isInteger(context?.maxPeriods) && context.maxPeriods >= 1 ? Math.min(context.maxPeriods, 24) : 8;
        if (period === null || (period !== 0 && period !== 9 && semesterNumber(period) > lastPeriod)) problems.push(`Choose a ${termWord(context?.termLabel === undefined ? 'Semester' : context.termLabel)}: COM, Pre-acd or 1 to ${lastPeriod}.`);
    } else {
        const semester = parseId(entry?.semester); // true, [3], " 3 " and "3.0" are not semesters
        if (!semester || semester > 8) problems.push('Choose a semester from 1 to 8.');
    }
    return problems;
}

// The details that only the full form has: category, link type and who should see the link.
// `context` = { categories: [slug], courseIds: [id] } (what this representative may choose); without it only the shape is checked.
function fullProblems(entry, context) {
    const problems = [];
    const category = cleanText(entry?.category, 60);
    if (!category || (Array.isArray(context?.categories) && !context.categories.includes(category))) problems.push('Choose a category.');
    if (!LINK_TYPES.includes(entry?.linkType)) problems.push('Choose a link type.');
    const mode = entry?.audienceMode === undefined || entry?.audienceMode === '' ? 'own' : entry.audienceMode;
    let courseIds = [];
    if (!AUDIENCES.includes(mode)) problems.push('Choose who can see the link.');
    else if (mode === 'courses') {
        const raw = Array.isArray(entry?.degreeCourseIds) ? entry.degreeCourseIds : entry?.degreeCourseIds === undefined ? [] : [entry.degreeCourseIds];
        courseIds = [...new Set(raw.map(parseId))];
        const allowed = Array.isArray(context?.courseIds) ? context.courseIds : null;
        if (!courseIds.length || courseIds.includes(null) || (allowed && !courseIds.every(id => allowed.includes(id)))) {
            problems.push('Choose at least one degree course of your department.');
        }
    }
    return { problems, category, mode, courseIds };
}

function parseSubmission(entry, context) {
    const full = entry?.linkType !== undefined; // the full form always sends a link type; older clients do not
    const problems = [];
    if (!cleanText(entry?.title, 120)) problems.push(full ? 'Add the button label.' : 'Add a title for the video.');
    problems.push(...courseAndSemesterProblems(entry, full, context));
    const url = cleanText(entry?.url, 2048);
    const linkProblem = full ? resourceLinkProblem(url) : videoLinkProblem(url);
    if (linkProblem) problems.push(linkProblem);
    const extra = full ? fullProblems(entry, context) : null;
    if (extra) problems.push(...extra.problems);
    // The batch is optional ("20/21", "24"): empty is fine, something odd is refused with the reason.
    const batch = readBatch(entry?.batch);
    if (!batch.ok) problems.push(batch.error);
    if (problems.length) return { error: problems.join(' ') };
    const value = { title: cleanText(entry.title, 120), course: cleanText(entry.course, 160), semester: full ? readPeriod(String(entry.semester)) : parseId(entry.semester), url, note: cleanText(entry?.note, 500) };
    if (full) Object.assign(value, { batch: batch.value, category: extra.category, linkType: entry.linkType, audienceMode: extra.mode, degreeCourseIds: extra.courseIds });
    return { value };
}

// Bulk lines are "https://link" or "Button label | https://link".
function splitBulkLine(line) {
    const bar = line.indexOf('|');
    return bar > 0 && !/^https?:/i.test(line.slice(0, bar).trim()) ? { label: line.slice(0, bar).trim(), url: line.slice(bar + 1).trim() } : { label: '', url: line };
}

export function parseRepresentativeSubmissions(body = {}, context = null) {
    if (body.mode === 'bulk') {
        const full = body.linkType !== undefined;
        const noun = full ? 'links' : 'video links';
        const links = typeof body.links === 'string' ? body.links.split(/\r?\n/).map(line => line.trim()).filter(Boolean) : [];
        if (!links.length) return { error: `Paste at least one ${full ? 'link' : 'video link'}, one on each line.` };
        if (links.length > MAX_SUBMISSIONS) return { error: `Add at most ${MAX_SUBMISSIONS} ${noun} at a time (you added ${links.length}).` };
        const shared = { batch: body.batch, course: body.course, semester: body.semester, note: body.note || '', category: body.category, linkType: body.linkType, audienceMode: body.audienceMode, degreeCourseIds: body.degreeCourseIds };
        const sharedBatch = full ? readBatch(shared.batch) : { ok: true };
        const sharedProblems = [...courseAndSemesterProblems(shared, full, context), ...(full ? fullProblems(shared, context).problems : []), ...(sharedBatch.ok ? [] : [sharedBatch.error])];
        if (sharedProblems.length) return { error: sharedProblems.join(' ') };
        const entries = links.map((line, index) => {
            const { label, url } = splitBulkLine(line);
            const fallback = `${cleanText(body.course, 100)} ${full ? 'link' : 'video'} ${index + 1}`;
            const parsed = parseSubmission({ ...shared, title: label || fallback, url }, context);
            return parsed.value || { error: `Line ${index + 1}: ${parsed.error}` };
        });
        const errors = entries.filter(entry => entry.error);
        return errors.length ? { error: errors.map(entry => entry.error).join(' ') } : { entries };
    }
    const parsed = parseSubmission(body, context);
    return parsed.error ? parsed : { entries: [parsed.value] };
}

const STATUS_WORDS = { pending: 'Under review', approved: 'Published', rejected: 'Needs changes', resent: 'Sent again' };

// One submission as the page needs it: the raw values for "Send again" and the words for the list.
export function submissionView(row, categories = [], termLabel = 'Semester') {
    const status = row.status === 'rejected' && row.resent_at ? 'resent' : row.status;
    const categoryLabel = categories.find(category => category.slug === row.category)?.label || '';
    return {
        id: Number(row.id), title: row.title, course: row.course, semester: row.semester, semesterLabel: periodLabel(row.semester, termTitle(termLabel)),
        category: row.category, categoryLabel, batch: row.batch || '', linkType: row.link_type || '', url: row.link_url, note: row.note || '',
        audienceMode: row.audience_mode, degreeCourseIds: (row.audience_course_ids || []).map(Number),
        status, statusLabel: STATUS_WORDS[status] || STATUS_WORDS.pending,
        adminNote: status === 'rejected' ? (String(row.admin_note || '').trim().slice(0, 500) || 'Please check the link and send it again.') : '',
        createdAt: row.created_at, reviewedAt: row.reviewed_at || null
    };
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
            if (!student) return res.status(401).json({ error: 'Sign in to send department learning resources.' });
            const settings = await store.getSystemSettings();
            if (settings.featureSubmissions === false) return res.status(503).json({ error: 'New resource submissions are currently turned off.' });
            await store.initialize();
            // What this representative may choose: the visible categories and the degree courses of their own department.
            const request = await store.getRepresentativeRequest(student.username);
            if (request?.removed_at || request?.blocked_permanent || (request?.blocked_until && Date.parse(request.blocked_until) > Date.now())) {
                return res.status(403).json({ error: 'Your representative access has been paused by an administrator.' });
            }
            const [categories, courseRows] = await Promise.all([
                store.getResourceCategories(),
                typeof store.getAllDegreeCourseRows === 'function' ? store.getAllDegreeCourseRows() : []
            ]);
            const context = {
                categories: categories.map(category => category.slug),
                courseIds: departmentCourseChoices(courseRows, request?.department_id).map(course => course.id),
                ...(() => { const scope = representativeTermScope(courseRows, request?.department_id, request?.degree_course_id ?? null); return { maxPeriods: scope.periodCount, termLabel: scope.termLabel }; })()
            };
            const parsed = parseRepresentativeSubmissions(req.body, context);
            if (parsed.error) return res.status(400).json({ error: parsed.error });
            const resendOf = parseId(req.body?.resendOf);
            const saved = await store.createRepresentativeSubmissions(student.username, parsed.entries, { resendOf });
            if (!saved) return res.status(403).json({ error: 'An admin must approve your representative request before you can send links.' });
            return res.status(201).json({ submissions: saved });
        } catch (error) {
            return errorResponse(res, error, 'Your links could not be saved. Please try again.');
        }
    });

    // The full "My submissions" list with display-ready words (period, category, status), a filter and a page at a time.
    app.get('/api/representative/submissions', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to see your submissions.' });
            await store.initialize();
            const request = await store.getRepresentativeRequest(student.username);
            if (request?.removed_at || request?.blocked_permanent || (request?.blocked_until && Date.parse(request.blocked_until) > Date.now())) {
                return res.status(403).json({ error: 'Your representative access has been paused by an administrator.' });
            }
            if (request?.status !== 'approved') return res.status(403).json({ error: 'An admin must approve your representative request first.' });
            const status = ['all', 'pending', 'rejected', 'approved'].includes(req.query.status) ? req.query.status : 'all';
            const [result, categories, courseRows] = await Promise.all([
                store.listRepresentativeSubmissions(student.username, { status, before: parseId(req.query.before) || 0, limit: 20 }),
                store.getResourceCategories({ includeInactive: true }),
                typeof store.getAllDegreeCourseRows === 'function' ? store.getAllDegreeCourseRows().catch(() => []) : []
            ]);
            const scope = representativeTermScope(courseRows, request?.department_id, request?.degree_course_id ?? null);
            return res.json({ status, counts: result.counts, nextBefore: result.nextBefore, submissions: result.submissions.map(row => submissionView(row, categories, scope.termLabel)) });
        } catch (error) {
            return errorResponse(res, error, 'Your submissions could not be loaded. Please try again.');
        }
    });

    // The bell's "Mark all read". The time is kept on the account, so the count stays at zero on every device.
    app.post('/api/representative/updates/read', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!await security.rateLimit(req, res, 'representative-updates-read', 30, 60)) return;
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to clear your notifications.' });
            await store.initialize();
            const readAt = await store.markRepresentativeUpdatesRead(student.username);
            if (!readAt) return res.status(403).json({ error: 'An admin must approve your representative request first.' });
            return res.status(204).end();
        } catch (error) {
            return errorResponse(res, error, 'Your notifications could not be updated. Please try again.');
        }
    });

    app.get('/api/representative/messages', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            const student = await getStudent(req);
            if (!student) return res.status(401).json({ error: 'Sign in to open representative chat.' });
            const request = await store.getRepresentativeRequest(student.username);
            if (request?.removed_at || request?.blocked_permanent || (request?.blocked_until && Date.parse(request.blocked_until) > Date.now())) {
                return res.status(403).json({ error: 'Your representative access has been paused by an administrator.' });
            }
            if (request?.status !== 'approved') return res.status(403).json({ error: 'Representative access must be approved before opening chat.' });
            const after = Math.max(0, Number.parseInt(req.query.after, 10) || 0);
            // The list is also fetched in the background while another screen is open; only read=1 (the chat is on screen) marks messages read.
            return res.json({ messages: await store.listRepresentativeMessages(student.username, { markRead: req.query.read === '1', after }) });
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
            // An approved link is saved under the category the representative chose; if the admin hid or deleted it, students would never see it.
            if (decision === 'approve' && typeof store.getResourceCategories === 'function') {
                const submission = typeof store.getRepresentativeSubmission === 'function' ? await store.getRepresentativeSubmission(id) : null;
                const slug = submission?.category || 'lectureVideo';
                const shown = await store.getResourceCategories();
                if (!shown.some(category => category.slug === slug)) {
                    return res.status(409).json({ error: `The category \"${slug}\" chosen for this link is hidden or deleted. Show it again under Document categories, then approve.` });
                }
            }
            const changed = await store.reviewRepresentativeSubmission(
                id, decision === 'approve', (await adminUsername(req.app.locals.portalStore) || 'admin'), cleanText(req.body?.note, 500),
                { audience: req.body?.audience === 'own' ? 'own' : 'requested' }
            );
            if (!changed) return res.status(409).json({ error: 'That link has already been reviewed.' });
            return res.json({ ok: true });
        } catch (error) {
            return errorResponse(res, error, 'The link could not be reviewed.');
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
                req.params.username, 'admin', (await adminUsername(req.app.locals.portalStore) || 'ULLMS Admin'), req.body?.message
            );
            if (!message) return res.status(400).json({ error: 'Messages must be 1–1,000 characters and the representative must be approved.' });
            return res.status(201).json({ message });
        } catch (error) {
            return errorResponse(res, error, 'The admin message could not be sent.');
        }
    });
}
