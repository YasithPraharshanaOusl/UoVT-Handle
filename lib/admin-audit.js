// The admin "Audit log": which admin did what, and when. Events are stored in portal_security_events (lib/security-event-store.js).
// This file knows (1) which admin form actions are written to the log, and (2) the plain-English name of every event the admin may see.

// event type -> [label, group]. Only these are shown on the admin Audit log (login-trap hits, developer tools and the like stay with Developer).
export const AUDIT_EVENTS = {
    resource_added: ['Link added', 'Links'],
    resource_places_changed: ['Link academic places changed', 'Links'],
    resource_edited: ['Link edited', 'Links'],
    resource_visibility_changed: ['Link audience changed', 'Links'],
    resource_bulk_audience_changed: ['Link audiences changed in bulk', 'Links'],
    resource_toggled: ['Link hidden or shown', 'Links'],
    resource_deleted: ['Link deleted', 'Links'],
    link_check_started: ['Link check started', 'Links'],
    link_reports_cleared: ['Link reports cleared', 'Links'],
    link_report_fixed: ['Link report: fixed', 'Links'],
    link_report_reviewing: ['Link report: reviewing', 'Links'],
    link_report_ignored: ['Link report: ignored', 'Links'],
    category_added: ['Category added', 'Categories'],
    category_updated: ['Category edited', 'Categories'],
    category_toggled: ['Category hidden or shown', 'Categories'],
    category_deleted: ['Category deleted', 'Categories'],
    category_reordered: ['Categories reordered', 'Categories'],
    organization_changed: ['University, faculty or department changed', 'Organisation'],
    organization_deleted: ['University, faculty or department deleted', 'Organisation'],
    organization_renamed: ['Renamed', 'Organisation'],
    organization_bulk_change: ['Bulk change', 'Organisation'],
    announcement_created: ['Announcement published', 'Announcements'],
    announcement_updated: ['Announcement edited', 'Announcements'],
    announcement_toggled: ['Announcement hidden or shown', 'Announcements'],
    announcement_deleted: ['Announcement deleted', 'Announcements'],
    trash_restored: ['Restored from Recycle bin', 'Recycle bin'],
    trash_deleted_forever: ['Deleted for good', 'Recycle bin'],
    trash_emptied: ['Recycle bin emptied', 'Recycle bin'],
    students_exported: ['Students downloaded as CSV', 'Students'],
    students_imported: ['Students semesters updated from CSV', 'Students'],
    student_blocked: ['Student blocked', 'Students'],
    student_unblocked: ['Student unblocked', 'Students'],
    block_review_declined: ['Block review declined', 'Students'],
    student_details_changed: ['Student details changed', 'Students'],
    student_identity_changed: ['Student identity changed', 'Students'],
    student_bulk_change: ['Students bulk change', 'Students'],
    student_import: ['Students imported', 'Students'],
    student_export: ['Students list downloaded', 'Students'],
    site_content_changed: ['Site page changed', 'Site'],
    settings_changed: ['Settings changed', 'Settings'],
    audit_exported: ['Audit log downloaded', 'Sign-in'],
    admin_login: ['Admin signed in', 'Sign-in'],
    admin_credentials_changed: ['Admin sign-in changed', 'Sign-in']
};
export const AUDIT_TYPES = Object.keys(AUDIT_EVENTS);
export const auditLabel = type => AUDIT_EVENTS[type]?.[0] || String(type || '').replace(/_/g, ' ');

// Admin form action -> [event type, severity, name of the field that says which item]
const SETTINGS_ACTIONS = {
    'update-resource-details': ['resource_edited', 'info', 'resourceId'],
    'update-visibility': ['resource_visibility_changed', 'info', 'resourceId'],
    'bulk-audience': ['resource_bulk_audience_changed', 'info', null],
    'toggle-resource': ['resource_toggled', 'info', 'resourceId'],
    'delete-resource': ['resource_deleted', 'warning', 'resourceId'],
    'check-links': ['link_check_started', 'info', null],
    'add-resource-category': ['category_added', 'info', 'label'],
    'update-resource-category': ['category_updated', 'info', 'slug'],
    'toggle-resource-category': ['category_toggled', 'info', 'slug'],
    'delete-resource-category': ['category_deleted', 'warning', 'slug'],
    'reorder-resource-categories': ['category_reordered', 'info', null],
    'add-university': ['organization_changed', 'info', 'name'],
    'toggle-university': ['organization_changed', 'info', 'id'],
    'delete-university': ['organization_deleted', 'warning', 'id'],
    'add-faculty': ['organization_changed', 'info', 'name'],
    'toggle-faculty': ['organization_changed', 'info', 'id'],
    'delete-faculty': ['organization_deleted', 'warning', 'id'],
    'add-department': ['organization_changed', 'info', 'name'],
    'toggle-department': ['organization_changed', 'info', 'id'],
    'delete-department': ['organization_deleted', 'warning', 'id']
};
const ANNOUNCEMENT_ACTIONS = {
    create: ['announcement_created', 'info'],
    update: ['announcement_updated', 'info'],
    toggle: ['announcement_toggled', 'info'],
    delete: ['announcement_deleted', 'warning']
};
const TRASH_ACTIONS = {
    restore: ['trash_restored', 'info'],
    'delete-forever': ['trash_deleted_forever', 'warning'],
    empty: ['trash_emptied', 'warning']
};

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** What to write to the log for one finished form: { eventType, severity, subject, detail }, or null when the action is not logged or did not work. */
export function auditEntryFor(area, body, outcome) {
    if (!outcome || outcome.messageType !== 'success') return null;
    const action = body?.action;
    const table = area === 'announcements' ? ANNOUNCEMENT_ACTIONS : area === 'trash' ? TRASH_ACTIONS : SETTINGS_ACTIONS;
    const spec = table[action];
    if (!spec) return null;
    const field = area === 'settings' ? spec[2] : 'id';
    const subject = field ? clip(body?.[field] ?? (Array.isArray(body?.ids) ? body.ids.join(',') : body?.ids), 80) : '';
    return { eventType: spec[0], severity: spec[1], subject: subject || null, detail: clip(outcome.message, 400) };
}

/** Write it down. Never throws: a log problem must not undo or hide an admin's change. */
export async function recordAdminAudit(store, area, body, outcome, actor) {
    try {
        const entry = auditEntryFor(area, body, outcome);
        if (!entry || typeof store?.recordSecurityEvent !== 'function') return;
        await store.recordSecurityEvent({ ...entry, actor: actor || 'admin' });
    } catch (error) {
        console.error('Audit entry could not be written:', error.message);
    }
}

const cleanDate = value => {
    const text = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
    const parsed = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text ? '' : text;
};

/** The audit page filters from the address, kept only when they are valid (type from the list, dates as real days). */
export function readAuditFilters(query = {}) {
    const type = AUDIT_TYPES.includes(query.type) ? query.type : '';
    const severity = ['info', 'warning', 'critical'].includes(query.severity) ? query.severity : '';
    const from = cleanDate(query.from);
    const to = cleanDate(query.to);
    const who = typeof query.who === 'string' ? query.who.trim().slice(0, 80) : '';
    return {
        who, type, severity, from, to,
        store: {
            actor: who,
            eventTypes: type ? [type] : AUDIT_TYPES,
            severity,
            from: from ? `${from}T00:00:00Z` : '',
            // "to" is the last day shown, so the search stops at the start of the next day.
            to: to ? new Date(new Date(`${to}T00:00:00Z`).getTime() + 86400000).toISOString() : ''
        }
    };
}
