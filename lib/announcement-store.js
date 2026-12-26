// Announcements (banner messages for students) and the five pinned resources of a student.
// Moved out of portal-store.js. The store hands in the database pool and the schema check. Which resources a student may see
// (and so may pin) is the one rule in lib/resource-scope.js, the same one the library uses.
import { visibleToStudentSql } from './resource-scope.js';
import { deleteIntoTrash } from './trash-sql.js';
import { readStudentPeriod } from './library-period.js';

// Old announcements are deleted by themselves: an announcement goes this many days after it was published, unless the admin
// marked it "keep permanently". The admin chooses the number of days, from 1 up to this limit.
export const MAX_AUTO_DELETE_DAYS = 180;
export const DEFAULT_AUTO_DELETE_DAYS = 180;
const SETTING_KEY = 'announcement_auto_delete_days';
const PURGE_EVERY_MS = 10 * 60 * 1000;

export function createAnnouncementStore({ getPool, ensurePlatformSchema }) {
    let lastPurge = 0;

    function clampDays(value) {
        const days = Math.floor(Number(value));
        return Number.isFinite(days) && days >= 1 ? Math.min(days, MAX_AUTO_DELETE_DAYS) : DEFAULT_AUTO_DELETE_DAYS;
    }

    async function getAnnouncementSettings() {
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT setting_value FROM portal_system_settings WHERE setting_key = $1', [SETTING_KEY]);
        return { autoDeleteDays: clampDays(result.rows[0]?.setting_value ?? DEFAULT_AUTO_DELETE_DAYS) };
    }

    async function saveAnnouncementSettings({ autoDeleteDays }, updatedBy = null) {
        await ensurePlatformSchema();
        const days = Math.floor(Number(autoDeleteDays));
        if (!Number.isFinite(days) || days < 1 || days > MAX_AUTO_DELETE_DAYS) return null;
        await getPool().query(
            `INSERT INTO portal_system_settings (setting_key, setting_value, updated_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (setting_key) DO UPDATE
             SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [SETTING_KEY, String(days), updatedBy]
        );
        lastPurge = 0;
        return { autoDeleteDays: days };
    }

    /** Delete the announcements that are older than the chosen number of days and not marked "keep permanently". Returns how many went. */
    async function purgeOldAnnouncements() {
        await ensurePlatformSchema();
        lastPurge = Date.now();
        const { autoDeleteDays } = await getAnnouncementSettings();
        const result = await getPool().query(
            `DELETE FROM portal_announcements
             WHERE keep_forever = FALSE AND GREATEST(created_at, starts_at) < NOW() - ($1::INT * INTERVAL '1 day')`,
            [autoDeleteDays]
        );
        return result.rowCount || 0;
    }

    async function purgeSometimes() {
        if (Date.now() - lastPurge < PURGE_EVERY_MS) return;
        lastPurge = Date.now();
        try { await purgeOldAnnouncements(); } catch (error) { console.error('Announcement clean-up failed:', error.message); }
    }

    async function getStudentAnnouncements(username) {
        await ensurePlatformSchema();
        await purgeSometimes();
        const result = await getPool().query(
            `SELECT announcement.id, announcement.severity, announcement.title, announcement.message,
                    announcement.created_at, announcement.expires_at,
                    GREATEST(announcement.created_at, announcement.starts_at) AS published_at,
                    (student.announcements_read_at IS NULL
                        OR GREATEST(announcement.created_at, announcement.starts_at) > student.announcements_read_at) AS unread
             FROM portal_announcements AS announcement
             LEFT JOIN portal_users AS student ON student.username = $1
             WHERE announcement.active = TRUE
               AND announcement.starts_at <= NOW()
               AND (announcement.audience_university_id IS NULL OR announcement.audience_university_id = student.university_id)
               AND (announcement.audience_department_id IS NULL OR announcement.audience_department_id = student.department_id)
               AND (announcement.audience_semester IS NULL OR announcement.audience_semester = student.current_semester)
               AND (announcement.expires_at IS NULL OR announcement.expires_at > NOW())
               AND NOT EXISTS (
                   SELECT 1 FROM portal_announcement_dismissals AS dismissal
                   WHERE dismissal.announcement_id = announcement.id AND dismissal.username = $1
               )
             ORDER BY GREATEST(announcement.created_at, announcement.starts_at) DESC, announcement.id DESC
             LIMIT 10`,
            [username]
        );
        return result.rows;
    }

    /** "Mark all read": every announcement published up to now counts as read for this student. Returns the time, or null for an unknown student. */
    async function markAnnouncementsRead(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'UPDATE portal_users SET announcements_read_at = NOW() WHERE username = $1 RETURNING announcements_read_at',
            [username]
        );
        return result.rows[0] || null;
    }

    async function getAdminAnnouncements({ includeInactive = true } = {}) {
        await ensurePlatformSchema();
        await purgeSometimes();
        const result = await getPool().query(
            `SELECT id, severity, title, message, active, keep_forever, starts_at, expires_at, created_by, created_at,
                    audience_university_id, audience_department_id, audience_semester
             FROM portal_announcements
             ${includeInactive ? '' : 'WHERE active = TRUE'}
             ORDER BY active DESC, created_at DESC, id DESC
             LIMIT 1000`
        );
        return result.rows;
    }

    const idOrNull = value => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : null; };
    const semesterOrNull = value => readStudentPeriod(String(value ?? ''));

    async function createAnnouncement({ severity = 'info', title, message, expiresAt = null, createdBy = null, keepForever = false, startsAt = null, audience = {} }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_announcements (severity, title, message, expires_at, created_by, keep_forever, starts_at, audience_university_id, audience_department_id, audience_semester)
             VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::TIMESTAMPTZ, NOW()), $8, $9, $10)
             RETURNING id, severity, title, message, active, keep_forever, starts_at, expires_at, created_at`,
            [severity, String(title).trim().slice(0, 160), String(message).trim().slice(0, 2000), expiresAt || null, createdBy, keepForever === true,
                startsAt || null, idOrNull(audience.universityId), idOrNull(audience.departmentId), semesterOrNull(audience.semester)]
        );
        return result.rows[0] || null;
    }

    /** Change the wording, importance, expiry or "keep permanently" of one announcement. Returns the row, or null when it is gone. */
    async function updateAnnouncement(id, { severity = 'info', title, message, expiresAt = null, keepForever = false, startsAt = null, audience = {} }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_announcements
             SET severity = $2, title = $3, message = $4, expires_at = $5, keep_forever = $6,
                 starts_at = COALESCE($7::TIMESTAMPTZ, starts_at),
                 audience_university_id = $8, audience_department_id = $9, audience_semester = $10
             WHERE id = $1
             RETURNING id, severity, title, message, active, keep_forever, starts_at, expires_at, created_at`,
            [id, severity, String(title).trim().slice(0, 160), String(message).trim().slice(0, 2000), expiresAt || null, keepForever === true,
                startsAt || null, idOrNull(audience.universityId), idOrNull(audience.departmentId), semesterOrNull(audience.semester)]
        );
        return result.rows[0] || null;
    }

    async function deleteAnnouncement(id) {
        await ensurePlatformSchema();
        const result = await deleteIntoTrash(getPool(), { table: 'portal_announcements', alias: 'announcement', where: 'announcement.id = $1', params: [id], kind: 'announcement', labelColumn: 'title' });
        return result.rowCount === 1;
    }

    async function setAnnouncementActive(id, active) {
        const result = await getPool().query(
            'UPDATE portal_announcements SET active = $2 WHERE id = $1 RETURNING id, active',
            [id, active]
        );
        return result.rows[0] || null;
    }

    async function dismissAnnouncement(id, username) {
        const result = await getPool().query(
            `INSERT INTO portal_announcement_dismissals (announcement_id, username)
             SELECT $1, $2
             WHERE EXISTS (
                 SELECT 1 FROM portal_announcements
                 WHERE id = $1 AND active = TRUE
             )
             ON CONFLICT (announcement_id, username)
             DO UPDATE SET dismissed_at = NOW()
             RETURNING announcement_id`,
            [id, username]
        );
        return result.rows[0] || null;
    }

    async function getStudentPins(username, departmentId, degreeCourseId = null) {
        const result = await getPool().query(
            `SELECT pin.resource_id, pin.created_at, resource.category, resource.semester,
                    resource.subject_title, resource.link_type, resource.link_label, resource.link_url,
                    category.label AS category_label, category.icon AS category_icon, category.icon_type, category.icon_value
             FROM portal_user_pins AS pin
             JOIN portal_resources AS resource ON resource.id = pin.resource_id AND resource.active = TRUE
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             WHERE pin.username = $1
               AND ${visibleToStudentSql('resource', '$2', '$3')}
             ORDER BY pin.created_at DESC
             LIMIT 5`,
            [username, departmentId, degreeCourseId]
        );
        return result.rows;
    }

    async function pinStudentResource(username, resourceId, departmentId, degreeCourseId = null) {
        const result = await getPool().query(
            `/*mysql:pin-resource*/ WITH allowed AS (
                SELECT resource.id
                FROM portal_resources AS resource
                WHERE resource.id = $2 AND resource.active = TRUE
                  AND ${visibleToStudentSql('resource', '$3', '$4')}
            ), capacity AS (
                SELECT COUNT(*)::INT AS total FROM portal_user_pins WHERE username = $1
            )
            INSERT INTO portal_user_pins (username, resource_id)
            SELECT $1, allowed.id FROM allowed, capacity WHERE capacity.total < 5
            ON CONFLICT DO NOTHING
            RETURNING resource_id`,
            [username, resourceId, departmentId, degreeCourseId]
        );
        return result.rows[0] || null;
    }

    async function unpinStudentResource(username, resourceId) {
        const result = await getPool().query(
            'DELETE FROM portal_user_pins WHERE username = $1 AND resource_id = $2 RETURNING resource_id',
            [username, resourceId]
        );
        return result.rows[0] || null;
    }

    return { getStudentAnnouncements, markAnnouncementsRead, getAdminAnnouncements, createAnnouncement, updateAnnouncement, deleteAnnouncement, setAnnouncementActive, dismissAnnouncement,
        getAnnouncementSettings, saveAnnouncementSettings, purgeOldAnnouncements,
        getStudentPins, pinStudentResource, unpinStudentResource };
}
