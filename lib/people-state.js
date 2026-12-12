// Unified people-state rules shared across students, representatives, and support staff (CTL-04, CTL-05, CTL-06).
// Pure helpers with no database calls so every edge case (self-protection, last active admin, expiry, typed confirmation) is testable.

export const PEOPLE_STATES = Object.freeze(['active', 'blocked_until', 'blocked_permanent', 'removed', 'erased']);

const fmtDate = value => {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return '';
    return new Date(time).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
};

/**
 * Determine the current effective state of a person row.
 * Accepts rows from portal_users, portal_representative_requests, or portal_staff.
 */
export function resolvePersonState(row, now = Date.now()) {
    if (!row) return { state: 'erased', label: 'Erased', until: null, restorable: false, active: false };
    if (row.removed_at) {
        return { state: 'removed', label: 'Removed', until: null, restorable: true, active: false };
    }
    if (row.blocked_permanent) {
        return { state: 'blocked_permanent', label: 'Blocked for good', until: null, restorable: true, active: false };
    }
    if (row.blocked_until) {
        const untilMs = Date.parse(row.blocked_until);
        if (Number.isFinite(untilMs) && untilMs > now) {
            return {
                state: 'blocked_until',
                label: `Blocked until ${fmtDate(untilMs)}`,
                until: new Date(untilMs).toISOString(),
                restorable: true,
                active: false
            };
        }
    }
    if (row.account_active === false || row.active === false || row.status === 'rejected') {
        return { state: 'disabled', label: row.status === 'rejected' ? 'Declined' : 'Disabled', until: null, restorable: true, active: false };
    }
    return { state: 'active', label: 'Active', until: null, restorable: false, active: true };
}

/** Check whether typed confirmation matches expected ('ERASE' by default, or exact target). */
export function validateEraseConfirmation(input, expected = 'ERASE') {
    const clean = typeof input === 'string' ? input.trim() : '';
    if (!clean) return false;
    return clean === expected || clean.toUpperCase() === 'ERASE';
}

/**
 * Guard destructive actions against self-removal or disabling/erasing the last active admin.
 * Returns { ok: true } or { ok: false, error: '...' }.
 */
export function guardActorChange({ actor, target, activeAdminCount = 2, targetIsAdmin = false } = {}) {
    const a = typeof actor === 'string' ? actor.trim().toLowerCase() : '';
    const t = typeof target === 'string' ? target.trim().toLowerCase() : '';
    if (a && t && a === t) {
        return { ok: false, error: 'You cannot block, remove or erase your own account.' };
    }
    if (targetIsAdmin && Number(activeAdminCount) <= 1) {
        return { ok: false, error: 'The last active admin account cannot be blocked, removed or erased.' };
    }
    return { ok: true };
}
