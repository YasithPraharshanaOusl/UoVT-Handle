// Admin access switches for students (Student settings page): who may sign up, who may open the account area, who may change the department.
// Pure rules, no database and no clock of their own (the caller passes `now`), so every rule can be tested.
//
//   signup      Allowed | Temporary allowed | Approve required | Block      a temporary window that ends falls back to "Approve required"
//   account     Allowed | Temporary allowed | Block                         a temporary window that ends falls back to "Block"
//   department  Allowed | Approve required | Block                          (a student changing faculty / department / degree in Profile & settings)
//
// "Temporary allowed" is stored as the mode `temporary` plus one end time (an ISO time), like the support-chat pause, so no table or
// column is added: portal_system_settings keeps `student_<name>_policy` and `student_<name>_until`.
import { remainingText } from './support-chat-pause.js';

export const POLICY_KINDS = Object.freeze({
    signup: Object.freeze({
        key: 'signup', title: 'Sign-up', modes: Object.freeze(['allowed', 'temporary', 'approve', 'block']), fallback: 'approve',
        help: 'Who can create a new student account on the sign-up page.'
    }),
    account: Object.freeze({
        key: 'account', title: 'Account page', modes: Object.freeze(['allowed', 'temporary', 'block']), fallback: 'block',
        help: 'Whether signed-in students can open their account area (dashboard, learning library, profile & settings).'
    }),
    department: Object.freeze({
        key: 'department', title: 'Changing the department', modes: Object.freeze(['allowed', 'approve', 'block']), fallback: null,
        help: 'Whether a student can change their university, faculty or department in Profile & settings.'
    })
});

export const MODE_LABELS = Object.freeze({ allowed: 'Allowed', temporary: 'Temporary allowed', approve: 'Approve required', block: 'Block' });

export const MAX_TEMPORARY_HOURS = 30 * 24;

export function isPolicyKind(kind) { return Object.hasOwn(POLICY_KINDS, kind); }

/** The mode when it belongs to this kind, else 'allowed' (a missing or damaged setting never closes anything). */
export function cleanMode(kind, value) {
    return isPolicyKind(kind) && POLICY_KINDS[kind].modes.includes(value) ? value : 'allowed';
}

/** A stored end time when it is a real ISO time (ending ...Z), else null. It may be in the past: that is how an ended window is known. */
export function cleanUntil(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) return null;
    return Number.isFinite(Date.parse(value)) ? new Date(Date.parse(value)).toISOString() : null;
}

/** Hours from "3" + "days" / "hours": plain digits, 1 to 30 days. Anything else (1e1, " 7 ", 0, 31 days) -> null. */
export function readDurationHours(amount, unit) {
    const text = typeof amount === 'number' ? String(amount) : amount;
    if (typeof text !== 'string' || !/^\d{1,4}$/.test(text)) return null;
    const hours = Number(text) * (unit === 'days' ? 24 : unit === 'hours' ? 1 : NaN);
    return Number.isFinite(hours) && hours >= 1 && hours <= MAX_TEMPORARY_HOURS ? hours : null;
}

/**
 * Read one policy form: { mode, amount, unit } -> { mode, until } or { error }. `until` is set only for a temporary mode.
 */
export function readPolicyForm(kind, body = {}, now = Date.now()) {
    if (!isPolicyKind(kind)) return { error: 'That setting is not known.' };
    const mode = typeof body.mode === 'string' ? body.mode : '';
    if (!POLICY_KINDS[kind].modes.includes(mode)) return { error: 'Choose one of the options.' };
    if (mode !== 'temporary') return { mode, until: null };
    const hours = readDurationHours(body.amount, body.unit);
    if (hours === null) return { error: 'For a temporary window enter how long it lasts: a whole number of hours or days, at most 30 days.' };
    return { mode, until: new Date(now + hours * 3600000).toISOString() };
}

/**
 * What a stored policy means right now. `stored` = { mode, until }.
 *   effective  allowed | approve | block   (the one that decides what students can do)
 *   ended      true when a temporary window has run out (the fallback is in force)
 *   until      the end time of a window that is still running, else null
 */
export function resolvePolicy(kind, stored = {}, now = Date.now()) {
    const mode = cleanMode(kind, stored?.mode);
    if (mode !== 'temporary') return { kind, mode, effective: mode, ended: false, until: null };
    const until = cleanUntil(stored?.until);
    if (until && Date.parse(until) > now) return { kind, mode, effective: 'allowed', ended: false, until };
    return { kind, mode, effective: POLICY_KINDS[kind].fallback || 'allowed', ended: true, until: null };
}

/** The three stored policies out of the system settings (the names getSystemSettings gives them). */
export function policiesFromSettings(settings = {}, now = Date.now()) {
    return {
        signup: resolvePolicy('signup', { mode: settings.signupPolicy, until: settings.signupUntil }, now),
        account: resolvePolicy('account', { mode: settings.accountPolicy, until: settings.accountUntil }, now),
        department: resolvePolicy('department', { mode: settings.departmentPolicy }, now)
    };
}

/** One plain sentence for the admin page: what is in force now. */
export function policySentence(resolved, now = Date.now()) {
    const { kind, mode, effective, ended, until } = resolved;
    if (kind === 'signup') {
        if (mode === 'allowed') return 'New students can sign up.';
        if (mode === 'approve') return 'New students can sign up, but each account waits for an admin to approve it.';
        if (mode === 'block') return 'Sign-up is closed. New students cannot create an account.';
        return ended
            ? 'The temporary sign-up window has ended. New accounts now wait for an admin to approve them.'
            : `Sign-up is open for ${remainingText(until, now)} more. After that, new accounts wait for an admin to approve them.`;
    }
    if (kind === 'account') {
        if (mode === 'allowed') return 'Students can open their account area.';
        if (mode === 'block') return 'The account area is closed. Students cannot open it.';
        return ended
            ? 'The temporary access has ended. The account area is closed.'
            : `The account area is open for ${remainingText(until, now)} more. After that it closes.`;
    }
    if (effective === 'approve') return 'A student can ask to change the department; it takes effect when an admin approves it.';
    if (effective === 'block') return 'Students cannot change their university, faculty or department.';
    return 'Students can change their department in Profile & settings.';
}

/** The sentence a student sees when the gate stops them. */
export function studentMessage(kind, resolved) {
    if (kind === 'signup') {
        if (resolved.effective === 'block') return 'Sign-up is closed right now. Please try again later or ask an administrator.';
        if (resolved.effective === 'approve') return 'New accounts wait for an administrator to approve them. You can sign in once yours is approved.';
    }
    if (kind === 'account' && resolved.effective === 'block') return 'The student account area is closed for now. Please try again later.';
    if (kind === 'department') {
        if (resolved.effective === 'block') return 'Changing your university, faculty or department is closed right now. Ask an administrator if yours is wrong.';
        if (resolved.effective === 'approve') return 'A change of department needs an administrator to approve it. Your request was sent.';
    }
    return '';
}

/**
 * Did the student's university or department change? The same ids (or, for a "Not listed" choice, the same names) = no change.
 * The degree course is not compared: a degree that is picked or filled in within the same department is not a change of department.
 */
export function organisationChanged(stored, next) {
    const id = value => (value === null || value === undefined || value === '' ? '' : String(value));
    const name = value => String(value ?? '').trim().toLowerCase();
    if (id(stored?.university_id) !== id(next?.universityId)) return true;
    if (id(stored?.department_id) !== id(next?.departmentId)) return true;
    if (id(next?.departmentId) === '' && (name(stored?.department) !== name(next?.departmentName) || name(stored?.faculty) !== name(next?.facultyName))) return true;
    return false;
}
