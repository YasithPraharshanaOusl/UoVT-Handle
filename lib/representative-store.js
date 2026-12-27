// Representative workspace queries: access requests, the dashboard, video submissions, review and the admin/representative messages.
// Moved out of portal-store.js. The store hands in the few things these queries share with the rest of it.
//
// A representative speaks for a DEPARTMENT, or, when the department has several degree courses, for ONE DEGREE COURSE: the request
// copies the student's degree course, and that scope follows the representative's numbers, links and approved videos. Several
// representatives can serve one department (one per degree course).
import { visibleToStudentSql } from './resource-scope.js';
import { guessLinkType } from './representative-form.js';

// Messages saved before the product name was corrected still carry the old sender name; they are shown with the current one.
const SENDER_NAME = `CASE WHEN sender_name IN ('Student Hub Admin', 'ULLMS Admin') THEN 'ULLMS Admin' ELSE sender_name END AS sender_name`;

export function createRepresentativeStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo }) {
    async function requestRepresentativeAccess(username) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const student = await client.query(
                `SELECT student.department_id, student.degree_course_id,
                        EXISTS (SELECT 1 FROM portal_degree_courses AS course
                                WHERE course.department_id = student.department_id AND course.active = TRUE
                                GROUP BY course.department_id HAVING COUNT(*) >= 2) AS asks_degree_course
                 FROM portal_users AS student
                 WHERE student.username = $1 AND student.account_active = TRUE AND student.account_approved = TRUE
                   AND student.account_locked = FALSE AND student.department_id IS NOT NULL
                 FOR SHARE OF student`,
                [username]
            );
            if (!student.rowCount) {
                await client.query('ROLLBACK');
                return { status: 'ineligible' };
            }
            // A department with several degree courses has one representative per course, so the student must have chosen theirs.
            if (student.rows[0].asks_degree_course && !student.rows[0].degree_course_id) {
                await client.query('ROLLBACK');
                return { status: 'needs_degree_course' };
            }
            const { department_id: departmentId, degree_course_id: degreeCourseId } = student.rows[0];
            const request = await client.query(
                `/*mysql:representative-request*/ INSERT INTO portal_representative_requests (username, department_id, degree_course_id, status)
                 VALUES ($1, $2, $3, 'pending')
                 ON CONFLICT (username) DO UPDATE
                 SET department_id = EXCLUDED.department_id, degree_course_id = EXCLUDED.degree_course_id,
                     status = 'pending', requested_at = NOW(), reviewed_by = NULL, reviewed_at = NULL
                 WHERE portal_representative_requests.status = 'rejected'
                 RETURNING status`,
                [username, departmentId, degreeCourseId]
            );
            if (request.rowCount) {
                await client.query('COMMIT');
                return { status: 'pending' };
            }
            const current = await client.query(
                'SELECT status FROM portal_representative_requests WHERE username = $1',
                [username]
            );
            await client.query('COMMIT');
            return { status: current.rows[0]?.status || 'pending' };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function releaseExpiredRepresentativeBlocks() {
        await getPool().query(
            `UPDATE portal_representative_requests
             SET blocked_until = NULL, state_reason = NULL, state_at = NOW()
             WHERE blocked_permanent = FALSE AND blocked_until IS NOT NULL AND blocked_until <= NOW()`
        );
    }

    async function getRepresentativeRequest(username) {
        await ensurePlatformSchema();
        await releaseExpiredRepresentativeBlocks();
        const result = await getPool().query(
            `SELECT request.status, request.department_id, request.degree_course_id, request.requested_at, request.updates_read_at,
                    request.blocked_until, request.blocked_permanent, request.removed_at, request.state_reason,
                    course.name AS degree_course,
                    department.name AS department, faculty.name AS faculty, university.name AS university
             FROM portal_representative_requests AS request
             LEFT JOIN portal_degree_courses AS course ON course.id = request.degree_course_id
             JOIN portal_departments AS department ON department.id = request.department_id
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE request.username = $1`,
            [username]
        );
        return result.rows[0] || null;
    }

    // The bell's "Mark all read": everything that happened up to now counts as read. Returns the time, or null when there is no approved request.
    async function markRepresentativeUpdatesRead(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_representative_requests SET updates_read_at = NOW()
             WHERE username = $1 AND status = 'approved' RETURNING updates_read_at`,
            [username]
        );
        return result.rows[0]?.updates_read_at || null;
    }

    async function getRepresentativeDashboard(username) {
        await ensurePlatformSchema();
        const request = await getRepresentativeRequest(username);
        const repBlocked = !request || request.status !== 'approved' || request.removed_at || request.blocked_permanent || (request.blocked_until && Date.parse(request.blocked_until) > Date.now());
        if (repBlocked) return { request, dashboard: null, submissions: [], messages: [] };
        const [stats, submissions, messages] = await Promise.all([
            getPool().query(
                `SELECT
                    (SELECT COUNT(*)::INT FROM portal_users AS student
                     WHERE student.department_id = $1 AND ($3::BIGINT IS NULL OR student.degree_course_id = $3)
                       AND student.account_active = TRUE
                       AND student.account_approved = TRUE AND student.account_locked = FALSE) AS student_count,
                    (SELECT COUNT(*)::INT FROM portal_resources AS resource
                     WHERE resource.active = TRUE AND resource.category = 'lectureVideo'
                       AND ${visibleToStudentSql('resource', '$1', '$3')}) AS video_count,
                    (SELECT COUNT(*)::INT FROM portal_representative_submissions
                     WHERE username = $2 AND status = 'pending') AS pending_count,
                    (SELECT COUNT(*)::INT FROM portal_representative_submissions
                     WHERE username = $2 AND status = 'approved') AS representative_video_count,
                    (SELECT COUNT(*)::INT FROM portal_representative_messages
                     WHERE username = $2 AND sender_role = 'admin' AND representative_read_at IS NULL) AS unread_count,
                    (SELECT COUNT(DISTINCT click.username)::INT
                     FROM portal_representative_submissions AS submission
                     JOIN portal_resource_clicks AS click ON click.resource_id = submission.resource_id
                     WHERE submission.username = $2 AND submission.status = 'approved'
                       AND click.username IS NOT NULL) AS students_helped,
                    (SELECT COUNT(*)::INT FROM portal_representative_submissions
                     WHERE username = $2 AND status = 'approved'
                       AND reviewed_at >= date_trunc('month', NOW())) AS monthly_videos`,
                [request.department_id, username, request.degree_course_id]
            ),
            getPool().query(
                `SELECT id, title, course, semester, link_url, category, link_type, audience_mode, status, admin_note, created_at, reviewed_at, resent_at
                 FROM portal_representative_submissions
                 WHERE username = $1 ORDER BY created_at DESC, id DESC LIMIT 50`,
                [username]
            ),
            // Opening the dashboard is not reading the chat: the messages are marked read when the chat screen is opened.
            listRepresentativeMessages(username, { markRead: false, limit: 100 })
        ]);
        return {
            request,
            dashboard: stats.rows[0],
            submissions: submissions.rows,
            messages
        };
    }

    // The subject names already approved for this department (and, for a degree-course representative, for that course only).
    async function getRepresentativeCourses(departmentId, degreeCourseId = null) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT DISTINCT course
             FROM portal_representative_submissions
             WHERE department_id = $1 AND ($2::BIGINT IS NULL OR degree_course_id = $2) AND status = 'approved'
            ORDER BY course
             LIMIT 100`,
            [departmentId, degreeCourseId]
        );
        return result.rows.map(row => row.course);
    }

    // The "My submissions" list: newest first, one filter at a time, a page at a time (`before` = the id the last page ended at).
    // "Needs changes" is a rejected link that was not sent again; one that was sent again is shown as "Sent again".
    const SUBMISSION_FILTERS = {
        all: 'TRUE',
        pending: `status = 'pending'`,
        rejected: `status = 'rejected' AND resent_at IS NULL`,
        approved: `status = 'approved'`
    };
    async function listRepresentativeSubmissions(username, { status = 'all', before = 0, limit = 20 } = {}) {
        await ensurePlatformSchema();
        const filter = Object.hasOwn(SUBMISSION_FILTERS, status) ? status : 'all';
        const page = Math.min(50, Math.max(1, Math.trunc(Number(limit)) || 20));
        const after = Number.isSafeInteger(Number(before)) && Number(before) > 0 ? Number(before) : 0;
        const [rows, counts] = await Promise.all([
            getPool().query(
                `SELECT id, title, course, semester, link_url, note, category, link_type, audience_mode, audience_course_ids, batch,
                        status, admin_note, created_at, reviewed_at, resent_at
                 FROM portal_representative_submissions
                 WHERE username = $1 AND ${SUBMISSION_FILTERS[filter]} AND ($2::BIGINT = 0 OR id < $2)
                 ORDER BY id DESC LIMIT $3`,
                [username, after, page + 1]
            ),
            getPool().query(
                `SELECT COUNT(*)::INT AS "all",
                        COUNT(*) FILTER (WHERE ${SUBMISSION_FILTERS.pending})::INT AS pending,
                        COUNT(*) FILTER (WHERE ${SUBMISSION_FILTERS.rejected})::INT AS rejected,
                        COUNT(*) FILTER (WHERE ${SUBMISSION_FILTERS.approved})::INT AS approved
                 FROM portal_representative_submissions WHERE username = $1`,
                [username]
            )
        ]);
        const submissions = rows.rows.slice(0, page);
        return { submissions, counts: counts.rows[0], nextBefore: rows.rows.length > page ? submissions[submissions.length - 1].id : null };
    }

    // `resendOf` is the id of a rejected link of the same representative that this send replaces: it is marked as sent again.
    async function createRepresentativeSubmissions(username, entries, { resendOf = null } = {}) {
        await ensurePlatformSchema();
        if (!Array.isArray(entries) || entries.length < 1 || entries.length > 50) {
            throw new TypeError('Send between 1 and 50 links at a time.');
        }
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const rep = await client.query(
                `SELECT request.department_id, request.degree_course_id
                 FROM portal_representative_requests AS request
                 JOIN portal_users AS student ON student.username = request.username
                 WHERE request.username = $1 AND request.status = 'approved'
                   AND request.removed_at IS NULL AND request.blocked_permanent = FALSE
                   AND (request.blocked_until IS NULL OR request.blocked_until <= NOW())
                   AND student.account_active = TRUE AND student.account_approved = TRUE
                   AND student.account_locked = FALSE
                 FOR SHARE OF request`,
                [username]
            );
            if (!rep.rowCount) {
                await client.query('ROLLBACK');
                return null;
            }
            const saved = [];
            for (const entry of entries) {
                const result = await client.query(
                    `INSERT INTO portal_representative_submissions
                        (username, department_id, degree_course_id, title, course, semester, link_url, note,
                         category, link_type, audience_mode, audience_course_ids, batch)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::BIGINT[], $13)
                     RETURNING id, title, course, semester, link_url, category, status, created_at`,
                    [username, rep.rows[0].department_id, rep.rows[0].degree_course_id, entry.title, entry.course, entry.semester, entry.url, entry.note || '',
                        entry.category || 'lectureVideo', entry.linkType || null, entry.audienceMode || 'own', entry.degreeCourseIds || [], entry.batch || null]
                );
                saved.push(result.rows[0]);
            }
            if (Number.isSafeInteger(resendOf) && resendOf > 0) {
                await client.query(
                    `UPDATE portal_representative_submissions SET resent_at = NOW()
                     WHERE id = $1 AND username = $2 AND status = 'rejected' AND resent_at IS NULL`,
                    [resendOf, username]
                );
            }
            await client.query('COMMIT');
            return saved;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function listRepresentativeMessages(username, { markRead = false, after = 0, limit = 100 } = {}) {
        await ensurePlatformSchema();
        if (markRead) {
            await getPool().query(
                `UPDATE portal_representative_messages
                 SET representative_read_at = NOW()
                 WHERE username = $1 AND sender_role = 'admin' AND representative_read_at IS NULL`,
                [username]
            );
        }
        const result = await getPool().query(
            `SELECT id, sender_role, ${SENDER_NAME}, body, created_at
             FROM portal_representative_messages
             WHERE username = $1 AND id > $2
             ORDER BY created_at DESC, id DESC LIMIT $3`,
            [username, after, Math.min(Math.max(Number(limit) || 100, 1), 200)]
        );
        return result.rows.reverse();
    }

    async function addRepresentativeMessage(username, senderRole, senderName, body) {
        await ensurePlatformSchema();
        const cleanBody = typeof body === 'string' ? body.trim() : '';
        if (!['admin', 'representative'].includes(senderRole) || !cleanBody || cleanBody.length > 1000) return null;
        const result = await getPool().query(
            `INSERT INTO portal_representative_messages
                (username, sender_role, sender_name, body, representative_read_at, admin_read_at)
             SELECT $1, $2, $3, $4,
                    CASE WHEN $2 = 'representative' THEN NULL ELSE NOW() END,
                    CASE WHEN $2 = 'admin' THEN NULL ELSE NOW() END
             WHERE EXISTS (
                 SELECT 1 FROM portal_representative_requests
                 WHERE username = $1 AND status = 'approved'
                   AND removed_at IS NULL AND blocked_permanent = FALSE
                   AND (blocked_until IS NULL OR blocked_until <= NOW())
             )
             RETURNING id, sender_role, sender_name, body, created_at`,
            [username, senderRole, senderName, cleanBody]
        );
        return result.rows[0] || null;
    }

    async function getAdminRepresentativeRequests({ includeRemoved = true } = {}) {
        await ensurePlatformSchema();
        await releaseExpiredRepresentativeBlocks();
        const result = await getPool().query(
            `SELECT request.username, request.department_id, request.degree_course_id, request.status, request.requested_at,
                    request.blocked_until, request.blocked_permanent, request.removed_at, request.state_reason, request.state_by, request.state_at,
                    course.name AS assigned_degree_course,
                    student.display_name, student.university_email, student.university_index_no,
                    student.department, student.faculty, student.university_name,
                    department.name AS assigned_department, faculty.name AS assigned_faculty,
                    university.name AS assigned_university,
                    (SELECT COUNT(*)::INT FROM portal_users AS member
                     WHERE member.department_id = request.department_id
                       AND (request.degree_course_id IS NULL OR member.degree_course_id = request.degree_course_id)
                       AND member.account_approved = TRUE
                       AND member.account_active = TRUE AND member.account_locked = FALSE) AS student_count,
                    (SELECT COUNT(*)::INT FROM portal_representative_submissions AS submission
                     WHERE submission.username = request.username AND submission.status = 'pending') AS pending_submissions,
                    (SELECT COUNT(*)::INT FROM portal_representative_messages AS message
                     WHERE message.username = request.username AND message.sender_role = 'representative'
                       AND message.admin_read_at IS NULL) AS unread_messages
             FROM portal_representative_requests AS request
             JOIN portal_users AS student ON student.username = request.username
             JOIN portal_departments AS department ON department.id = request.department_id
             LEFT JOIN portal_degree_courses AS course ON course.id = request.degree_course_id
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE ($1::BOOLEAN = TRUE OR request.removed_at IS NULL)
             ORDER BY (request.removed_at IS NOT NULL),
                      CASE request.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                      request.requested_at DESC`,
            [Boolean(includeRemoved)]
        );
        return result.rows;
    }

    async function listAdminRepresentativeSubmissions() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `/*mysql:pending-submissions*/ SELECT submission.id, submission.username,
                    COALESCE(NULLIF(student.display_name, ''), student.username) AS representative_name,
                    submission.department_id, department.name AS department,
                    submission.degree_course_id, degree_course.name AS degree_course,
                    submission.title, submission.course, submission.semester,
                    submission.link_url, submission.note, submission.status,
                    submission.category, submission.link_type, submission.audience_mode, submission.batch,
                    ARRAY(SELECT course.name FROM portal_degree_courses AS course
                          WHERE course.id = ANY(submission.audience_course_ids) ORDER BY course.name) AS audience_course_names,
                    submission.admin_note, submission.created_at
             FROM portal_representative_submissions AS submission
             JOIN portal_users AS student ON student.username = submission.username
             JOIN portal_departments AS department ON department.id = submission.department_id
             LEFT JOIN portal_degree_courses AS degree_course ON degree_course.id = submission.degree_course_id
             WHERE submission.status = 'pending'
             ORDER BY submission.created_at, submission.id
             LIMIT 200`
        );
        return result.rows;
    }

    async function listAdminRepresentativeHistory() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT id, username, title, status, created_at
             FROM portal_representative_submissions
             WHERE status IN ('approved', 'rejected')
             ORDER BY created_at DESC, id DESC LIMIT 50`
        );
        return result.rows;
    }

    async function reviewRepresentativeRequest(username, approved, reviewedBy) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE portal_representative_requests
                 SET status = $2, reviewed_by = $3, reviewed_at = NOW()
                 WHERE username = $1 AND status = 'pending'
                 RETURNING username`,
                [username, approved ? 'approved' : 'rejected', reviewedBy]
            );
            if (!result.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            if (approved) {
                await client.query(
                    `INSERT INTO portal_representative_messages
                        (username, sender_role, sender_name, body, representative_read_at, admin_read_at)
                     VALUES ($1, 'admin', 'ULLMS Admin',
                         'Your department representative access has been approved. Welcome to your workspace!',
                         NULL, NOW())`,
                    [username]
                );
            }
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function getAdminRepresentativeMessages(username, { after = 0, markRead = false } = {}) {
        await ensurePlatformSchema();
        if (markRead) {
            await getPool().query(
                `UPDATE portal_representative_messages
                 SET admin_read_at = NOW()
                 WHERE username = $1 AND sender_role = 'representative' AND admin_read_at IS NULL`,
                [username]
            );
        }
        const result = await getPool().query(
            `SELECT id, sender_role, ${SENDER_NAME}, body, created_at
             FROM portal_representative_messages
             WHERE username = $1 AND id > $2
             ORDER BY created_at, id LIMIT 200`,
            [username, after]
        );
        return result.rows;
    }

    async function getRepresentativeSubmission(id) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT submission.*, student.display_name, student.username AS representative_name,
                    department.name AS department
             FROM portal_representative_submissions AS submission
             JOIN portal_users AS student ON student.username = submission.username
             JOIN portal_departments AS department ON department.id = submission.department_id
             WHERE submission.id = $1 AND submission.status = 'pending'`,
            [id]
        );
        return result.rows[0] || null;
    }

    async function reviewRepresentativeSubmission(id, approved, reviewedBy, adminNote = '', { audience = 'requested' } = {}) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const selected = await client.query(
                `SELECT submission.*, COALESCE(NULLIF(student.display_name, ''), student.username) AS representative_name,
                        department.name AS department
                 FROM portal_representative_submissions AS submission
                 JOIN portal_users AS student ON student.username = submission.username
                 JOIN portal_departments AS department ON department.id = submission.department_id
                 WHERE submission.id = $1 AND submission.status = 'pending'
                 FOR UPDATE OF submission`,
                [id]
            );
            if (!selected.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            const submission = selected.rows[0];
            let resourceId = null;
            let library = submission.degree_course_id ? 'degree course learning library' : 'department learning library';
            if (approved) {
                // Published exactly as the representative sent it: category, period, subject, link type, button label and link.
                // The audience they asked for is used unless the admin chose "representative's own scope only" (or the request is old).
                const own = submission.degree_course_id
                    ? { all: false, departmentIds: [], degreeCourseIds: [Number(submission.degree_course_id)] }
                    : { all: false, departmentIds: [Number(submission.department_id)] };
                const courseIds = (submission.audience_course_ids || []).map(Number);
                let visibility = own;
                if (audience !== 'own') {
                    if (submission.audience_mode === 'public') { visibility = { all: true, departmentIds: [] }; library = 'learning library'; }
                    else if (submission.audience_mode === 'courses' && courseIds.length) { visibility = { all: false, departmentIds: [], degreeCourseIds: courseIds }; library = 'degree course learning library'; }
                }
                const resource = await saveResourceInTransaction(client, submission.category || 'lectureVideo', submission.semester, {
                    title: submission.course,
                    link: { type: submission.link_type || guessLinkType(submission.link_url), label: submission.title, url: submission.link_url },
                    batch: submission.batch
                }, visibility, { by: submission.representative_name || submission.username, role: 'representative' });
                resourceId = resource.id;
            }
            await client.query(
                `UPDATE portal_representative_submissions
                 SET status = $2, admin_note = $3, resource_id = $4, reviewed_by = $5, reviewed_at = NOW()
                 WHERE id = $1`,
                [id, approved ? 'approved' : 'rejected', String(adminNote).trim().slice(0, 500), resourceId, reviewedBy]
            );
            const statusMessage = approved
                ? `Your link "${submission.title}" was approved and is now available in the ${library}.`
                : `Your link "${submission.title}" was not approved.${adminNote ? ` Admin note: ${String(adminNote).trim().slice(0, 400)}` : ''}`;
            await client.query(
                `INSERT INTO portal_representative_messages
                    (username, sender_role, sender_name, body, representative_read_at, admin_read_at)
                 VALUES ($1, 'admin', 'ULLMS Admin', $2, NULL, NOW())`,
                [submission.username, statusMessage]
            );
            await client.query('COMMIT');
            clearMemo();
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function listAdminRepresentativeMessages() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT request.username, COALESCE(NULLIF(student.display_name, ''), student.username) AS display_name,
                    department.name AS department, course.name AS degree_course, MAX(message.created_at) AS latest_message,
                    COUNT(*) FILTER (WHERE message.sender_role = 'representative'
                        AND message.admin_read_at IS NULL)::INT AS unread_count
             FROM portal_representative_requests AS request
             JOIN portal_users AS student ON student.username = request.username
             JOIN portal_departments AS department ON department.id = request.department_id
             LEFT JOIN portal_degree_courses AS course ON course.id = request.degree_course_id
             LEFT JOIN portal_representative_messages AS message ON message.username = request.username
             WHERE request.status = 'approved'
             GROUP BY request.username, student.display_name, student.username, department.name, course.name
             ORDER BY latest_message DESC NULLS LAST, LOWER(student.username)`
        );
        return result.rows;
    }

    async function setRepresentativeState(username, { action, days = null, reason = '' } = {}, actor = 'admin') {
        await ensurePlatformSchema();
        const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) || null : null;
        if (action === 'block') {
            const permanent = days === null || days === undefined || days === 'permanent';
            let until = null;
            if (!permanent) {
                const parsed = Number(days);
                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) return false;
                until = new Date(Date.now() + parsed * 86400 * 1000).toISOString();
            }
            const r = await getPool().query(
                `UPDATE portal_representative_requests
                 SET blocked_until = $2, blocked_permanent = $3, removed_at = NULL,
                     state_reason = $4, state_by = $5, state_at = NOW()
                 WHERE username = $1 RETURNING username`,
                [username, until, permanent, cleanReason, actor]
            );
            return r.rowCount === 1;
        }
        if (action === 'unblock' || action === 'reset') {
            const r = await getPool().query(
                `UPDATE portal_representative_requests
                 SET blocked_until = NULL, blocked_permanent = FALSE, removed_at = NULL,
                     state_reason = NULL, state_by = $2, state_at = NOW(),
                     status = CASE WHEN status = 'rejected' THEN 'approved' ELSE status END
                 WHERE username = $1 RETURNING username`,
                [username, actor]
            );
            return r.rowCount === 1;
        }
        if (action === 'remove') {
            const r = await getPool().query(
                `UPDATE portal_representative_requests
                 SET removed_at = NOW(), state_reason = $3, state_by = $2, state_at = NOW()
                 WHERE username = $1 RETURNING username`,
                [username, actor, cleanReason]
            );
            return r.rowCount === 1;
        }
        return false;
    }

    async function eraseRepresentative(username) {
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            await client.query('DELETE FROM portal_representative_messages WHERE username = $1', [username]);
            await client.query('DELETE FROM portal_representative_submissions WHERE username = $1', [username]);
            const r = await client.query('DELETE FROM portal_representative_requests WHERE username = $1 RETURNING username', [username]);
            await client.query('COMMIT');
            return r.rowCount === 1;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        requestRepresentativeAccess,
        getRepresentativeRequest,
        getRepresentativeDashboard,
        getRepresentativeCourses,
        createRepresentativeSubmissions,
        listRepresentativeSubmissions,
        markRepresentativeUpdatesRead,
        listRepresentativeMessages,
        addRepresentativeMessage,
        getAdminRepresentativeRequests,
        setRepresentativeState,
        eraseRepresentative,
        listAdminRepresentativeSubmissions,
        listAdminRepresentativeHistory,
        reviewRepresentativeRequest,
        getAdminRepresentativeMessages,
        getRepresentativeSubmission,
        reviewRepresentativeSubmission,
        listAdminRepresentativeMessages
    };
}
