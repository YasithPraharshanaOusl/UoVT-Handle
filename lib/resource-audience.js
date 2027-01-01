// The "A degree course" choice of the admin's audience pickers (Add a learning resource, and a link's access in Settings):
// which courses can be picked, the picker's markup, and the check of what came back from the form. Written once, because the
// two pages must agree. A degree course is offered only for a department that has TWO OR MORE active courses (a department with
// one course, or none, is the department itself: pick the department).
import { escapeHtml } from './html.js';
import { cleanIdList } from './resource-scope.js';

const on = value => value !== false; // rows from getActiveDepartments carry no flags: they are all active

/**
 * The courses an admin can pick. `departments` are department rows (name, faculty, university and, when they have them, the
 * active flags); `courseRows` are portal_degree_courses rows (any state). Sorted by department, then the course order.
 */
export function pickableDegreeCourses(departments, courseRows) {
    const usable = new Map((Array.isArray(departments) ? departments : [])
        .filter(department => on(department.active) && on(department.faculty_active) && on(department.university_active))
        .map(department => [String(department.id), department]));
    const active = (Array.isArray(courseRows) ? courseRows : []).filter(row => row && row.active !== false && usable.has(String(row.department_id)));
    const perDepartment = new Map();
    for (const row of active) perDepartment.set(String(row.department_id), (perDepartment.get(String(row.department_id)) || 0) + 1);
    return active
        .filter(row => perDepartment.get(String(row.department_id)) >= 2)
        .map(row => {
            const department = usable.get(String(row.department_id));
            return {
                id: Number(row.id), name: String(row.name), code: row.code || null, sortOrder: Number(row.sort_order) || 0,
                departmentId: Number(row.department_id), departmentName: String(department.name),
                ...(department.university_id ? { universityId: Number(department.university_id) } : {}),
                ...(department.faculty_id ? { facultyId: Number(department.faculty_id) } : {}),
                faculty: String(department.faculty || ''), university: String(department.university || '')
            };
        })
        .sort((a, b) => a.university.localeCompare(b.university) || a.faculty.localeCompare(b.faculty)
            || a.departmentName.localeCompare(b.departmentName) || (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));
}

/** The checked course ids a form sent, as strings, when EVERY one of them can be picked; otherwise null. Empty -> []. */
export function chosenCourseIds(rawValue, courses) {
    const ids = cleanIdList(rawValue);
    const raw = Array.isArray(rawValue) ? rawValue : rawValue === undefined ? [] : [rawValue];
    if (ids.length !== new Set(raw.map(String)).size) return null; // something that is not a plain id was sent
    const allowed = new Set((courses || []).map(course => course.id));
    return ids.every(id => allowed.has(id)) ? ids : null;
}

/** The checkbox list (grouped by department) used inside the audience selection dialog. */
export function renderCoursePicker(courses, selected = new Set(), { hidden = true } = {}) {
    const chosen = new Set([...selected].map(String));
    const groups = new Map();
    for (const course of courses) {
        if (!groups.has(course.departmentId)) groups.set(course.departmentId, { course, items: [] });
        groups.get(course.departmentId).items.push(course);
    }
    return `<div class="admin-course-choices"${hidden ? ' hidden' : ''}>
        <p class="admin-field-hint">Only for departments that have more than one degree course. Students see it when they follow the course you tick.</p>
        <div class="admin-course-tools">
            <label>Search degree courses<input type="search" data-course-filter placeholder="Search departments or degree courses..." autocomplete="off"></label>
            <span class="admin-dept-count" data-course-count aria-live="polite"></span>
        </div>
        <div class="admin-audience-grid admin-course-scroll" data-course-scroll>
        <div class="admin-selected-chips" data-selected-course-chips aria-label="Selected degree courses" aria-live="polite" hidden></div>
        ${[...groups.values()].map(({ course: first, items }) => `<fieldset class="admin-dept-group" data-course-group data-university="${escapeHtml(first.university)}" data-faculty="${escapeHtml(first.faculty)}" data-university-id="${first.universityId || ''}" data-faculty-id="${first.facultyId || ''}" data-department="${escapeHtml(first.departmentName)}" data-department-id="${first.departmentId}">
            <legend>${escapeHtml(first.departmentName)} <small>${escapeHtml(first.faculty)}${first.faculty && first.university ? ' · ' : ''}${escapeHtml(first.university)}</small></legend>
            ${items.map(course => `<label class="admin-choice" data-course-item data-course-name="${escapeHtml((course.university + ' ' + course.faculty + ' ' + course.departmentName + ' ' + course.name + ' ' + (course.code || '')).toLowerCase())}"><input type="checkbox" name="degreeCourseIds" value="${course.id}" data-label="${escapeHtml(course.departmentName + ' → ' + course.name)}" data-chip-label="${escapeHtml(course.name)}"${chosen.has(String(course.id)) ? ' checked' : ''}><span>${escapeHtml(course.name)}${course.code ? ` <small>${escapeHtml(course.code)}</small>` : ''}</span></label>`).join('')}
        </fieldset>`).join('')}
        </div>
    </div>`;
}
