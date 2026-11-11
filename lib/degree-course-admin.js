// Admin screen pieces for degree courses under a department (DEG-04): the three form actions and the block drawn under each department.
// The rules live in lib/degree-course-store.js; this file only reads the form, calls the store and writes plain sentences.
//
// Relations (one model, from the top): a university has one or more faculties, a faculty has one or more departments, and a department
// has one or more degree courses. A department with no course rows is ONE degree course (the department itself), so nothing has to
// be added for a department that offers one degree. Courses are never deleted, only turned off.
import { escapeHtml } from './html.js';
import { parseId, parseFlag, cleanString } from './api-validate.js';
import { isValidDurationYears, durationYearsOf, semestersFor } from './study-period.js';

export const DEGREE_COURSE_ACTIONS = Object.freeze(['add-degree-course', 'update-degree-course', 'toggle-degree-course']);

const NAME_RULE = 'Enter a course name of 2 to 120 characters that no other course of this department uses.';

/** "4 years · 8 semesters", "3 years · 6 semesters", "1 year · 2 semesters". Empty or not valid = the default 4 years. */
export function durationLabel(durationYears) {
    const years = durationYearsOf(durationYears) ?? 4;
    return `${years} year${years === 1 ? '' : 's'} · ${semestersFor(years).length} semesters`;
}

/** Rows of portal_degree_courses grouped by department id (a Map of department id -> rows, in the order given). */
export function groupCoursesByDepartment(rows) {
    const groups = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        const key = String(row.department_id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }
    return groups;
}

/** The one-line summary shown on the closed block: what the department offers at a glance. */
export function courseSummary(rows = []) {
    const active = rows.filter(row => row.active);
    const off = rows.length - active.length;
    const tail = off ? ` · ${off} turned off` : '';
    if (rows.length === 0) return 'One degree course (the department itself)';
    if (active.length === 0) return `One degree course (the department itself)${tail}`;
    return `${active.length} degree course${active.length === 1 ? '' : 's'}${tail}`;
}

function parseYears(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return isValidDurationYears(text) ? (text === '' ? null : Number(text)) : undefined;
}

/**
 * Run one of the three degree-course form actions. `body` is the parsed form. Returns { message, messageType, departmentId },
 * where departmentId is the department the admin was working in (so the page can open it again), or null.
 * Every failure is a plain sentence; nothing from the error is shown.
 */
export async function runDegreeCourseAction(store, body = {}) {
    const action = body.action;
    const formDepartment = parseId(body.departmentId);
    const fail = (message, departmentId = formDepartment) => ({ message, messageType: 'error', departmentId });
    const ok = (message, departmentId = formDepartment) => ({ message, messageType: 'success', departmentId });
    try {
        if (action === 'add-degree-course') {
            const years = parseYears(body.durationYears);
            if (formDepartment === null || years === undefined) return fail('Choose the department and the length of the degree.');
            const row = await store.addDegreeCourse(formDepartment, body.name, { code: cleanString(body.code, 80), durationYears: years });
            return row
                ? ok(`Degree course "${row.name}" added. Courses are never deleted; you can turn one off at any time.`)
                : fail(`${NAME_RULE} The department, its faculty and its university must be active.`);
        }
        if (action === 'update-degree-course') {
            const id = parseId(body.id);
            const years = parseYears(body.durationYears);
            if (id === null || years === undefined) return fail('Degree course details are invalid.');
            const row = await store.updateDegreeCourse(id, { name: body.name, code: cleanString(body.code, 80), durationYears: years });
            return row ? ok(`Degree course "${row.name}" saved.`, row.department_id) : fail(`This course was not saved. ${NAME_RULE}`);
        }
        if (action === 'toggle-degree-course') {
            const id = parseId(body.id);
            const active = parseFlag(body.active);
            if (id === null || active === null) return fail('Degree course details are invalid.');
            return await store.setDegreeCourseActive(id, active)
                ? ok(active ? 'Degree course turned on.' : 'Degree course turned off. Nothing was deleted, and you can turn it on again.')
                : fail('This degree course was not found, or it is already in that state.');
        }
    } catch (error) {
        console.error('Degree course action failed:', error);
        return fail('The change could not be saved. No changes were made; please try again in a moment.');
    }
    return fail('Unknown degree course action.');
}

function yearOptions(selected) {
    const current = durationYearsOf(selected) ?? 4;
    const years = [...new Set([4, 3, current])].sort((a, b) => b - a);
    return years.map(year => `<option value="${year}"${year === current ? ' selected' : ''}>${durationLabel(year)}</option>`).join('');
}

function courseItem(row, department, action) {
    const hidden = `<input type="hidden" name="departmentId" value="${escapeHtml(String(department.id))}">`;
    const id = escapeHtml(String(row.id));
    const field = `dc${id}`;
    return `<li class="admin-degree-item${row.active ? '' : ' is-off'}">
        <form method="POST" action="${action}" class="admin-degree-edit">
            <input type="hidden" name="action" value="update-degree-course"><input type="hidden" name="id" value="${id}">${hidden}
            <label for="${field}n">Course name<input id="${field}n" name="name" minlength="2" maxlength="120" value="${escapeHtml(row.name)}" required></label>
            <label for="${field}c">Code (optional)<input id="${field}c" name="code" maxlength="24" value="${escapeHtml(row.code || '')}"></label>
            <label for="${field}y">Length<select id="${field}y" name="durationYears">${yearOptions(row.duration_years)}</select></label>
            <button class="admin-secondary-button" type="submit">Save</button>
        </form>
        <form method="POST" action="${action}" class="admin-degree-toggle">
            <input type="hidden" name="action" value="toggle-degree-course"><input type="hidden" name="id" value="${id}">${hidden}
            <input type="hidden" name="active" value="${row.active ? 'false' : 'true'}">
            <span class="admin-status ${row.active ? 'is-active' : 'is-inactive'}">${row.active ? 'On' : 'Turned off'}</span>
            <button class="admin-secondary-button" type="submit">${row.active ? 'Turn off' : 'Turn on'}</button>
        </form>
    </li>`;
}

/**
 * The block under one department. `department` is a getDepartments() row, `rows` its course rows (any state), or null when the
 * course list could not be read (then the block says so instead of guessing). `open` keeps it open after a change.
 */
export function renderDegreeCourses(department, rows, { open = false, action = '/team/admin/settings' } = {}) {
    const id = escapeHtml(String(department.id));
    const usable = Boolean(department.active && department.faculty_active && department.university_active);
    if (rows === null) {
        return `<p class="admin-degree-note">Degree courses could not be loaded just now. Reload the page to try again.</p>`;
    }
    const active = rows.filter(row => row.active);
    const nudge = active.length === 1
        ? '<p class="admin-degree-note">Only one course is on. Students are asked to choose a course only when two or more are on, so add the others this department offers.</p>'
        : '';
    const addTitle = rows.length === 0 ? 'Add degree courses' : 'Add another degree course';
    const addHelp = rows.length === 0
        ? 'Today this department is one degree course. Add a course only if it really offers different degrees; then add every one of them. A 3-year General and a 4-year Honours degree of the same programme stay one course.'
        : 'Courses are never deleted. Turn one off when it is not offered any more.';
    const addForm = usable
        ? `<details class="admin-degree-add"><summary>${addTitle}</summary>
            <p class="admin-degree-note">${addHelp}</p>
            <form method="POST" action="${action}" class="admin-degree-edit">
                <input type="hidden" name="action" value="add-degree-course"><input type="hidden" name="departmentId" value="${id}">
                <label for="dca${id}n">Course name<input id="dca${id}n" name="name" minlength="2" maxlength="120" placeholder="e.g. Media Art Production Technology (Honours)" required></label>
                <label for="dca${id}c">Code (optional)<input id="dca${id}c" name="code" maxlength="24" placeholder="e.g. MAPT-H"></label>
                <label for="dca${id}y">Length<select id="dca${id}y" name="durationYears">${yearOptions(null)}</select></label>
                <button class="admin-button" type="submit">Add course</button>
            </form></details>`
        : '<p class="admin-degree-note">Turn the department, its faculty and its university on to add courses.</p>';
    return `<details class="admin-degree-courses" id="degree-courses-${id}"${open ? ' open' : ''}>
        <summary><span class="admin-degree-title">Degree courses</span><span class="admin-degree-summary">${escapeHtml(courseSummary(rows))}</span></summary>
        <div class="admin-degree-body">
            ${rows.length ? `<ul class="admin-degree-list">${rows.map(row => courseItem(row, department, action)).join('')}</ul>` : ''}
            ${nudge}${addForm}
        </div>
    </details>`;
}
