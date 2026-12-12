// The "where is this link set" filter of the admin's Resource links: University → Faculty → Department → Degree (and a Semester).
// One place for three things, so the page, the query and the tests agree:
//   resolveAudienceFilter   what the person asked for, checked against the real organisation (a stale bookmark never leaves an empty page)
//   audienceClause          the SQL for "set for this place or anything inside it"
//   readSemesterFilter      the semester / tab number, or null
// "Set for this place or anything inside it": choosing a faculty lists the links chosen for that faculty, for its departments and for
// its degrees. Links everyone sees are not "set for" a place; they are found under Who sees it → Everyone.
// Pure: no database, no page.
const idOf = value => {
    const text = String(value ?? '').trim();
    return /^[1-9][0-9]{0,17}$/.test(text) ? text : '';
};
const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' });

export const AUDIENCE_LEVELS = Object.freeze(['course', 'department', 'faculty', 'university']);

/**
 * `organisation`: { universities: [{id,name,active}], faculties: [{id,name,university_id,university,active}],
 *                   departments: [{id,name,faculty_id,faculty,university_id,university,active}], courses: [{id,name,departmentId}] }
 * `asked`: { university, faculty, department, course } as sent by the form (any of them may be missing or wrong).
 * Returns the checked ids (a lower one that is chosen fills in the ones above it), the level to filter on, and the choices to show.
 */
export function resolveAudienceFilter(organisation = {}, asked = {}) {
    const universities = Array.isArray(organisation.universities) ? organisation.universities : [];
    const faculties = Array.isArray(organisation.faculties) ? organisation.faculties : [];
    const departments = Array.isArray(organisation.departments) ? organisation.departments : [];
    const courses = Array.isArray(organisation.courses) ? organisation.courses : [];

    let university = idOf(asked.university);
    let faculty = idOf(asked.faculty);
    let department = idOf(asked.department);
    let course = idOf(asked.course);

    const course_ = courses.find(item => String(item.id) === course);
    if (course && !course_) course = '';
    if (course_) department = String(course_.departmentId);
    const department_ = departments.find(item => String(item.id) === department);
    if (department && !department_) department = '';
    if (department_) faculty = String(department_.faculty_id);
    // A degree belongs to its department, so a department that was dropped drops the degree too.
    if (!department) course = '';
    const faculty_ = faculties.find(item => String(item.id) === faculty);
    if (faculty && !faculty_) faculty = '';
    if (faculty_) university = String(faculty_.university_id);
    if (!faculty) department = course = '';
    if (university && !universities.some(item => String(item.id) === university)) university = faculty = department = course = '';

    const level = course ? 'course' : department ? 'department' : faculty ? 'faculty' : university ? 'university' : '';
    const id = course || department || faculty || university;
    const manyUniversities = universities.length > 1;

    const facultyOptions = faculties
        .filter(item => !university || String(item.university_id) === university)
        .sort((a, b) => String(a.university).localeCompare(String(b.university)) || byName(a, b));
    const departmentOptions = departments
        .filter(item => faculty ? String(item.faculty_id) === faculty : !university || String(item.university_id) === university)
        .sort((a, b) => String(a.university).localeCompare(String(b.university)) || String(a.faculty).localeCompare(String(b.faculty)) || byName(a, b));
    const courseOptions = department ? courses.filter(item => String(item.departmentId) === department) : [];

    return { university, faculty, department, course, level, id, manyUniversities, facultyOptions, departmentOptions, courseOptions };
}

/** The WHERE piece for one level, with the id as parameter number `index`. */
export function audienceClause(level, index) {
    const p = `$${Number(index)}`;
    if (level === 'course') {
        return `EXISTS (SELECT 1 FROM portal_resource_scopes AS audience WHERE audience.resource_id = resource.id AND audience.degree_course_id = ${p})`;
    }
    if (level === 'department') {
        return `(EXISTS (SELECT 1 FROM portal_resource_departments AS audience WHERE audience.resource_id = resource.id AND audience.department_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_scopes AS audience JOIN portal_degree_courses AS audience_course ON audience_course.id = audience.degree_course_id
                       WHERE audience.resource_id = resource.id AND audience_course.department_id = ${p}))`;
    }
    if (level === 'faculty') {
        return `(EXISTS (SELECT 1 FROM portal_resource_scopes AS audience WHERE audience.resource_id = resource.id AND audience.faculty_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_departments AS audience JOIN portal_departments AS audience_department ON audience_department.id = audience.department_id
                       WHERE audience.resource_id = resource.id AND audience_department.faculty_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_scopes AS audience JOIN portal_degree_courses AS audience_course ON audience_course.id = audience.degree_course_id
                       JOIN portal_departments AS audience_department ON audience_department.id = audience_course.department_id
                       WHERE audience.resource_id = resource.id AND audience_department.faculty_id = ${p}))`;
    }
    if (level === 'university') {
        return `(EXISTS (SELECT 1 FROM portal_resource_scopes AS audience WHERE audience.resource_id = resource.id AND audience.university_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_scopes AS audience JOIN portal_faculties AS audience_faculty ON audience_faculty.id = audience.faculty_id
                       WHERE audience.resource_id = resource.id AND audience_faculty.university_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_departments AS audience JOIN portal_departments AS audience_department ON audience_department.id = audience.department_id
                       JOIN portal_faculties AS audience_faculty ON audience_faculty.id = audience_department.faculty_id
                       WHERE audience.resource_id = resource.id AND audience_faculty.university_id = ${p})
            OR EXISTS (SELECT 1 FROM portal_resource_scopes AS audience JOIN portal_degree_courses AS audience_course ON audience_course.id = audience.degree_course_id
                       JOIN portal_departments AS audience_department ON audience_department.id = audience_course.department_id
                       JOIN portal_faculties AS audience_faculty ON audience_faculty.id = audience_department.faculty_id
                       WHERE audience.resource_id = resource.id AND audience_faculty.university_id = ${p}))`;
    }
    return '';
}

/** The semester / tab filter: 0 (Common), 9 (Pre-academic), or semester codes 1-8 / 10-17; anything else is "all". */
export function readSemesterFilter(value) {
    const text = String(value ?? '').trim();
    if (!/^\d{1,2}$/.test(text)) return null;
    const number = Number(text);
    return number >= 0 && number <= 17 ? number : null;
}
