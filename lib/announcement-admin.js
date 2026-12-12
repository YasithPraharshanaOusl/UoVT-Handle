// What an admin can do on the Announcements page: publish, edit, hide / show, delete (one, or many at once) and choose after how many
// days old announcements are deleted by themselves. The page posts here through server.js; the rules live in lib/announcement-store.js.
import { ORG_BULK_ACTION, runOrgBulkAction } from './org-bulk-actions.js';
import { MAX_AUTO_DELETE_DAYS } from './announcement-store.js';
import { readStudentPeriod } from './library-period.js';

export const ANNOUNCEMENT_ACTIONS = ['create', 'update', 'toggle', 'delete', 'save-settings', ORG_BULK_ACTION];
const SEVERITIES = ['info', 'success', 'warning', 'critical'];

export function cleanAnnouncementText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.trim().replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').slice(0, maxLength);
}

export function normalizeAnnouncementExpiry(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const positiveId = value => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; };

function readFields(body) {
    const title = cleanAnnouncementText(body?.title, 160).replace(/\n/g, ' ');
    const message = cleanAnnouncementText(body?.message, 2000);
    return {
        title, message,
        severity: SEVERITIES.includes(body?.severity) ? body.severity : 'info',
        expiresAt: normalizeAnnouncementExpiry(body?.expiresAt),
        startsAt: normalizeAnnouncementExpiry(body?.startsAt),
        keepForever: body?.keepForever === 'yes',
        audience: { universityId: positiveId(body?.audienceUniversityId), departmentId: positiveId(body?.audienceDepartmentId), semester: readStudentPeriod(String(body?.audienceSemester ?? '')) }
    };
}

/** Run one announcement action. Returns { message, messageType }. */
export async function runAnnouncementAction(store, body, actor) {
    const action = body?.action;
    try {
        if (action === ORG_BULK_ACTION) return await runOrgBulkAction(store, { ...body, kind: 'announcement' }, actor);
        if (action === 'create' || action === 'update') {
            const fields = readFields(body);
            if (!fields.title || !fields.message) return { message: 'Enter an announcement title and message.', messageType: 'error' };
            if (fields.startsAt && fields.expiresAt && new Date(fields.expiresAt) <= new Date(fields.startsAt)) return { message: 'The hide date must be after the date it starts showing.', messageType: 'error' };
            if (action === 'create') {
                await store.createAnnouncement({ ...fields, createdBy: actor });
                const later = fields.startsAt && new Date(fields.startsAt) > new Date();
                return { message: (later ? 'Announcement scheduled. Students see it from the date you chose.' : 'Announcement published.') + (fields.keepForever ? ' It is kept permanently.' : ''), messageType: 'success' };
            }
            const id = positiveId(body?.id);
            if (!id || !await store.updateAnnouncement(id, fields)) return { message: 'That announcement no longer exists.', messageType: 'error' };
            return { message: 'Announcement updated.', messageType: 'success' };
        }
        if (action === 'toggle') {
            const id = positiveId(body?.id);
            const active = body?.active === 'true';
            if (!id || !await store.setAnnouncementActive(id, active)) return { message: 'That announcement no longer exists.', messageType: 'error' };
            return { message: active ? 'Announcement is visible to students again.' : 'Announcement hidden from students. Nothing was deleted.', messageType: 'success' };
        }
        if (action === 'delete') {
            const id = positiveId(body?.id);
            if (!id || !await store.deleteAnnouncement(id)) return { message: 'That announcement no longer exists.', messageType: 'error' };
            return { message: 'Announcement deleted.', messageType: 'success' };
        }
        if (action === 'save-settings') {
            const saved = await store.saveAnnouncementSettings({ autoDeleteDays: body?.autoDeleteDays }, actor);
            if (!saved) return { message: `Choose a number of days from 1 to ${MAX_AUTO_DELETE_DAYS}.`, messageType: 'error' };
            const removed = await store.purgeOldAnnouncements();
            return {
                message: `Announcements are now deleted ${saved.autoDeleteDays} day${saved.autoDeleteDays === 1 ? '' : 's'} after they are published, unless you keep them permanently.`
                    + (removed ? ` ${removed} old announcement${removed === 1 ? ' was' : 's were'} deleted now.` : ''),
                messageType: 'success'
            };
        }
        return { message: 'The requested announcement action is invalid.', messageType: 'error' };
    } catch (error) {
        console.error('Announcement action failed:', error);
        return { message: 'The announcement change could not be saved. Try again.', messageType: 'error' };
    }
}
