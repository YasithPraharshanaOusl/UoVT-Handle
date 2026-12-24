// Relational data access for Lecturer accounts, academic assignments and versioned Link Sets.
import { visibleToStudentSql } from './resource-scope.js';

const text = value => typeof value === 'string' ? value.trim() : '';
const idValue = value => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
};

export function createLecturerStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo = () => {} }) {
    async function findLecturer(username) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            'SELECT * FROM portal_lecturers WHERE LOWER(username) = LOWER($1) LIMIT 1',
            [text(username)]
        );
        return result.rows[0] || null;
    }

    async function findLecturerById(id) {
        const parsed = idValue(id);
        if (!parsed) return null;
        await ensurePlatformSchema();
        const result = await getPool().query('SELECT * FROM portal_lecturers WHERE id = $1 LIMIT 1', [parsed]);
        return result.rows[0] || null;
    }

    async function getLecturerAssignments(lecturerId, { activeOnly = true } = {}) {
        const id = idValue(lecturerId);
        if (!id) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT assignment.id, assignment.lecturer_id, assignment.department_id, assignment.degree_course_id,
                    assignment.active, department.name AS department, course.name AS degree_course,
                    faculty.name AS faculty, university.name AS university, university.id AS university_id,
                    faculty.id AS faculty_id
             FROM portal_lecturer_assignments AS assignment
             JOIN portal_departments AS department ON department.id = assignment.department_id
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             LEFT JOIN portal_degree_courses AS course ON course.id = assignment.degree_course_id
             WHERE assignment.lecturer_id = $1 ${activeOnly ? 'AND assignment.active = TRUE' : ''}
             ORDER BY assignment.active DESC, LOWER(university.name), LOWER(faculty.name), LOWER(department.name), LOWER(course.name)`,
            [id]
        );
        return result.rows;
    }

    async function listLecturers() {
        await ensurePlatformSchema();
        const [accounts, assignments] = await Promise.all([
            getPool().query(`SELECT id, username, display_name, email, status, must_change_password,
                                    last_login_at, created_at, updated_at
                             FROM portal_lecturers ORDER BY created_at DESC, LOWER(username)`),
            getPool().query(`SELECT assignment.id, assignment.lecturer_id, assignment.department_id,
                                    assignment.degree_course_id, assignment.active, department.name AS department,
                                    course.name AS degree_course, university.name AS university
                             FROM portal_lecturer_assignments AS assignment
                             JOIN portal_departments AS department ON department.id = assignment.department_id
                             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                             JOIN portal_universities AS university ON university.id = faculty.university_id
                             LEFT JOIN portal_degree_courses AS course ON course.id = assignment.degree_course_id
                             ORDER BY assignment.active DESC, LOWER(department.name), LOWER(course.name)`)
        ]);
        return accounts.rows.map(account => ({
            ...account,
            assignments: assignments.rows.filter(row => String(row.lecturer_id) === String(account.id))
        }));
    }

    async function createLecturer({ username, displayName, email = null, passwordSalt, passwordHash, departmentId, degreeCourseId = null, actor }) {
        const cleanUsername = text(username);
        const cleanName = text(displayName).slice(0, 80);
        const deptId = idValue(departmentId);
        const courseId = degreeCourseId === '' || degreeCourseId == null ? null : idValue(degreeCourseId);
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(cleanUsername) || !cleanName || !passwordSalt || !passwordHash || !deptId || (degreeCourseId && !courseId)) {
            throw new TypeError('Enter a valid username, display name, temporary password and academic assignment.');
        }
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const department = await client.query(
                `SELECT department.id
                 FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.id = $1 AND department.active = TRUE
                   AND faculty.active = TRUE AND university.active = TRUE`,
                [deptId]
            );
            if (!department.rowCount) throw new TypeError('Choose an active department.');
            if (courseId) {
                const course = await client.query(
                    'SELECT id FROM portal_degree_courses WHERE id = $1 AND department_id = $2 AND active = TRUE',
                    [courseId, deptId]
                );
                if (!course.rowCount) throw new TypeError('The selected degree course does not belong to this department.');
            }
            const inserted = await client.query(
                `INSERT INTO portal_lecturers
                    (username, display_name, email, password_salt, password_hash, created_by)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING id, username`,
                [cleanUsername, cleanName, text(email) || null, passwordSalt, passwordHash, text(actor).slice(0, 80)]
            );
            const lecturerId = inserted.rows[0].id;
            await client.query(
                `INSERT INTO portal_lecturer_assignments
                    (lecturer_id, department_id, degree_course_id, created_by)
                 VALUES ($1, $2, $3, $4)`,
                [lecturerId, deptId, courseId, text(actor).slice(0, 80)]
            );
            await client.query('COMMIT');
            return inserted.rows[0];
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function setLecturerAssignment(lecturerId, { departmentId, degreeCourseId = null } = {}, actor = 'admin') {
        const id = idValue(lecturerId), deptId = idValue(departmentId);
        const courseId = degreeCourseId === '' || degreeCourseId == null ? null : idValue(degreeCourseId);
        if (!id || !deptId || (degreeCourseId && !courseId)) throw new TypeError('Choose a valid academic assignment.');
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const department = await client.query(
                `SELECT department.id FROM portal_departments AS department
                 JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
                 JOIN portal_universities AS university ON university.id = faculty.university_id
                 WHERE department.id = $1 AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE`,
                [deptId]
            );
            if (!department.rowCount) throw new TypeError('Choose an active department.');
            if (courseId) {
                const course = await client.query(
                    'SELECT id FROM portal_degree_courses WHERE id = $1 AND department_id = $2 AND active = TRUE',
                    [courseId, deptId]
                );
                if (!course.rowCount) throw new TypeError('The selected degree course does not belong to this department.');
            }
            await client.query('UPDATE portal_lecturer_assignments SET active = FALSE WHERE lecturer_id = $1 AND active = TRUE', [id]);
            await client.query(
                `INSERT INTO portal_lecturer_assignments (lecturer_id, department_id, degree_course_id, created_by)
                 VALUES ($1, $2, $3, $4)`,
                [id, deptId, courseId, text(actor).slice(0, 80)]
            );
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function setLecturerStatus(id, status, actor = 'admin') {
        const parsed = idValue(id);
        if (!parsed || !['active', 'suspended', 'deactivated'].includes(status)) return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `UPDATE portal_lecturers
             SET status = $2, deactivated_at = CASE WHEN $2 = 'deactivated' THEN NOW() ELSE NULL END, updated_at = NOW()
             WHERE id = $1`,
            [parsed, status]
        );
        if (result.rowCount && status !== 'active') {
            await getPool().query(
                "DELETE FROM portal_sessions WHERE username = (SELECT username FROM portal_lecturers WHERE id = $1) AND session_type = 'lecturer'",
                [parsed]
            );
        }
        return result.rowCount === 1;
    }

    async function changeLecturerPassword(id, salt, hash, { mustChange = false } = {}) {
        const parsed = idValue(id);
        if (!parsed || !salt || !hash) return false;
        await ensurePlatformSchema();
        const result = await getPool().query(
            'UPDATE portal_lecturers SET password_salt = $2, password_hash = $3, must_change_password = $4, updated_at = NOW() WHERE id = $1',
            [parsed, salt, hash, Boolean(mustChange)]
        );
        const lecturer = await findLecturerById(parsed);
        if (lecturer) await getPool().query("DELETE FROM portal_sessions WHERE username = $1 AND session_type = 'lecturer'", [lecturer.username]);
        return result.rowCount === 1;
    }

    async function touchLecturerLogin(id) {
        await ensurePlatformSchema();
        await getPool().query('UPDATE portal_lecturers SET last_login_at = NOW() WHERE id = $1', [idValue(id)]);
    }

    async function getLinkSets(lecturerId) {
        const id = idValue(lecturerId);
        if (!id) return [];
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT set_row.id, set_row.public_id, set_row.status, set_row.created_at, set_row.updated_at,
                    revision.id AS revision_id, revision.revision_no, revision.title, revision.description,
                    revision.subject_title, revision.category, revision.semester, revision.batch,
                    revision.status AS revision_status, revision.review_note, revision.submitted_at,
                    revision.reviewed_at, revision.resource_id
             FROM portal_lecturer_link_sets AS set_row
             LEFT JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
             WHERE set_row.lecturer_id = $1
             ORDER BY set_row.updated_at DESC, set_row.id DESC`,
            [id]
        );
        return result.rows;
    }

    async function getLinkSetForEditor(lecturerId, setId) {
        const ownerId = idValue(lecturerId), id = idValue(setId);
        if (!ownerId || !id) return null;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT set_row.id, set_row.public_id, set_row.status, set_row.current_revision_id,
                    revision.revision_no, revision.assignment_id, revision.department_id, revision.degree_course_id,
                    revision.title, revision.description, revision.subject_title, revision.category,
                    revision.semester, revision.batch, revision.status AS revision_status, revision.review_note
             FROM portal_lecturer_link_sets AS set_row
             JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
             WHERE set_row.id = $1 AND set_row.lecturer_id = $2`,
            [id, ownerId]
        );
        if (!result.rows[0]) return null;
        const items = await getPool().query(
            'SELECT id, label, description, url, link_type, sort_order FROM portal_lecturer_link_set_items WHERE revision_id = $1 ORDER BY sort_order, id',
            [result.rows[0].current_revision_id]
        );
        return { ...result.rows[0], items: items.rows };
    }

    async function saveLinkSetDraft({ lecturerId, setId = null, publicId = null, assignmentId, values, items }) {
        const ownerId = idValue(lecturerId), assignment = idValue(assignmentId);
        if (!ownerId || !assignment || !values || !Array.isArray(items) || !items.length || items.length > 50) {
            throw new TypeError('A valid academic assignment and between 1 and 50 links are required.');
        }
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const assigned = await client.query(
                `SELECT id, department_id, degree_course_id
                 FROM portal_lecturer_assignments
                 WHERE id = $1 AND lecturer_id = $2 AND active = TRUE
                 LIMIT 1`,
                [assignment, ownerId]
            );
            if (!assigned.rowCount) throw new TypeError('This academic assignment is no longer active.');
            let setRow;
            let revision;
            if (setId) {
                const found = await client.query(
                    'SELECT id, public_id, current_revision_id, status FROM portal_lecturer_link_sets WHERE id = $1 AND lecturer_id = $2 FOR UPDATE',
                    [idValue(setId), ownerId]
                );
                if (!found.rowCount) throw new TypeError('Link Set not found.');
                setRow = found.rows[0];
                if (setRow.status === 'pending' || setRow.status === 'archived') throw new TypeError('A Link Set under review or archived cannot be edited.');
                if (setRow.current_revision_id) {
                    const current = await client.query('SELECT id, revision_no, status FROM portal_lecturer_link_set_revisions WHERE id = $1 FOR UPDATE', [setRow.current_revision_id]);
                    revision = current.rows[0] || null;
                }
            } else {
                const inserted = await client.query(
                    'INSERT INTO portal_lecturer_link_sets (lecturer_id, public_id, status) VALUES ($1, $2, \'draft\') RETURNING id, public_id, current_revision_id, status',
                    [ownerId, String(publicId || '')]
                );
                setRow = inserted.rows[0];
            }
            const assignmentRow = assigned.rows[0];
            let revisionId;
            if (revision && revision.status === 'draft') {
                revisionId = revision.id;
                await client.query(
                    `UPDATE portal_lecturer_link_set_revisions
                     SET assignment_id = $2, department_id = $3, degree_course_id = $4, title = $5, description = $6,
                         subject_title = $7, category = $8, semester = $9, batch = $10, status = 'draft',
                         review_note = '', submitted_at = NULL, reviewed_at = NULL, reviewed_by = NULL, updated_at = NOW()
                     WHERE id = $1`,
                    [revisionId, assignment, assignmentRow.department_id, assignmentRow.degree_course_id, values.title,
                        values.description, values.subjectTitle, values.category, values.semester, values.batch || null]
                );
            } else {
                const nextNo = Number(revision?.revision_no || 0) + 1;
                const insertedRevision = await client.query(
                    `INSERT INTO portal_lecturer_link_set_revisions
                        (set_id, revision_no, assignment_id, department_id, degree_course_id, title, description,
                         subject_title, category, semester, batch, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'draft')
                     RETURNING id`,
                    [setRow.id, nextNo, assignment, assignmentRow.department_id, assignmentRow.degree_course_id,
                        values.title, values.description, values.subjectTitle, values.category, values.semester, values.batch || null]
                );
                revisionId = insertedRevision.rows[0].id;
            }
            await client.query('DELETE FROM portal_lecturer_link_set_items WHERE revision_id = $1', [revisionId]);
            for (let index = 0; index < items.length; index += 1) {
                const item = items[index];
                await client.query(
                    `INSERT INTO portal_lecturer_link_set_items
                        (revision_id, label, description, url, link_type, sort_order)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [revisionId, item.label, item.description || '', item.url, item.linkType || 'default', index + 1]
                );
            }
            await client.query(
                `UPDATE portal_lecturer_link_sets
                 SET current_revision_id = $2, status = 'draft', updated_at = NOW()
                 WHERE id = $1 AND lecturer_id = $3`,
                [setRow.id, revisionId, ownerId]
            );
            await client.query('COMMIT');
            return { id: Number(setRow.id), publicId: setRow.public_id, revisionId: Number(revisionId) };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function submitLinkSet(lecturerId, setId) {
        const ownerId = idValue(lecturerId), id = idValue(setId);
        if (!ownerId || !id) return false;
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const selected = await client.query(
                `SELECT set_row.current_revision_id, revision.category
                 FROM portal_lecturer_link_sets AS set_row
                 JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
                 JOIN portal_lecturers AS lecturer ON lecturer.id = set_row.lecturer_id
                 JOIN portal_lecturer_assignments AS assignment ON assignment.id = revision.assignment_id
                 WHERE set_row.id = $1 AND set_row.lecturer_id = $2 AND set_row.status IN ('draft','changes_requested')
                   AND revision.status IN ('draft','changes_requested')
                   AND lecturer.status = 'active' AND lecturer.deactivated_at IS NULL
                   AND assignment.active = TRUE AND assignment.lecturer_id = $2
                 FOR UPDATE`,
                [id, ownerId]
            );
            if (!selected.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            const itemCount = await client.query('SELECT COUNT(*) AS total FROM portal_lecturer_link_set_items WHERE revision_id = $1', [selected.rows[0].current_revision_id]);
            if (Number(itemCount.rows[0]?.total || 0) < 1 || Number(itemCount.rows[0]?.total || 0) > 50) throw new TypeError('Add between 1 and 50 links before submitting.');
            const category = await client.query('SELECT slug FROM portal_resource_categories WHERE slug = $1 AND active = TRUE', [selected.rows[0].category]);
            if (!category.rowCount) throw new TypeError('The selected Resource category is no longer active.');
            await client.query(
                `UPDATE portal_lecturer_link_set_revisions
                 SET status = 'pending', review_note = '', submitted_at = NOW(), updated_at = NOW()
                 WHERE id = $1`,
                [selected.rows[0].current_revision_id]
            );
            await client.query(
                `UPDATE portal_lecturer_link_sets SET status = 'pending', updated_at = NOW() WHERE id = $1`,
                [id]
            );
            await client.query('COMMIT');
            return true;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async function listPendingLecturerLinkSets() {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT set_row.id, set_row.public_id, revision.id AS revision_id, revision.title,
                    revision.description, revision.subject_title, revision.category, revision.semester,
                    revision.batch, revision.department_id, revision.degree_course_id, revision.submitted_at,
                    lecturer.username AS lecturer_username, lecturer.display_name AS lecturer_name,
                    department.name AS department, university.id AS university_id,
                    course.name AS degree_course
             FROM portal_lecturer_link_sets AS set_row
             JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
             JOIN portal_lecturers AS lecturer ON lecturer.id = set_row.lecturer_id
             JOIN portal_departments AS department ON department.id = revision.department_id
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             LEFT JOIN portal_degree_courses AS course ON course.id = revision.degree_course_id
             WHERE set_row.status = 'pending' AND revision.status = 'pending'
             ORDER BY revision.submitted_at, set_row.id
             LIMIT 200`
        );
        return result.rows;
    }

    async function getPendingLecturerLinkSetReview(setId) {
        const id = idValue(setId);
        if (!id) return null;
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT set_row.id, set_row.public_id, revision.id AS revision_id, revision.title,
                    revision.description, revision.subject_title, revision.category, revision.semester,
                    revision.batch, revision.department_id, revision.degree_course_id, revision.submitted_at,
                    lecturer.username AS lecturer_username, lecturer.display_name AS lecturer_name,
                    department.name AS department, course.name AS degree_course
             FROM portal_lecturer_link_sets AS set_row
             JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
             JOIN portal_lecturers AS lecturer ON lecturer.id = set_row.lecturer_id
             JOIN portal_departments AS department ON department.id = revision.department_id
             LEFT JOIN portal_degree_courses AS course ON course.id = revision.degree_course_id
             WHERE set_row.id = $1 AND set_row.status = 'pending' AND revision.status = 'pending'
             LIMIT 1`,
            [id]
        );
        if (!result.rows[0]) return null;
        const items = await getPool().query(
            'SELECT label, description, url, link_type, sort_order FROM portal_lecturer_link_set_items WHERE revision_id = $1 ORDER BY sort_order, id',
            [result.rows[0].revision_id]
        );
        return { ...result.rows[0], items: items.rows };
    }

    async function reviewLecturerLinkSet(setId, approved, reviewer, note = '') {
        const id = idValue(setId);
        if (!id) return false;
        await ensurePlatformSchema();
        const client = await getPool().connect();
        try {
            await client.query('BEGIN');
            const selected = await client.query(
                `SELECT set_row.id, set_row.public_id, set_row.published_revision_id,
                        revision.id AS revision_id, revision.title, revision.subject_title, revision.category,
                        revision.semester, revision.batch, revision.department_id, revision.degree_course_id,
                        lecturer.username, lecturer.display_name
                 FROM portal_lecturer_link_sets AS set_row
                 JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.current_revision_id
                 JOIN portal_lecturers AS lecturer ON lecturer.id = set_row.lecturer_id
                 WHERE set_row.id = $1 AND set_row.status = 'pending' AND revision.status = 'pending'
                 FOR UPDATE`,
                [id]
            );
            if (!selected.rowCount) {
                await client.query('ROLLBACK');
                return false;
            }
            const set = selected.rows[0];
            let resourceId = null;
            if (approved) {
                const category = await client.query(
                    'SELECT slug FROM portal_resource_categories WHERE slug = $1 AND active = TRUE',
                    [set.category]
                );
                if (!category.rowCount) throw new TypeError('The selected Resource category is hidden or no longer active.');
                const base = String(process.env.PUBLIC_BASE_URL || 'https://ullms.ypcs.com.lk').replace(/\/+$/, '');
                const linkUrl = base + '/team/lecturer/sets/' + set.public_id;
                const visibility = set.degree_course_id
                    ? { all: false, departmentIds: [], degreeCourseIds: [Number(set.degree_course_id)] }
                    : { all: false, departmentIds: [Number(set.department_id)], degreeCourseIds: [] };
                const resource = await saveResourceInTransaction(
                    client,
                    set.category,
                    set.semester,
                    { title: set.subject_title, link: { type: 'default', label: set.title, url: linkUrl }, batch: set.batch },
                    visibility,
                    { by: set.display_name || set.username, role: 'lecturer' }
                );
                resourceId = resource.id;
                await client.query(
                    `UPDATE portal_lecturer_link_set_revisions
                     SET status = 'published', review_note = '', reviewed_by = $2, reviewed_at = NOW(), resource_id = $3, updated_at = NOW()
                     WHERE id = $1`,
                    [set.revision_id, text(reviewer).slice(0, 80), resourceId]
                );
                await client.query(
                    `UPDATE portal_lecturer_link_sets
                     SET status = 'published', published_revision_id = $2, updated_at = NOW()
                     WHERE id = $1`,
                    [id, set.revision_id]
                );
            } else {
                await client.query(
                    `UPDATE portal_lecturer_link_set_revisions
                     SET status = 'changes_requested', review_note = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
                     WHERE id = $1`,
                    [set.revision_id, text(note).slice(0, 500), text(reviewer).slice(0, 80)]
                );
                await client.query(
                    `UPDATE portal_lecturer_link_sets SET status = 'changes_requested', updated_at = NOW() WHERE id = $1`,
                    [id]
                );
            }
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

    async function getPublishedLinkSetForStudent(publicId, departmentId, degreeCourseId = null) {
        await ensurePlatformSchema();
        const result = await getPool().query(
            `SELECT set_row.public_id, revision.title, revision.description, revision.subject_title,
                    revision.category, revision.semester, revision.batch, lecturer.display_name AS lecturer_name,
                    item.id AS item_id, item.label, item.description AS item_description, item.url,
                    item.link_type, item.sort_order, resource.id AS resource_id
             FROM portal_lecturer_link_sets AS set_row
             JOIN portal_lecturer_link_set_revisions AS revision ON revision.id = set_row.published_revision_id
             JOIN portal_lecturers AS lecturer ON lecturer.id = set_row.lecturer_id
             JOIN portal_resources AS resource ON resource.id = revision.resource_id
             JOIN portal_resource_categories AS category ON category.slug = resource.category AND category.active = TRUE
             JOIN portal_lecturer_link_set_items AS item ON item.revision_id = revision.id
             WHERE set_row.public_id = $1 AND revision.status = 'published'
               AND resource.active = TRUE AND resource.admin_only = FALSE
               AND ${visibleToStudentSql('resource', '$2', '$3')}
             ORDER BY item.sort_order, item.id`,
            [String(publicId || ''), idValue(departmentId), idValue(degreeCourseId)]
        );
        if (!result.rows.length) return null;
        const first = result.rows[0];
        return {
            publicId: first.public_id, title: first.title, description: first.description,
            subjectTitle: first.subject_title, category: first.category, semester: first.semester,
            batch: first.batch, lecturerName: first.lecturer_name, resourceId: first.resource_id,
            items: result.rows.map(row => ({ id: row.item_id, label: row.label, description: row.item_description, url: row.url, linkType: row.link_type }))
        };
    }

    return {
        findLecturer, findLecturerById, listLecturers, getLecturerAssignments,
        createLecturer, setLecturerAssignment, setLecturerStatus, changeLecturerPassword, touchLecturerLogin,
        getLinkSets, getLinkSetForEditor, saveLinkSetDraft, submitLinkSet,
        listPendingLecturerLinkSets, getPendingLecturerLinkSetReview, reviewLecturerLinkSet, getPublishedLinkSetForStudent
    };
}
