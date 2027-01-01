// The list of every API route: one line each. It feeds the /api index page, the JSON 404 / 405 answers and the tests
// (a test fails when a route exists in the code but not here, or here but not in the code).
// To add an API route: write it in its api/*.js file, then add one line here.
//
// access: 'public' anyone | 'student' signed-in student | 'student-or-guest' | 'representative' approved representative
//         'admin' admin sign-in | 'developer' developer sign-in | 'cron' Authorization: Bearer <CRON_SECRET>
export const API_ROUTES = [
    // This index
    { group: 'Index', method: 'GET', path: '/api', access: 'public', summary: 'This list. A page for people; JSON when you send Accept: application/json or ?format=json.', answers: '200 page or JSON' },
    // Public lists
    { group: 'Public lists', method: 'GET', path: '/api/departments', access: 'public', summary: 'Active departments for the sign-up form.', answers: '200 JSON array' },
    { group: 'Public lists', method: 'GET', path: '/api/organization-options', access: 'public', summary: 'Campus, faculty and department choices.', answers: '200 JSON' },
    { group: 'Public lists', method: 'GET', path: '/api/announcements', access: 'public', summary: 'Notices shown on the home page (up to 3).', answers: '200 [{ id, severity, title, message }], 503' },
    { group: 'Public lists', method: 'GET', path: '/api/special-days', access: 'public', summary: 'Special-day visual effects active on the current Sri Lankan date.', answers: '200 { today, timeZone, events }, 503' },
    { group: 'Public lists', method: 'GET', path: '/api/seasonal-music', access: 'public', summary: 'Fresh signed GET for an allowlisted New Year track (?track=before|countdown|after|voice-si|voice-en; format=json for the audio cache).', answers: '307 redirect or 200 { url }, 404 unknown track, 503 unavailable' },
    { group: 'Public lists', method: 'GET', path: '/api/site-content', access: 'public', summary: 'The main text block of About, Services or Contact (?page=about|services|contact).', answers: '200 { page, html }, 400 bad page, 503' },
    { group: 'Public lists', method: 'GET', path: '/api/site-languages', access: 'public', summary: 'Languages the site can be shown in.', answers: '200 { defaultLanguage, languages }' },
    { group: 'Public lists', method: 'GET', path: '/api/translations', access: 'public', summary: 'Translations for one language (?locale=si).', answers: '200 { locale, translations }' },
    // Student actions
    { group: 'Student', method: 'GET', path: '/api/student/library', access: 'student', summary: 'The library of the student\'s department and the ids of the resources the student pinned.', answers: '200 { database, pinnedIds, lastVisitAt, myRatings }, 401, 403 profile not complete, 503' },
    { group: 'Student', method: 'GET', path: '/api/student/session', access: 'student', summary: 'Is the student still signed in? Asked when the browser brings a student page back from its back/forward cache.', answers: '200 { ok: true } | 401 | 503' },
    { group: 'Student', method: 'GET', path: '/api/student/portal', access: 'student', summary: 'What the student menu shows: the categories, the Pin Board (up to 5) and the announcements (up to 10).', answers: '200 { categories, pins, announcements }, 401, 403 profile not complete, 503' },
    { group: 'Student', method: 'GET', path: '/api/student/dashboard', access: 'student', summary: 'The numbers of the student dashboard: account, this semester library counts, subjects per semester, the last resources opened, and what is new (links added in the last 30 days).', answers: '200 { name, semester, department, faculty, university, stats, categories, bySemester, recent, whatsNew }, 401, 403 profile not complete, 503' },
    { group: 'Student', method: 'POST', path: '/api/resource-rating', access: 'student', summary: 'Set or remove a student resource vote.', body: '{ resourceId, helpful } or { resourceId, remove: true }', answers: '200 counts and myRating, 404 gone' },
    { group: 'Student', method: 'POST', path: '/api/resource-report', access: 'student', summary: 'Tell the admin that a resource link does not work (one report per student and link).', body: '{ resourceId }', answers: '201 reported, 200 already reported, 404 gone' },
    { group: 'Student', method: 'POST', path: '/api/student-pins', access: 'student', summary: 'Pin a resource (up to 5).', body: '{ resourceId }', answers: '201, 409 board full' },
    { group: 'Student', method: 'DELETE', path: '/api/student-pins', access: 'student', summary: 'Unpin a resource.', body: '{ resourceId }', answers: '200 { removed }' },
    { group: 'Student', method: 'POST', path: '/api/resource-click', access: 'student', summary: 'Count one open of a resource.', body: '{ resourceId }', answers: '204' },
    { group: 'Student', method: 'POST', path: '/api/announcements/read', access: 'student', summary: 'Mark every announcement published so far as read for this student (the bell count goes to zero).', answers: '204' },
    { group: 'Student', method: 'POST', path: '/api/announcements/:id/dismiss', access: 'student', summary: 'Hide one announcement for this student.', answers: '204' },
    { group: 'Student', method: 'GET', path: '/api/birthday', access: 'student', summary: 'Is it this student\'s birthday today (own status only).', answers: '200 { today, birthday, ... }' },
    // Support chat
    { group: 'Support chat', method: 'GET', path: '/api/support/status', access: 'student-or-guest', summary: 'Is the chat on, is the bot on.', answers: '200 JSON' },
    { group: 'Support chat', method: 'GET', path: '/api/support/thread', access: 'student-or-guest', summary: 'The caller\'s current conversation (older widgets).', answers: '200 JSON' },
    { group: 'Support chat', method: 'GET', path: '/api/support/poll', access: 'student-or-guest', summary: 'Light poll: { unchanged: true } or the new messages.', answers: '200 JSON' },
    { group: 'Support chat', method: 'POST', path: '/api/support/message', access: 'student-or-guest', summary: 'Send a chat message.', body: '{ text, email?, category? }', answers: '200, 400, 429' },
    { group: 'Support chat', method: 'POST', path: '/api/support/handoff', access: 'student-or-guest', summary: 'Ask for a person.', answers: '200 { ticketId }' },
    { group: 'Support chat', method: 'POST', path: '/api/support/rate', access: 'student-or-guest', summary: 'Rate a bot answer.', body: '{ messageId, helpful }', answers: '200' },
    { group: 'Support chat', method: 'POST', path: '/api/support/rate-support', access: 'student-or-guest', summary: 'Rate a closed chat 1 to 5.', body: '{ conversationId, score }', answers: '200, 409' },
    { group: 'Support chat', method: 'POST', path: '/api/support/close', access: 'student-or-guest', summary: 'Close the caller\'s open chat.', answers: '200' },
    { group: 'Support chat', method: 'GET', path: '/api/support-status', access: 'public', summary: 'Old chat-availability call kept for cached scripts.', answers: '200 { enabled }' },
    // Representative
    { group: 'Representative', method: 'GET', path: '/api/representative/me', access: 'student', summary: 'The representative workspace of the signed-in student.', answers: '200 JSON, 401' },
    { group: 'Representative', method: 'POST', path: '/api/representative/request', access: 'student', summary: 'Ask for representative access.', answers: '200, 202 pending' },
    { group: 'Representative', method: 'POST', path: '/api/representative/submissions', access: 'representative', summary: 'Send department video links.', body: '{ title, course, semester, url, resendOf? } or { mode: "bulk", links, course, semester }; resendOf = the id of a link that needed changes', answers: '201' },
    { group: 'Representative', method: 'GET', path: '/api/representative/submissions', access: 'representative', summary: 'My submissions: every link the representative sent, newest first (?status=all|pending|rejected|approved, ?before=id).', answers: '200 { submissions, counts, nextBefore }, 401, 403' },
    { group: 'Representative', method: 'POST', path: '/api/representative/updates/read', access: 'representative', summary: 'The bell\'s "Mark all read": every update up to now counts as read, saved on the representative\'s account.', answers: '204' },
    { group: 'Representative', method: 'GET', path: '/api/representative/messages', access: 'representative', summary: 'Chat with the admin (?after=id).', answers: '200 { messages }' },
    { group: 'Representative', method: 'POST', path: '/api/representative/messages', access: 'representative', summary: 'Send a message to the admin.', body: '{ message }', answers: '201' },
    // Admin
    { group: 'Admin', method: 'GET', path: '/team/admin/api/resource-studio/resources/:id/placements', access: 'admin', summary: 'A private, paged view of one resource’s academic placements.', answers: '200 { items, total, page, pageSize, pageCount }, 400, 401, 404, 503' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/resource-covers', access: 'admin', summary: 'Read automatic cover status counts and up to 100 problem or fallback resources.', answers: '200 { counts, issues }, 401, 503' },
    { group: 'Admin', method: 'POST', path: '/team/admin/api/resource-covers', access: 'admin', summary: 'Generate a bounded batch of automatic cover URLs.', body: '{ mode: missing|failed|unsupported|refresh, after: number }', answers: '200 progress, 400, 401, 409 busy, 503' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/navigation-counts', access: 'admin', summary: 'Unread counts for the admin menu.', answers: '200 { messages, support }' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/notifications', access: 'admin', summary: 'The bell: things that need attention and the latest alerts.', answers: '200 { unread, total, tasks, items }' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/stats', access: 'admin', summary: 'Dashboard numbers.', answers: '200 JSON' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/special-day-preview', access: 'admin', summary: 'Read-only visual preview data for an Admin-selected special-day theme.', answers: '200 { preview, events }, 401, 400, 503' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/representatives', access: 'admin', summary: 'Representative requests, videos and chats.', answers: '200 JSON' },
    { group: 'Admin', method: 'POST', path: '/team/admin/api/representatives/:username/request', access: 'admin', summary: 'Approve or reject a representative request.', body: '{ decision: "approve" | "reject" }', answers: '200, 409' },
    { group: 'Admin', method: 'POST', path: '/team/admin/api/representatives/submissions/:id', access: 'admin', summary: 'Approve or reject a video.', body: '{ decision, note? }', answers: '200, 409' },
    { group: 'Admin', method: 'GET', path: '/team/admin/api/representatives/:username/messages', access: 'admin', summary: 'One representative\'s chat.', answers: '200 { messages }' },
    { group: 'Admin', method: 'POST', path: '/team/admin/api/representatives/:username/messages', access: 'admin', summary: 'Message a representative.', body: '{ message }', answers: '201' },
    { group: 'Admin', method: 'DELETE', path: '/team/admin/api/representatives/:username/messages', access: 'admin', summary: 'Remove one representative\'s whole chat.', answers: '200 { removed }' },
    // Management workspace
    { group: 'Management', method: 'GET', path: '/team/management/api/representatives', access: 'manager', summary: 'Representative requests, submissions and conversations.', answers: '200 JSON' },
    { group: 'Management', method: 'POST', path: '/team/management/api/representatives/:username/request', access: 'manager', summary: 'Approve or reject a representative request.', body: '{ decision }', answers: '200, 409' },
    { group: 'Management', method: 'POST', path: '/team/management/api/representatives/submissions/:id', access: 'manager', summary: 'Approve or reject a representative submission.', body: '{ decision, note?, audience? }', answers: '200, 409' },
    { group: 'Management', method: 'GET', path: '/team/management/api/representatives/:username/messages', access: 'manager', summary: 'Read one representative conversation.', answers: '200 { messages }' },
    { group: 'Management', method: 'POST', path: '/team/management/api/representatives/:username/messages', access: 'manager', summary: 'Reply to a representative.', body: '{ message }', answers: '201' },
    { group: 'Management', method: 'DELETE', path: '/team/management/api/representatives/:username/messages', access: 'manager', summary: 'Clear one representative conversation.', answers: '200 { removed }' },
    // Developer
    { group: 'Developer', method: 'GET', path: '/team/develop/api/navigation-counts', access: 'developer', summary: 'Unread count for the developer menu.', answers: '200 { messages }' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/stats', access: 'developer', summary: 'Dashboard, health and settings.', answers: '200 JSON' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/health', access: 'developer', summary: 'Runtime health and deployment.', answers: '200 JSON' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/export', access: 'developer', summary: 'Download one table (?table=&format=csv|json).', answers: 'file download, 400' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/audit/export', access: 'developer', summary: 'Download the filtered security audit.', answers: 'file download' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/backup', access: 'developer', summary: 'Download a backup of the main tables.', answers: 'file download' },
    { group: 'Developer', method: 'GET', path: '/team/develop/api/schema', access: 'developer', summary: 'Table and column names for the SQL console.', answers: '200 JSON' },
    { group: 'Developer', method: 'POST', path: '/team/develop/api/query', access: 'developer', summary: 'Run one read-only SQL statement.', body: '{ sql, limit? }', answers: '200 rows, 400' },
    // Scheduled jobs
    { group: 'Scheduled jobs', method: 'GET', path: '/api/cron/backup', access: 'cron', summary: 'Nightly backup (or database ping).', answers: '200, 401' },
    { group: 'Scheduled jobs', method: 'GET', path: '/api/cron/maintenance', access: 'cron', summary: 'Daily clean-up of old rows.', answers: '200, 207, 401' },
];

export const ACCESS_LABEL = {
    public: 'Anyone', student: 'Signed-in student', 'student-or-guest': 'Student or guest', representative: 'Approved representative',
    admin: 'Admin', manager: 'System Manager', developer: 'Developer', cron: 'Scheduled job (secret)'
};

/** Turns '/api/announcements/:id/dismiss' into a regular expression that matches one real address. */
export function routePattern(path) {
    return new RegExp('^' + path.split('/').map(part => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '/?$');
}

const PATTERNS = API_ROUTES.map(route => ({ ...route, pattern: routePattern(route.path) }));

/** Methods the API offers for this address ([] when the address is not an API route). */
export function methodsFor(path) {
    const methods = new Set();
    for (const route of PATTERNS) if (route.pattern.test(path)) methods.add(route.method);
    if (methods.has('GET')) methods.add('HEAD');
    return [...methods];
}
