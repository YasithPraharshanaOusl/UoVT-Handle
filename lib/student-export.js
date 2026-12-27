// The Students page "Export CSV": the list the admin is looking at (same search, group, university and department), one row per student.
// Only what the Students page already shows: no password, no session, no token, no phone number. toCsv (api/helpers.js) guards formula cells.
import { periodShort } from './library-period.js';

export const MAX_EXPORT_ROWS = 10000;

export const STUDENT_EXPORT_COLUMNS = Object.freeze(['username', 'index_number', 'university_email', 'university', 'faculty', 'department', 'semester', 'account_status', 'email_verified', 'created']);

const day = value => { const time = value ? new Date(value) : null; return time && !Number.isNaN(time.getTime()) ? time.toISOString().slice(0, 10) : ''; };

/** The account state in plain words, in the same order the Students page decides it. */
export function exportStatus(user = {}) {
    if (user.account_locked) return 'Locked';
    if (user.account_approved === false) return 'Awaiting approval';
    if (user.account_active === false && user.blocked_permanent) return 'Blocked permanently';
    if (user.account_active === false && user.blocked_until) return 'Blocked until ' + day(user.blocked_until);
    if (user.account_active === false) return 'Disabled';
    return 'Active';
}

export function studentExportRows(users = []) {
    return users.slice(0, MAX_EXPORT_ROWS).map(user => ({
        username: user.username || '',
        index_number: user.university_index_no || '',
        university_email: user.university_email || '',
        university: user.university || '',
        faculty: user.faculty || '',
        department: user.department || '',
        semester: periodShort(user.current_semester),
        account_status: exportStatus(user),
        email_verified: user.email_verified === false ? 'No' : 'Yes',
        created: day(user.created_at)
    }));
}

export function studentExportName(now = new Date()) { return `students-${day(now) || 'export'}.csv`; }

/** One line for the audit log: how many students and which filters. */
export function studentExportDetail(count, { query = '', scope = 'all', campusScope = 'all', universityId = null, departmentId = null } = {}) {
    const filters = [query ? `search "${String(query).slice(0, 40)}"` : '', scope !== 'all' ? `group ${scope}` : '', campusScope !== 'all' ? `campus ${campusScope}` : '', universityId ? `university ${universityId}` : '', departmentId ? `department ${departmentId}` : ''].filter(Boolean);
    return `${count} student${count === 1 ? '' : 's'} downloaded as CSV${filters.length ? ' (' + filters.join(', ') + ')' : ''}.`;
}
