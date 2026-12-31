// Who sees a resource: ONE place for the rule, so the library, the Pin Board and the representative numbers cannot disagree.
//
// A resource is shown to a student when ANY of these is true:
//   1. it is public (`visible_to_all_departments`);
//   2. one of its department rows is the student's department;
//   3. one of its scope rows (`portal_resource_scopes`) is the student's degree course, faculty or university.
// A resource that none of these lets through is shown to nobody, so removing a course never makes material public by accident.
//
// A student who has not chosen a degree course (or whose department asks for none) still sees everything for the department,
// the faculty, the university and everybody; only material set for ONE degree course needs that course.
import { parseId } from './api-validate.js';

/** Unique, strict, positive whole numbers from a list (or one value). Anything else (true, [5], " 7 ", "1e1", 0) is dropped. */
export function cleanIdList(value) {
    const values = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
    return [...new Set(values.map(parseId).filter(id => id !== null))];
}

/** The three optional scope lists of a visibility choice `{ all, departmentIds, universityIds?, facultyIds?, degreeCourseIds? }`. Empty when public. */
export function scopeIdsOf(visibility) {
    if (!visibility || visibility.all === true) return { universityIds: [], facultyIds: [], degreeCourseIds: [] };
    return {
        universityIds: cleanIdList(visibility.universityIds),
        facultyIds: cleanIdList(visibility.facultyIds),
        degreeCourseIds: cleanIdList(visibility.degreeCourseIds)
    };
}

export function hasScopes(scopes) {
    return Boolean(scopes) && (scopes.universityIds.length + scopes.facultyIds.length + scopes.degreeCourseIds.length) > 0;
}

/**
 * A SQL boolean expression: "this resource is shown to a student of this department and degree course".
 * `resource` is the table alias, `departmentParam` and `courseParam` are placeholders such as '$1' and '$2'
 * (the course placeholder may hold null). The faculty and the university come from the department, one small look-up each.
 */
// Set RESOURCE_PLACEMENTS=on only AFTER supabase/migrations/resource_placements.sql has been run.
const placementRule = (resource, department, course) => process.env.RESOURCE_PLACEMENTS !== 'on' ? '' : `
        OR EXISTS (SELECT 1 FROM portal_resource_placements AS placement WHERE placement.resource_id = ${resource}.id
            AND placement.department_id = ${department}::BIGINT AND (placement.degree_course_id IS NULL OR placement.degree_course_id = ${course}::BIGINT))`;

export function visibleToStudentSql(resource, departmentParam, courseParam) {
    return `(COALESCE(${resource}.admin_only, FALSE) = FALSE AND (${resource}.visible_to_all_departments = TRUE${placementRule(resource, departmentParam, courseParam)}
        OR EXISTS (
            SELECT 1 FROM portal_resource_departments AS access
            WHERE access.resource_id = ${resource}.id AND access.department_id = ${departmentParam}::BIGINT
        )
        OR EXISTS (
            SELECT 1 FROM portal_resource_scopes AS scope
            WHERE scope.resource_id = ${resource}.id
              AND (scope.degree_course_id = ${courseParam}::BIGINT
                   OR scope.faculty_id = (SELECT own_department.faculty_id FROM portal_departments AS own_department
                                          WHERE own_department.id = ${departmentParam}::BIGINT)
                   OR scope.university_id = (SELECT own_faculty.university_id FROM portal_departments AS own_department
                                             JOIN portal_faculties AS own_faculty ON own_faculty.id = own_department.faculty_id
                                             WHERE own_department.id = ${departmentParam}::BIGINT))
        )))`;
}

/** The key under which one student's library is kept in memory: the department and the degree course (0 when there is none). */
export function libraryKey(departmentId, degreeCourseId) {
    return `${departmentId || 'all'}:${degreeCourseId || 0}`;
}

/**
 * Check the scope ids of a save inside the open transaction `client`: every university, faculty and degree course must exist
 * and be switched on (a course also needs its department, faculty and university on). Throws one sentence when not.
 */
export async function assertScopesUsable(client, scopes) {
    if (scopes.universityIds.length) {
        const found = await client.query(
            'SELECT id FROM portal_universities WHERE active = TRUE AND id = ANY($1::BIGINT[])', [scopes.universityIds]
        );
        if (found.rowCount !== scopes.universityIds.length) throw new Error('One or more selected universities are not active.');
    }
    if (scopes.facultyIds.length) {
        const found = await client.query(
            `SELECT faculty.id FROM portal_faculties AS faculty
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE faculty.active = TRUE AND university.active = TRUE AND faculty.id = ANY($1::BIGINT[])`,
            [scopes.facultyIds]
        );
        if (found.rowCount !== scopes.facultyIds.length) throw new Error('One or more selected faculties are not active.');
    }
    if (scopes.degreeCourseIds.length) {
        const found = await client.query(
            `SELECT course.id FROM portal_degree_courses AS course
             JOIN portal_departments AS department ON department.id = course.department_id
             JOIN portal_faculties AS faculty ON faculty.id = department.faculty_id
             JOIN portal_universities AS university ON university.id = faculty.university_id
             WHERE course.active = TRUE AND department.active = TRUE AND faculty.active = TRUE AND university.active = TRUE
               AND course.id = ANY($1::BIGINT[])`,
            [scopes.degreeCourseIds]
        );
        if (found.rowCount !== scopes.degreeCourseIds.length) throw new Error('One or more selected degree courses are not active.');
    }
}

/** Replace ALL scope rows of one resource with `scopes` (none when public). Runs inside the caller's transaction. */
export async function replaceScopes(client, resourceId, scopes) {
    await client.query('DELETE FROM portal_resource_scopes WHERE resource_id = $1', [resourceId]);
    for (const id of scopes.universityIds) {
        await client.query('INSERT INTO portal_resource_scopes (resource_id, university_id) VALUES ($1, $2)', [resourceId, id]);
    }
    for (const id of scopes.facultyIds) {
        await client.query('INSERT INTO portal_resource_scopes (resource_id, faculty_id) VALUES ($1, $2)', [resourceId, id]);
    }
    for (const id of scopes.degreeCourseIds) {
        await client.query('INSERT INTO portal_resource_scopes (resource_id, degree_course_id) VALUES ($1, $2)', [resourceId, id]);
    }
}
