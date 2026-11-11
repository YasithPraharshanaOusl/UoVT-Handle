// Announcements (banner messages for students) and the five pinned resources of a student.
// Moved out of portal-store.js unchanged. The store hands in the database pool and the schema check.

export function createAnnouncementStore({ getPool, ensurePlatformSchema }) {
    async function getStudentAnnouncements(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT announcement.id, announcement.severity, announcement.title, announcement.message,
                    announcement.created_at, announcement.expires_at
             FROM portal_announcements AS announcement
             WHERE announcement.active = TRUE
               AND announcement.starts_at <= NOW()
               AND (announcement.expires_at IS NULL OR announcement.expires_at > NOW())
               AND NOT EXISTS (
                   SELECT 1 FROM portal_announcement_dismissals AS dismissal
                   WHERE dismissal.announcement_id = announcement.id AND dismissal.username = $1
               )
             ORDER BY announcement.created_at DESC, announcement.id DESC
             LIMIT 10`,
            [username]
        );
        return result.rows;
    }

    async function getAdminAnnouncements({ includeInactive = true } = {}) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT id, severity, title, message, active, starts_at, expires_at, created_by, created_at
             FROM portal_announcements
             ${includeInactive ? '' : 'WHERE active = TRUE'}
             ORDER BY active DESC, created_at DESC, id DESC
             LIMIT 100`
        );
        return result.rows;
    }

    async function createAnnouncement({ severity = 'info', title, message, expiresAt = null, createdBy = null }) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `INSERT INTO portal_announcements (severity, title, message, expires_at, created_by)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, severity, title, message, active, starts_at, expires_at, created_at`,
            [severity, String(title).trim().slice(0, 160), String(message).trim().slice(0, 2000), expiresAt || null, createdBy]
        );
        return result.rows[0] || null;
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

    async function getStudentPins(username, departmentId) {
        const result = await getPool().query(
            `SELECT pin.resource_id, pin.created_at, resource.category, resource.semester,
                    resource.subject_title, resource.link_type, resource.link_label, resource.link_url,
                    category.label AS category_label, category.icon AS category_icon
             FROM portal_user_pins AS pin
             JOIN portal_resources AS resource ON resource.id = pin.resource_id AND resource.active = TRUE
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             WHERE pin.username = $1
               AND (resource.visible_to_all_departments = TRUE OR EXISTS (
                    SELECT 1 FROM portal_resource_departments AS access
                    WHERE access.resource_id = resource.id AND access.department_id = $2
               ))
             ORDER BY pin.created_at DESC
             LIMIT 5`,
            [username, departmentId]
        );
        return result.rows;
    }

    async function pinStudentResource(username, resourceId, departmentId) {
        const result = await getPool().query(
            `WITH allowed AS (
                SELECT resource.id
                FROM portal_resources AS resource
                WHERE resource.id = $2 AND resource.active = TRUE
                  AND (resource.visible_to_all_departments = TRUE OR EXISTS (
                    SELECT 1 FROM portal_resource_departments AS access
                    WHERE access.resource_id = resource.id AND access.department_id = $3
                  ))
            ), capacity AS (
                SELECT COUNT(*)::INT AS total FROM portal_user_pins WHERE username = $1
            )
            INSERT INTO portal_user_pins (username, resource_id)
            SELECT $1, allowed.id FROM allowed, capacity WHERE capacity.total < 5
            ON CONFLICT DO NOTHING
            RETURNING resource_id`,
            [username, resourceId, departmentId]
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

    return { getStudentAnnouncements, getAdminAnnouncements, createAnnouncement, setAnnouncementActive, dismissAnnouncement,
        getStudentPins, pinStudentResource, unpinStudentResource };
}
