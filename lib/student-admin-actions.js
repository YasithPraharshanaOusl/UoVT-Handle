// What an admin can do to one student (the side panel) or to many selected students at once (the bulk bar).
// The rules live in lib/user-admin-store.js; this file reads the form, calls the store and writes plain sentences.
import { normalizeUsername } from './student-profile.js';
import { runIdentityAction } from './student-identity-admin.js';
import { PERIOD_PRE, readStudentPeriod, semesterNumber } from './library-period.js';

export const STUDENT_DETAILS_ACTION = 'update-student';
export const STUDENT_BULK_ACTION = 'bulk-students';
export const MAX_BULK_STUDENTS = 1000;

const BULK_KINDS = ['enable', 'disable', 'approve', 'move', 'semester', 'block', 'unblock', 'delete'];

export const BLOCK_CHOICES = [['1', '1 day'], ['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['30', '30 days'], ['90', '90 days'], ['180', '180 days'], ['365', '1 year'], ['custom', 'Other number of days…'], ['permanent', 'Permanently']];
const MAX_BLOCK_DAYS = 3650;

/** The "how long" fields of a block form: { days } for a set time, { days: null } for permanent, or null when the form is not valid. */
export function readBlockLength(body) {
    const choice = typeof body?.blockFor === 'string' ? body.blockFor.trim() : '';
    if (choice === 'permanent') return { days: null };
    const text = choice === 'custom' ? String(body?.blockDays ?? '').trim() : choice;
    if (!/^\d{1,4}$/.test(text)) return null;
    const days = Number(text);
    return days >= 1 && days <= MAX_BLOCK_DAYS ? { days } : null;
}

const untilText = until => new Date(until).toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });

/** Block or unblock one student from the side panel. Returns { message, messageType }. */
export async function runBlockAction(store, body, actor) {
    const username = normalizeUsername(body?.username);
    if (!username) return { message: 'The requested user action is invalid.', messageType: 'error' };
    try {
        if (body?.action === 'appeal-approve' || body?.action === 'appeal-decline') {
            const approve = body.action === 'appeal-approve';
            if (!await store.decideAppeal(username, approve ? 'approved' : 'declined', actor)) return { message: 'That review request was already answered or no longer exists.', messageType: 'error' };
            await Promise.resolve(store.recordSecurityEvent?.({ eventType: approve ? 'student_unblocked' : 'block_review_declined', severity: 'info', actor, detail: approve ? 'Admin approved a block review request and lifted the block.' : 'Admin declined a block review request.' })).catch(() => {});
            return approve
                ? { message: `${username}'s request was approved. The block is lifted and they can sign in again.`, messageType: 'success' }
                : { message: `${username}'s request was declined. The block stays. They can send a new request later.`, messageType: 'success' };
        }
        if (body?.action === 'unblock-account') {
            if (!await store.unblockStudent(username)) return { message: 'That student account could not be found.', messageType: 'error' };
            await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'student_unblocked', severity: 'info', actor, detail: 'Admin lifted the block on a student account.' })).catch(() => {});
            return { message: `${username} is unblocked and can sign in again. Their e-mail address can be used again too.`, messageType: 'success' };
        }
        const length = readBlockLength(body);
        if (!length) return { message: 'Choose how long to block the student: a number of days from 1 to 3650, or permanently.', messageType: 'error' };
        const result = await store.blockStudent(username, { days: length.days, reason: body?.blockReason });
        if (!result.ok) return { message: 'That student account could not be found.', messageType: 'error' };
        await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'student_blocked', severity: 'warning', actor, detail: `Admin blocked a student account ${length.days === null ? 'permanently' : `for ${length.days} day(s)`}.` })).catch(() => {});
        return {
            message: result.permanent
                ? `${username} is blocked permanently and signed out. Nobody can open a new account with their e-mail address.`
                : `${username} is blocked until ${untilText(result.until)} and signed out. The block ends by itself on that day.`,
            messageType: 'success'
        };
    } catch (error) {
        console.error('Student block failed:', error);
        return { message: 'The block could not be saved. Nothing was changed; try again.', messageType: 'error' };
    }
}

function positiveInt(value) {
    return typeof value === 'string' && /^\d{1,12}$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null;
}

/** The semester field: '' keeps it, 1-17 (with 9 reserved for Pre-academic) sets it, anything else is invalid. */
export function readSemester(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text === '') return null;
    return readStudentPeriod(text) ?? undefined;
}

/** The usernames of a bulk form: one `usernames` field per student, cleaned, de-duplicated and capped. */
export function readUsernames(value) {
    const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
    const seen = new Set();
    for (const item of list) {
        const name = normalizeUsername(item);
        if (name) seen.add(name);
        if (seen.size >= MAX_BULK_STUDENTS) break;
    }
    return [...seen];
}

/** Save the side panel for one student. Returns { message, messageType }. */
export async function runStudentDetailsAction(store, support, body, actor) {
    const current = normalizeUsername(body?.username);
    if (!current) return { message: 'The requested user action is invalid.', messageType: 'error' };
    const semester = readSemester(body?.semester);
    if (semester === undefined) return { message: 'Choose a current study period from 1 to 24, or Pre-academic.', messageType: 'error' };
    const departmentId = positiveInt(body?.newDepartmentId);
    const indexNo = typeof body?.indexNo === 'string' ? body.indexNo.trim().slice(0, 40) : undefined;
    let name = current;
    const notes = [];
    const wantsIdentity = (typeof body?.newUsername === 'string' && body.newUsername.trim() && body.newUsername.trim() !== current)
        || typeof body?.newEmail === 'string';
    if (wantsIdentity) {
        const identity = await runIdentityAction(store, support, { ...body, username: current }, actor);
        if (identity.messageType === 'error') return identity;
        if (!/^Nothing was changed/.test(identity.message)) notes.push(identity.message);
        const renamed = typeof body?.newUsername === 'string' ? normalizeUsername(body.newUsername) : null;
        if (renamed) name = renamed;
    }
    try {
        const result = await store.updateStudentDetails(name, {
            indexNo, currentSemester: semester === null ? undefined : semester, departmentId: departmentId || undefined
        });
        if (result.status === 'missing') return { message: 'That student account could not be found.', messageType: 'error' };
        if (result.status === 'department_missing') return { message: 'That department could not be found. Nothing about the department was changed.', messageType: 'error' };
        if (result.status === 'index_taken') return { message: 'Another student already uses this index number.', messageType: 'error' };
        await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'student_details_changed', severity: 'info', actor, detail: 'Admin edited the details of a student account.' })).catch(() => {});
        return { message: notes.length ? notes.join(' ') : `Saved the details of ${name}.`, messageType: 'success' };
    } catch (error) {
        console.error('Student details change failed:', error);
        return { message: 'The details could not be saved. Nothing else was changed; try again.', messageType: 'error' };
    }
}

/** Run one change on every selected student. Returns { message, messageType }. */
export async function runBulkStudentAction(store, body, actor, { clearBlockCache } = {}) {
    const kind = BULK_KINDS.includes(body?.bulk) ? body.bulk : null;
    const usernames = readUsernames(body?.usernames);
    if (!kind || !usernames.length) return { message: 'Select at least one student and choose what to do.', messageType: 'error' };
    const plural = count => `${count} student${count === 1 ? '' : 's'}`;
    try {
        let changed = 0;
        let text = '';
        if (kind === 'enable' || kind === 'disable') {
            for (const name of usernames) if (await store.setUserAccountActive(name, kind === 'enable')) changed += 1;
            text = kind === 'enable' ? `${plural(changed)} can sign in again.` : `${plural(changed)} disabled and signed out.`;
        } else if (kind === 'block' || kind === 'unblock') {
            const length = kind === 'block' ? readBlockLength(body) : null;
            if (kind === 'block' && !length) return { message: 'Choose how long to block the selected students: a number of days from 1 to 3650, or permanently.', messageType: 'error' };
            for (const name of usernames) {
                if (kind === 'unblock' ? await store.unblockStudent(name) : (await store.blockStudent(name, { days: length.days, reason: body?.blockReason })).ok) changed += 1;
            }
            text = kind === 'unblock'
                ? `${plural(changed)} unblocked.`
                : `${plural(changed)} blocked ${length.days === null ? 'permanently' : `for ${length.days} day${length.days === 1 ? '' : 's'}`} and signed out.`;
        } else if (kind === 'approve') {
            for (const name of usernames) {
                const result = await store.approveUserAccount(name, actor, { unblockDevice: false });
                if (result.approved) changed += 1;
            }
            clearBlockCache?.();
            text = `${plural(changed)} approved and able to sign in.`;
        } else if (kind === 'delete') {
            if (body?.confirmDelete !== 'yes') return { message: 'Tick the box to confirm the permanent deletion.', messageType: 'error' };
            for (const name of usernames) if (await store.deleteUser(name)) changed += 1;
            text = `${plural(changed)} and their sessions permanently deleted.`;
        } else if (kind === 'move') {
            const departmentId = positiveInt(body?.targetDepartmentId);
            if (!departmentId) return { message: 'Choose the department to move the selected students to.', messageType: 'error' };
            changed = await store.moveStudentsToDepartment(usernames, departmentId);
            if (!changed) return { message: 'That department could not be found. Nothing was changed.', messageType: 'error' };
            text = `${plural(changed)} moved to the chosen department (university and faculty follow it).`;
        } else {
            const semester = readSemester(body?.semester);
            if (!semester) return { message: 'Choose a study period from 1 to 24, or Pre-academic.', messageType: 'error' };
            changed = await store.setStudentsSemester(usernames, semester);
            text = `${plural(changed)} set to ${semester === PERIOD_PRE ? 'Pre-academic' : `period ${semesterNumber(semester)}`}.`;
        }
        await Promise.resolve(store.recordSecurityEvent?.({ eventType: 'student_bulk_change', severity: kind === 'delete' ? 'warning' : 'info', actor, detail: `Admin ran "${kind}" on ${usernames.length} student account(s).` })).catch(() => {});
        return { message: text, messageType: changed ? 'success' : 'error' };
    } catch (error) {
        console.error('Bulk student change failed:', error);
        return { message: 'The change could not be finished. Some students may have been changed; check the list and try again.', messageType: 'error' };
    }
}
