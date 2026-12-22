// ROLE-01: one table that says what each role may do. A page or API route asks "may this role do X?" (can) instead of
// comparing role names itself, so a rule changes in one place and the table below is the document.
// Only abilities that exist in the code today are listed. Add a line here first, then guard the page with it.
//
// Roles: student, representative, support, manager, admin, developer.
// admin is the top role for the support workspace; developer and support are separate sides; representatives and
// students never reach any /team workspace except their own pages.
export const ROLES = Object.freeze(['student', 'representative', 'support', 'manager', 'admin', 'developer', 'translator']);

const TABLE = {
    // support workspace (/team/support)
    'support.inbox.view': ['support', 'admin'],
    'support.group.use': ['support', 'manager', 'admin'], // private group only, not permission to access student chat
    'support.chat.reply': ['support', 'admin'],
    'support.chat.escalate': ['support'],       // support sends a chat to the admin
    'support.handoffs.review': ['admin'],       // admin reads and answers escalations sent by support
    'support.handoffs.close': ['support', 'admin'], // support can resolve student-to-support tickets
    'support.bot.manage': ['support', 'admin'], // maintain knowledge-base answers and saved replies
    'support.bot.configure': ['admin'],         // the global bot switch and answers
    'support.staff.manage': ['admin'],          // create, disable, reset support staff
    'management.dashboard.view': ['manager', 'admin'],
    'management.staff.manage': ['manager', 'admin'],
    'management.representatives.manage': ['manager', 'admin'],
    'management.permissions.view': ['manager', 'admin'],
    'management.activity.view': ['manager', 'admin'],
    'management.account.view': ['manager', 'admin'],
    'management.account.manage': ['manager', 'admin'],
    'management.moderators.manage': ['manager', 'admin'],
    'management.lecturers.review': ['manager', 'admin'],
    'support.export': ['admin'],                // JSON copy of the support chat
    'admin.supportchat.control': ['admin'],     // pause, switch off and switch on the student support chat from the admin panel
    'admin.system.control': ['admin'],          // pause the whole system for a time and set a notice message
    // the admin and developer team conversation
    'team.chat.use': ['admin', 'developer'],
    'team.chat.clear': ['admin'],
    // spaces
    'admin.dashboard.use': ['admin'],
    'admin.management.accounts.manage': ['admin'],
    'admin.students.manage': ['admin'],
    'admin.representatives.manage': ['admin'],
    'admin.storage.view': ['admin'],
    'admin.sessions.manage': ['admin'],
    'admin.account.manage': ['admin'],
    'admin.resources.add': ['admin'],
    'admin.settings.manage': ['admin'],
    'admin.handbooks.manage': ['admin'],        // degree courses under a department (and, later, handbooks and timetables)
    'admin.site.edit': ['admin'],
    'admin.translator.manage': ['admin'],
    'admin.translators.manage': ['admin'],
    'admin.translations.assign': ['admin'],
    'admin.translations.review': ['admin'],
    'translator.workspace.view': ['translator'],
    'translator.tasks.view': ['translator'],
    'translator.drafts.edit': ['translator'],
    'translator.tasks.submit': ['translator'],
    'translator.account.manage': ['translator'],
    'admin.lecturers.manage': ['admin'],
    'developer.console.use': ['developer'],
    'developer.account.manage': ['developer'],
    'developer.accounts.view': ['developer'],
    'developer.database.view': ['developer'],
    'developer.security.manage': ['developer'],
    'developer.sql.run': ['developer'],
    'developer.data.export': ['developer'],     // JSON export, audit export, backup
    'developer.settings.manage': ['developer'],
    'representative.share': ['representative'],
    'student.library.view': ['student']
};

export const CAPABILITIES = Object.freeze(Object.keys(TABLE));

/** true only when the role is listed for the capability. Unknown role or capability -> false. */
export function can(role, capability) {
    return Object.hasOwn(TABLE, capability) && TABLE[capability].includes(role);
}

/** The one rule behind allow(res, ...) in lib/team.js: a capability name asks the table, an array of role names is checked directly. */
export function isAllowed(role, rolesOrCapability) {
    return Array.isArray(rolesOrCapability) ? rolesOrCapability.includes(role) : can(role, rolesOrCapability);
}

/** The roles that hold a capability (for a message such as "needs the admin role"). Unknown capability -> []. */
export function rolesFor(capability) {
    return Object.hasOwn(TABLE, capability) ? [...TABLE[capability]] : [];
}
