// Organization (campus / faculty / department) lookups used when a student signs up or an admin approves a request.
// Moved out of portal-store.js; each function takes the open database client as its first argument.
// `degreeCourseId` in the answer is the student's degree course when the department has two or more (the sign-up asked for it),
// otherwise null: a department with fewer than two active courses is one course, the department itself.

export async function resolveOrganization(client, profile, submittedBy) {
    if (profile.universityId && profile.departmentId) {
        const selected = await client.query(
            `SELECT university.id AS university_id, university.name AS university_name,
                    faculty.id AS faculty_id, faculty.name AS faculty_name,
                    department.id AS department_id, department.name AS department_name
             FROM portal_departments AS department
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE university.id = $1 AND department.id = $2
               AND university.active = TRUE AND faculty.active = TRUE AND department.active = TRUE`,
            [profile.universityId, profile.departmentId]
        );
        if (!selected.rowCount) throw new Error('The selected campus, faculty, or department is no longer active.');
        let degreeCourseId = null;
        if (profile.degreeCourseId) {
            const course = await client.query(
                `SELECT id FROM portal_degree_courses
                 WHERE id = $1 AND department_id = $2 AND active = TRUE`,
                [profile.degreeCourseId, profile.departmentId]
            );
            if (!course.rowCount) throw new Error('The selected degree course is no longer active.');
            degreeCourseId = course.rows[0].id;
        }
        return {
            degreeCourseId,
            universityId: selected.rows[0].university_id,
            universityName: selected.rows[0].university_name,
            facultyName: selected.rows[0].faculty_name,
            departmentId: selected.rows[0].department_id,
            departmentName: selected.rows[0].department_name,
            requestId: null
        };
    }

    const universityName = normalizeOrganizationName(profile.universityName);
    const facultyName = normalizeOrganizationName(profile.facultyName);
    const departmentName = normalizeOrganizationName(profile.departmentName);
    if (!universityName || !facultyName || !departmentName) {
        throw new TypeError('A campus, faculty, and department are required for an organization request.');
    }

    const existing = await client.query(
        `SELECT university.id AS university_id, university.name AS university_name,
                faculty.name AS faculty_name, department.id AS department_id,
                department.name AS department_name
         FROM portal_universities AS university
         JOIN portal_faculties AS faculty ON faculty.university_id = university.id
         JOIN portal_departments AS department ON department.faculty_id = faculty.id
         WHERE LOWER(REGEXP_REPLACE(BTRIM(university.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($1), '[[:space:]]+', ' ', 'g'))
           AND LOWER(REGEXP_REPLACE(BTRIM(faculty.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($2), '[[:space:]]+', ' ', 'g'))
           AND LOWER(REGEXP_REPLACE(BTRIM(department.name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($3), '[[:space:]]+', ' ', 'g'))
           AND university.active = TRUE AND faculty.active = TRUE AND department.active = TRUE`,
        [universityName, facultyName, departmentName]
    );
    if (existing.rowCount) {
        return {
            universityId: existing.rows[0].university_id,
            universityName: existing.rows[0].university_name,
            facultyName: existing.rows[0].faculty_name,
            departmentId: existing.rows[0].department_id,
            departmentName: existing.rows[0].department_name,
            degreeCourseId: null,
            requestId: null
        };
    }

    const request = await client.query(
        `INSERT INTO portal_organization_requests (university_name, faculty_name, department_name, submitted_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (
             LOWER(REGEXP_REPLACE(BTRIM(university_name), '[[:space:]]+', ' ', 'g')),
             LOWER(REGEXP_REPLACE(BTRIM(faculty_name), '[[:space:]]+', ' ', 'g')),
             LOWER(REGEXP_REPLACE(BTRIM(department_name), '[[:space:]]+', ' ', 'g'))
         ) WHERE status = 'pending'
         DO UPDATE SET university_name = portal_organization_requests.university_name
         RETURNING id`,
        [universityName, facultyName, departmentName, submittedBy]
    );
    return {
        universityId: null,
        universityName,
        facultyName,
        departmentId: null,
        departmentName,
        degreeCourseId: null,
        requestId: request.rows[0].id
    };
}

export async function getOrCreateOrganizationId(client, table, parentId, name) {
    const normalizedName = normalizeOrganizationName(name);
    if (!normalizedName) throw new TypeError('Organization names must contain 1-100 characters.');
    if (table === 'portal_universities') {
        await client.query(
            `INSERT INTO portal_universities (name) VALUES ($1)
             ON CONFLICT DO NOTHING`,
            [normalizedName]
        );
        const result = await client.query(
            `SELECT id FROM portal_universities
             WHERE LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')) =
                   LOWER(REGEXP_REPLACE(BTRIM($1), '[[:space:]]+', ' ', 'g'))
             ORDER BY active DESC, id LIMIT 1`,
            [normalizedName]
        );
        if (!result.rowCount) throw new Error('Could not resolve the approved university.');
        await client.query('UPDATE portal_universities SET active = TRUE WHERE id = $1', [result.rows[0].id]);
        return result.rows[0].id;
    }

    const parentColumn = table === 'portal_faculties' ? 'university_id' : 'faculty_id';
    await client.query(
        `INSERT INTO ${table} (${parentColumn}, name) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [parentId, normalizedName]
    );
    const result = await client.query(
        `SELECT id FROM ${table}
         WHERE ${parentColumn} = $1
           AND LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')) =
               LOWER(REGEXP_REPLACE(BTRIM($2), '[[:space:]]+', ' ', 'g'))
         ORDER BY active DESC, id LIMIT 1`,
        [parentId, normalizedName]
    );
    if (!result.rowCount) throw new Error('Could not resolve the approved faculty or department.');
    await client.query(`UPDATE ${table} SET active = TRUE WHERE id = $1`, [result.rows[0].id]);
    return result.rows[0].id;
}

export function normalizeOrganizationName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length >= 2 && name.length <= 100 && !/[\r\n<>]/.test(name) ? name : null;
}
