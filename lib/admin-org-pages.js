// The Organisation area of the admin: one page per kind of thing (overview, universities, faculties, departments, degrees,
// campus requests) and the Document categories page. Each page is a short list with search and filters; adding and editing happen in
// a side panel (see pages/js/admin-shell.js), so the list stays calm even with hundreds of rows.
// The rules and the POST handling stay in pages/team/admin/settings.jsx and the stores; this file only draws.
import { termFill } from './term-structure.js';
import { escapeHtml } from './html.js';
import { icon } from './admin-ui.js';
import { adminHead, adminTopbar } from './admin-layout.js';
import { renderCategoryIcon, normalizeCategoryIconInput, CATEGORY_ICON_REGISTRY } from './category-icons.js';
import { pageHeader, sectionTabs, flash, drawerButton, drawer } from './admin-sections.js';
import { RENAME_ACTION } from './organization-rename.js';
import { ORG_BULK_ACTION } from './org-bulk-actions.js';
import { groupCoursesByDepartment, degreeDetailFields, durationLabel } from './degree-course-admin.js';
import { OTHER, catalogueForClient } from './degree-catalogue.js';

const num = value => Number(value) || 0;
const plural = (count, one, many = one + 's') => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const lower = value => escapeHtml(String(value).toLowerCase());
const pill = (text, kind = '') => `<span class="am-pill${kind ? ' ' + kind : ''}">${escapeHtml(text)}</span>`;
const statePill = active => active ? pill('Active', 'is-ok') : pill('Inactive');
const isLive = department => Boolean(department.active && department.faculty_active && department.university_active);

/* ---------- Pieces shared by the pages ---------- */

export function toolbar({ placeholder, filters = [], noun = 'items' }) {
    return `<div class="am-toolbar">
        <label class="am-field am-search"><span class="admin-sr-only">Search</span>${icon('search', 16)}<input type="search" data-list-search placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(placeholder)}" autocomplete="off"></label>
        ${filters.map(filter => `<label class="am-field"><span>${escapeHtml(filter.label)}</span><select data-list-filter="${escapeHtml(filter.key)}"><option value="">${escapeHtml(filter.all)}</option>${filter.options}</select></label>`).join('')}
        <p class="am-toolbar-end"><span data-list-count></span><span>${escapeHtml(noun)}</span></p>
    </div>`;
}

/**
 * The list itself with its "no match" line and "Show more" button. An empty list shows `emptyHtml` instead.
 * With `pick` ({ kind, base, noun }) every row can be ticked: "select all" picks everything that matches the search and filters,
 * and a bar at the bottom shows, hides or deletes the ticked rows (see data-pick in pages/js/admin-shell.js).
 */
export function listBlock({ rows, emptyHtml, noMatch = 'Nothing matches. Try a different word or clear a filter.', pageSize = 30, pick = null, reorder = null }) {
    if (!rows.length) return `<div class="am-empty">${emptyHtml}</div>`;
    // `reorder` is the address that receives the new order (rows made with a `handle`; see pages/js/admin-reorder.js). A list that can be
    // reordered shows every row at once, because a row hidden behind "Show more" could not be dragged.
    const list = `<ul class="am-list" data-list data-page-size="${reorder ? 1000 : pageSize}"${reorder ? ` data-reorder="${escapeHtml(reorder)}"` : ''}>${rows.join('')}</ul>
        <p class="am-empty" data-list-empty hidden>${escapeHtml(noMatch)}</p>
        <div class="am-more" data-list-more hidden><button type="button" class="admin-secondary-button">Show more</button></div>`;
    if (!pick) return list;
    return `<div data-pick>
        <div class="am-listhead"><label class="am-check"><input type="checkbox" data-pick-all><span>Select all <b data-pick-total>${rows.length}</b> that match</span></label></div>
        ${list}
        <div class="am-bulkbar" data-pick-bar role="region" aria-label="Actions for the selected ${escapeHtml(pick.noun)}">
            <strong data-pick-count>0 selected</strong>
            <form method="POST" action="${escapeHtml(pick.base)}" data-pick-form data-noun="${escapeHtml(pick.noun)}">
                <input type="hidden" name="action" value="${ORG_BULK_ACTION}"><input type="hidden" name="kind" value="${escapeHtml(pick.kind)}"><input type="hidden" name="ids" value="">
                <button class="admin-secondary-button" type="submit" name="op" value="show">${icon('eye', 15)}<span>Show</span></button>
                <button class="admin-secondary-button" type="submit" name="op" value="hide">${icon('eye-off', 15)}<span>Hide</span></button>
                <button class="admin-danger-button" type="submit" name="op" value="delete">${icon('trash', 15)}<span>Delete</span></button>
            </form>
            <button type="button" class="am-link-button" data-pick-clear>Clear</button>
        </div>
    </div>`;
}

export function listRow({ title, sub = '', pills = '', actions = '', search, data = {}, off = false, pick = null, handle = null, titleIcon = '' }) {
    const attrs = Object.entries(data).map(([key, value]) => ` data-${key}="${escapeHtml(String(value))}"`).join('');
    // `handle` makes the row draggable: its value is the id that is sent when the new order is saved (see pages/js/admin-reorder.js).
    const grip = handle === null ? '' : `<button type="button" class="am-drag" data-drag-handle aria-label="Move ${escapeHtml(title)}: drag it, or press the up and down arrow keys" title="Drag to change the order">${icon('grip', 18)}</button>`;
    return `<li class="am-row${off ? ' is-off' : ''}" data-list-item data-search="${lower(search)}"${handle === null ? '' : ` data-reorder-id="${escapeHtml(String(handle))}"`}${attrs}>
        ${grip}
        ${pick !== null ? `<label class="am-pick"><input type="checkbox" data-pick-row value="${escapeHtml(String(pick))}" aria-label="Select ${escapeHtml(title)}"></label>` : ''}
        <div class="am-row-main"><p class="am-row-title">${titleIcon}${escapeHtml(title)}</p>${sub ? `<p class="am-row-sub">${escapeHtml(sub)}</p>` : ''}</div>
        ${pills ? `<div class="am-row-meta">${pills}</div>` : ''}
        ${actions ? `<div class="am-row-actions">${actions}</div>` : ''}
    </li>`;
}

const TOGGLE_ACTIONS = { university: ['toggle-university', 'id'], faculty: ['toggle-faculty', 'id'], department: ['toggle-department', 'id'], degree: ['toggle-degree-course', 'id'], category: ['toggle-resource-category', 'slug'] };
const DELETE_ACTIONS = { university: ['delete-university', 'id'], faculty: ['delete-faculty', 'id'], department: ['delete-department', 'id'], category: ['delete-resource-category', 'slug'] };

/** The buttons at the end of a row: quick Hide / Show, a delete button when the item is unused, and Edit (the side panel). */
function rowActions({ kind, base, id, active, canToggle = true, canDelete = false, name, edit }) {
    const [toggleAction, key] = TOGGLE_ACTIONS[kind];
    const toggle = canToggle ? `<form class="am-inline" method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="${toggleAction}"><input type="hidden" name="${key}" value="${escapeHtml(String(id))}"><input type="hidden" name="active" value="${active ? 'false' : 'true'}">
        <button class="admin-secondary-button" type="submit" title="${active ? 'Hide from students (nothing is deleted)' : 'Show to students again'}">${icon(active ? 'eye-off' : 'eye', 15)}<span>${active ? 'Hide' : 'Show'}</span></button></form>` : '';
    const del = canDelete && DELETE_ACTIONS[kind] ? `<form class="am-inline" method="POST" action="${escapeHtml(base)}" data-confirm="Delete ${escapeHtml(name)} permanently? This cannot be undone.">
        <input type="hidden" name="action" value="${DELETE_ACTIONS[kind][0]}"><input type="hidden" name="${DELETE_ACTIONS[kind][1]}" value="${escapeHtml(String(id))}">
        <button class="am-icon-button is-danger" type="submit" title="Delete (it is not used)" aria-label="Delete ${escapeHtml(name)}">${icon('trash', 16)}</button></form>` : '';
    return toggle + del + edit;
}

const editButton = (id, fill, label = 'Edit') => drawerButton({ id, label, fill, iconName: 'edit' });
const addButton = (id, label, auto) => `<button type="button" class="admin-button" data-drawer-open="${escapeHtml(id)}"${auto ? ' data-open-on-load' : ''}>${icon('plus', 16)}<span>${escapeHtml(label)}</span></button>`;

function universityFilter(universities) {
    return { key: 'university', label: 'University', all: 'All universities', options: universities.map(u => `<option value="${escapeHtml(String(u.id))}">${escapeHtml(u.name)}</option>`).join('') };
}
const statusFilter = { key: 'status', label: 'Status', all: 'Active and inactive', options: '<option value="active">Active</option><option value="inactive">Inactive</option>' };

function facultyOptions(faculties) {
    const groups = new Map();
    for (const faculty of faculties.filter(f => f.active && f.university_active)) {
        if (!groups.has(faculty.university)) groups.set(faculty.university, []);
        groups.get(faculty.university).push(faculty);
    }
    return [...groups].map(([name, list]) => `<optgroup label="${escapeHtml(name)}">${list.map(f => `<option value="${escapeHtml(String(f.id))}">${escapeHtml(f.name)}</option>`).join('')}</optgroup>`).join('');
}

function departmentOptions(departments) {
    const groups = new Map();
    for (const department of departments.filter(isLive)) {
        if (!groups.has(department.university)) groups.set(department.university, []);
        groups.get(department.university).push(department);
    }
    return [...groups].map(([name, list]) => `<optgroup label="${escapeHtml(name)}">${list.map(d => `<option value="${escapeHtml(String(d.id))}">${escapeHtml(d.faculty)} › ${escapeHtml(d.name)}</option>`).join('')}</optgroup>`).join('');
}

/** Side panel to add something: `fields` are trusted label/input markup. */
function addDrawer({ id, title, subtitle, action, fields, submit, base, extra = '' }) {
    const body = `<form class="am-form" id="${id}-form" method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="${escapeHtml(action)}">${extra}${fields}</form>`;
    return drawer({ id, title, subtitle, body, footer: `<button type="button" class="admin-secondary-button" data-drawer-close>Cancel</button><button class="admin-button" type="submit" form="${id}-form">${escapeHtml(submit)}</button>` });
}

/** Side panel to rename, switch on/off or delete a university, faculty or department (filled from the row's button). */
function entityDrawer(kind, noun, base) {
    const id = `${kind}-drawer`;
    const body = `<form class="am-form" id="${id}-form" method="POST" action="${escapeHtml(base)}">
            <input type="hidden" name="action" value="${RENAME_ACTION}"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="id" value="">
            <label>${noun} name<input name="name" maxlength="100" minlength="2" required data-autofocus><small>Students, links and degrees stay attached when you rename.</small></label>
        </form>
        <div class="am-form">
            <p class="am-section-title">Shown to students</p>
            <p class="am-hint" data-fill-text="stateText"></p>
            <form method="POST" action="${escapeHtml(base)}" data-fill-show="canToggle" hidden>
                <input type="hidden" name="action" value="toggle-${kind}"><input type="hidden" name="id" value=""><input type="hidden" name="active" value="">
                <button class="admin-secondary-button" type="submit" data-fill-text="toggleLabel">Switch</button>
            </form>
            <p class="am-hint" data-fill-hide="canToggle" data-fill-text="toggleNote"></p>
        </div>
        <div class="am-danger-zone" data-fill-show="canDelete" hidden>
            <h3>Delete this ${noun.toLowerCase()}</h3>
            <p>Only an unused ${noun.toLowerCase()} can be deleted. This cannot be undone.</p>
            <form method="POST" action="${escapeHtml(base)}" data-confirm="Delete this ${noun.toLowerCase()} permanently?">
                <input type="hidden" name="action" value="delete-${kind}"><input type="hidden" name="id" value="">
                <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Delete ${noun.toLowerCase()}</span></button>
            </form>
        </div>
        <p class="am-hint" data-fill-hide="canDelete" data-fill-text="deleteNote"></p>`;
    return drawer({ id, title: noun, subtitle: noun, body, footer: `<button type="button" class="admin-secondary-button" data-drawer-close>Close</button><button class="admin-button" type="submit" form="${id}-form">Save name</button>` });
}

function entityFill(row, { title, subtitle, canToggle, toggleNote, canDelete, deleteNote }) {
    return {
        _title: title, _subtitle: subtitle, id: String(row.id), name: row.name, active: row.active ? 'false' : 'true',
        toggleLabel: row.active ? 'Hide from students (deactivate)' : 'Show to students (activate)',
        stateText: row.active ? 'Active: students can choose it when they sign up.' : 'Inactive: hidden from sign-up. Nothing was deleted.',
        canToggle, toggleNote, canDelete, deleteNote
    };
}

const intro = {
    overview: 'Everything students pick at sign-up lives here: universities, their faculties, the departments in each faculty and the degrees a department offers.',
    universities: 'The campuses students can belong to. Add one when students from a new university should be able to sign up.',
    faculties: 'Each faculty belongs to one university. Add the faculties students will choose from.',
    departments: 'A department belongs to a faculty. Students pick theirs at sign-up, and links can be shared with whole departments.',
    degrees: 'The degrees each department offers. A student picks theirs at sign-up; one that is not listed is typed by the student.',
    requests: 'Students who could not find their campus, faculty or department send a request. Check it, then approve or reject.'
};

/* ---------- Pages ---------- */

function overviewPage(ctx) {
    const { universities, faculties, departments, degreeRows, pendingRequests } = ctx;
    const courses = groupCoursesByDepartment(degreeRows || []);
    const tile = (href, count, label) => `<a class="am-stat" href="${href}"><strong>${count.toLocaleString()}</strong><span>${escapeHtml(label)}</span></a>`;
    const activeDegrees = (degreeRows || []).filter(row => row.active).length;
    const tree = universities.map((university, index) => {
        const facs = faculties.filter(f => Number(f.university_id) === Number(university.id));
        return `<li class="am-tree-level-0${university.active ? '' : ' is-off'}"><details${index === 0 ? ' open' : ''}>
            <summary><span class="am-tree-name">${escapeHtml(university.name)}</span>${university.is_home ? pill('Home university', 'is-info') : ''}${pill(plural(facs.length, 'faculty', 'faculties'))}${university.active ? '' : pill('Inactive')}</summary>
            ${facs.length ? `<ul>${facs.map(faculty => {
                const deps = departments.filter(d => Number(d.faculty_id) === Number(faculty.id));
                return `<li class="${faculty.active ? '' : 'is-off'}"><details>
                    <summary><span class="am-tree-name">${escapeHtml(faculty.name)}</span>${pill(plural(deps.length, 'department'))}${faculty.active ? '' : pill('Inactive')}</summary>
                    ${deps.length ? `<ul>${deps.map(department => {
                        const active = (courses.get(String(department.id)) || []).filter(row => row.active).length;
                        return `<li class="am-leaf${department.active ? '' : ' is-off'}"><span class="am-tree-name">${escapeHtml(department.name)}</span>${pill(plural(num(department.student_count), 'student'))}${pill(active ? plural(active, 'degree') : 'No degrees listed', active ? '' : 'is-warn')}</li>`;
                    }).join('')}</ul>` : '<p class="am-hint am-leaf">No departments yet.</p>'}
                </details></li>`;
            }).join('')}</ul>` : '<p class="am-hint am-leaf">No faculties yet.</p>'}
        </details></li>`;
    }).join('');
    const steps = [
        ['1', 'University', 'The campus a student belongs to.', '/team/admin/universities'],
        ['2', 'Faculty', 'A faculty of that university.', '/team/admin/faculties'],
        ['3', 'Department', 'A department inside the faculty.', '/team/admin/departments'],
        ['4', 'Degree', 'The degrees that department offers.', '/team/admin/degrees']
    ].map(([n, name, text, href]) => `<li class="am-step"><b>${n}</b><div><a href="${href}">${name}</a><p>${text}</p></div></li>`).join('');
    return {
        header: pageHeader({ title: 'Organisation', intro: intro.overview, actions: `<a class="admin-button" href="/team/admin/departments?add=1">${icon('plus', 16)}<span>Add department</span></a>` }),
        content: `<div class="am-grid">
                ${tile('/team/admin/universities', universities.length, 'Universities')}${tile('/team/admin/faculties', faculties.length, 'Faculties')}
                ${tile('/team/admin/departments', departments.length, 'Departments')}${tile('/team/admin/degrees', activeDegrees, 'Degrees on')}
                ${pendingRequests.length ? tile('/team/admin/campus-requests', pendingRequests.length, 'Campus requests waiting') : ''}
            </div>
            <section class="am-card"><div class="am-card-head"><div><h2>How it fits together</h2><p>Work from the top: each step needs the one before it.</p></div></div><ol class="am-steps">${steps}</ol></section>
            <section class="am-card"><div class="am-card-head"><div><h2>Everything at a glance</h2><p>Open a university to see its faculties and departments.</p></div></div>
                ${tree ? `<ul class="am-tree">${tree}</ul>` : '<p class="am-empty">Nothing here yet. <a href="/team/admin/universities?add=1">Add the first university</a> to begin.</p>'}</section>`,
        drawers: ''
    };
}

function universitiesPage(ctx) {
    const { universities, base } = ctx;
    const rows = universities.map(university => {
        const faculties = num(university.faculty_count);
        const students = num(university.student_count);
        const fill = entityFill(university, {
            title: university.name, subtitle: `${plural(faculties, 'faculty', 'faculties')} · ${plural(students, 'student')}`,
            canToggle: !(university.is_home && university.active), toggleNote: 'The home university must stay active.',
            canDelete: !(university.is_home || faculties || students), deleteNote: 'It cannot be deleted while it has faculties or students, or if it is the home university. Deactivate it instead.'
        });
        return listRow({
            title: university.name, search: university.name, off: !university.active, data: { status: university.active ? 'active' : 'inactive' },
            pick: university.id,
            pills: `${university.is_home ? pill('Home university', 'is-info') : ''}${statePill(university.active)}${pill(plural(faculties, 'faculty', 'faculties'))}${pill(plural(students, 'student'))}`,
            actions: rowActions({ kind: 'university', base, id: university.id, active: university.active, canToggle: fill.canToggle, canDelete: fill.canDelete, name: university.name, edit: editButton('university-drawer', fill) })
        });
    });
    return {
        header: pageHeader({ title: 'Universities', intro: intro.universities, actions: addButton('university-add', 'Add university', ctx.autoAdd) }),
        content: `${toolbar({ placeholder: 'Search universities', filters: [statusFilter], noun: 'universities' })}
            ${listBlock({ rows, emptyHtml: 'No universities yet. Use <b>Add university</b> to create the first one.', pick: { kind: 'university', base, noun: 'universities' } })}`,
        drawers: entityDrawer('university', 'University', base) + addDrawer({
            id: 'university-add', title: 'Add university', subtitle: 'Then add its faculties and departments.', action: 'add-university', submit: 'Add university', base,
            fields: '<label>University name<input name="name" maxlength="100" required data-autofocus placeholder="e.g. University of Colombo"></label>'
        })
    };
}

function facultiesPage(ctx) {
    const { universities, faculties, base } = ctx;
    const rows = faculties.map(faculty => {
        const deps = num(faculty.department_count);
        const fill = entityFill(faculty, {
            title: faculty.name, subtitle: `${faculty.university} · ${plural(deps, 'department')}`,
            canToggle: true, toggleNote: '', canDelete: !deps, deleteNote: 'A faculty with departments cannot be deleted. Move or delete its departments first, or deactivate it.'
        });
        return listRow({
            title: faculty.name, sub: faculty.university, search: `${faculty.university} ${faculty.name}`, off: !faculty.active,
            data: { status: faculty.active ? 'active' : 'inactive', university: faculty.university_id },
            pick: faculty.id,
            pills: `${statePill(faculty.active)}${pill(plural(deps, 'department'))}`,
            actions: rowActions({ kind: 'faculty', base, id: faculty.id, active: faculty.active, canDelete: fill.canDelete, name: faculty.name, edit: editButton('faculty-drawer', fill) })
        });
    });
    const active = universities.filter(u => u.active);
    return {
        header: pageHeader({ title: 'Faculties', intro: intro.faculties, actions: addButton('faculty-add', 'Add faculty', ctx.autoAdd) }),
        content: `${toolbar({ placeholder: 'Search faculties or universities', filters: [universityFilter(universities), statusFilter], noun: 'faculties' })}
            ${listBlock({ rows, emptyHtml: 'No faculties yet. Use <b>Add faculty</b> to create the first one.', pick: { kind: 'faculty', base, noun: 'faculties' } })}`,
        drawers: entityDrawer('faculty', 'Faculty', base) + addDrawer({
            id: 'faculty-add', title: 'Add faculty', subtitle: 'It will belong to the university you choose.', action: 'add-faculty', submit: 'Add faculty', base,
            fields: `<label>University<select name="universityId" required><option value="" selected disabled>Choose a university</option>${active.map(u => `<option value="${escapeHtml(String(u.id))}">${escapeHtml(u.name)}</option>`).join('')}</select></label>
                <label>Faculty name<input name="name" maxlength="80" required placeholder="e.g. Faculty of Information Technology"></label>`
        })
    };
}

function departmentsPage(ctx) {
    const { universities, faculties, departments, degreeRows, base } = ctx;
    const courses = groupCoursesByDepartment(degreeRows || []);
    const rows = departments.map(department => {
        const students = num(department.student_count);
        const links = num(department.resource_count);
        const allCourses = courses.get(String(department.id)) || [];
        const listed = allCourses.filter(row => row.active).length;
        const live = isLive(department);
        const fill = entityFill({ ...department, active: department.active }, {
            title: department.name, subtitle: `${department.university} › ${department.faculty}`,
            canToggle: department.faculty_active && department.university_active, toggleNote: 'Activate its faculty and university first.',
            canDelete: !(students || links || allCourses.length),
            deleteNote: allCourses.length && !(students || links)
                ? 'A department that has degrees cannot be deleted (degrees are never deleted). Deactivate it instead.'
                : 'Students or resource links use this department. Move them to another department first, or deactivate this one.'
        });
        return listRow({
            title: department.name, sub: `${department.university} › ${department.faculty}`, search: `${department.university} ${department.faculty} ${department.name}`, off: !live,
            data: { status: live ? 'active' : 'inactive', university: department.university_id, focus: ctx.focusDepartmentId === Number(department.id) ? '1' : '' },
            pills: `${statePill(live)}${pill(plural(students, 'student'))}${listed ? `<a class="am-pill is-info" href="/team/admin/degrees?department=${department.id}">${plural(listed, 'degree')}</a>` : `<a class="am-pill is-warn" href="/team/admin/degrees?department=${department.id}&add=1">No degrees listed</a>`}`,
            pick: department.id,
            actions: rowActions({ kind: 'department', base, id: department.id, active: department.active, canToggle: fill.canToggle, canDelete: fill.canDelete, name: department.name, edit: editButton('department-drawer', fill) })
        });
    });
    return {
        header: pageHeader({ title: 'Departments', intro: intro.departments, actions: addButton('department-add', 'Add department', ctx.autoAdd) }),
        content: `${toolbar({ placeholder: 'Search departments, faculties or universities', filters: [universityFilter(universities), statusFilter], noun: 'departments' })}
            ${listBlock({ rows, emptyHtml: 'No departments yet. <a href="/team/admin/faculties">Add a faculty</a> first, then its departments.', pageSize: 40, pick: { kind: 'department', base, noun: 'departments' } })}`,
        drawers: entityDrawer('department', 'Department', base) + addDrawer({
            id: 'department-add', title: 'Add department', subtitle: 'It will belong to the faculty you choose.', action: 'add-department', submit: 'Add department', base,
            fields: `<label>Faculty<select name="facultyId" required><option value="" selected disabled>Choose a faculty</option>${facultyOptions(faculties)}</select></label>
                <label>Department name<input name="name" maxlength="80" required placeholder="e.g. Software Engineering"></label>`
        })
    };
}

function degreesPage(ctx) {
    const { universities, departments, degreeRows, base } = ctx;
    if (degreeRows === null) {
        return { header: pageHeader({ title: 'Degrees', intro: intro.degrees }), content: '<p class="am-empty">The degree list could not be loaded just now. Reload the page to try again.</p>', drawers: '' };
    }
    const byId = new Map(departments.map(d => [String(d.id), d]));
    const withDegrees = new Set(degreeRows.map(row => String(row.department_id)));
    const rows = degreeRows.filter(row => byId.has(String(row.department_id))).map(row => {
        const department = byId.get(String(row.department_id));
        const detail = durationLabel(row.duration_years, row.semesters_per_year, row.term_label ?? undefined);
        const fill = {
            _title: row.name, _subtitle: `${department.university} › ${department.faculty} › ${department.name}`,
            id: String(row.id), departmentId: String(row.department_id), name: row.name, code: row.code || '',
            award: row.award_code || (row.award_name ? OTHER : ''), awardOther: row.award_code ? '' : row.award_name || '',
            studyMode: row.study_mode || '', durationYears: String(row.duration_years ?? 4), semestersPerYear: String(row.semesters_per_year || ''),
            ...termFill(row.term_label),
            field: row.field_code || (row.field_name ? OTHER : ''), fieldOther: row.field_code ? '' : row.field_name || '',
            previousNames: (row.previous_names || []).join('\n'), active: row.active ? 'false' : 'true',
            toggleLabel: row.active ? 'Turn off' : 'Turn on', stateText: row.active ? 'On: students of this department can pick it.' : 'Turned off: hidden from students. Degrees are never deleted.'
        };
        return listRow({
            title: row.name, sub: `${department.university} › ${department.faculty} › ${department.name}`, search: `${row.name} ${row.code || ''} ${department.university} ${department.faculty} ${department.name}`, off: !row.active,
            data: { status: row.active ? 'active' : 'inactive', university: department.university_id, department: row.department_id },
            pick: row.id,
            pills: `${row.active ? pill('On', 'is-ok') : pill('Turned off')}${pill(detail)}`,
            actions: rowActions({ kind: 'degree', base, id: row.id, active: row.active, name: row.name, edit: editButton('degree-drawer', fill) })
        });
    });
    const missing = departments.filter(d => isLive(d) && !withDegrees.has(String(d.id)));
    const deptWithDegrees = departments.filter(d => withDegrees.has(String(d.id)));
    const departmentFilter = {
        key: 'department', label: 'Department', all: 'All departments',
        options: deptWithDegrees.map(d => `<option value="${escapeHtml(String(d.id))}"${String(ctx.query?.department) === String(d.id) ? ' selected' : ''}>${escapeHtml(d.name)} · ${escapeHtml(d.faculty)}</option>`).join('')
    };
    const catalogueAttr = escapeHtml(JSON.stringify(catalogueForClient()));
    const editBody = `<form class="am-form" id="degree-drawer-form" method="POST" action="${escapeHtml(base)}" data-degree-detect="edit" data-degree-catalogue="${catalogueAttr}">
            <input type="hidden" name="action" value="update-degree-course"><input type="hidden" name="id" value=""><input type="hidden" name="departmentId" value="">
            <label>Course name<input name="name" minlength="2" maxlength="120" required></label>
            <label>Code (optional)<input name="code" maxlength="24"></label>
            <div class="am-form-grid">${degreeDetailFields('dg', null)}</div>
            <label>Former names<textarea name="previousNames" rows="2" maxlength="1200"></textarea><small>One per line. Students who typed an old name still match.</small></label>
        </form>
        <div class="am-form"><p class="am-section-title">Shown to students</p><p class="am-hint" data-fill-text="stateText"></p>
            <form method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="toggle-degree-course"><input type="hidden" name="id" value=""><input type="hidden" name="active" value="">
                <button class="admin-secondary-button" type="submit" data-fill-text="toggleLabel">Turn off</button></form></div>
        <div class="am-danger-zone"><h3>Delete this degree</h3><p>Only a degree that no student, representative or shared link uses can be deleted. Otherwise turn it off. This cannot be undone.</p>
            <form method="POST" action="${escapeHtml(base)}" data-confirm="Delete this degree permanently?"><input type="hidden" name="action" value="delete-degree-course"><input type="hidden" name="id" value="">
                <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Delete degree</span></button></form></div>`;
    const addBody = `<form class="am-form" id="degree-add-form" method="POST" action="${escapeHtml(base)}" data-degree-detect="add" data-degree-catalogue="${catalogueAttr}">
            <input type="hidden" name="action" value="add-degree-course">
            <label>Department<select name="departmentId" required><option value="" selected disabled>Choose a department</option>${departmentOptions(departments)}</select></label>
            <label>Course name (the boxes below are filled from it; leave it empty to build it from them)<input name="name" maxlength="120" placeholder="e.g. Bachelor of Technology (Honours) in Software Technology"></label>
            <p class="am-hint" data-degree-detect-note aria-live="polite" hidden></p>
            <label>Code (optional)<input name="code" maxlength="24"></label>
            <div class="am-form-grid">${degreeDetailFields('dga', null)}</div>
        </form>`;
    const loader = `<form method="POST" action="${escapeHtml(base)}" data-confirm="Add the starter degrees to the matching departments? Only missing degrees are added; nothing is changed or removed.">
            <input type="hidden" name="action" value="load-starter-degrees"><button class="admin-secondary-button" type="submit">${icon('database', 16)}<span>Load the starter list</span></button></form>`;
    return {
        header: pageHeader({ title: 'Degrees', intro: intro.degrees, actions: `${loader}${addButton('degree-add', 'Add degree', ctx.autoAdd)}` }),
        content: `${missing.length ? `<div class="am-notice is-warning"><h3>${plural(missing.length, 'department')} without a degree list</h3><p>Students there describe their own degree until you add one. <a href="/team/admin/degrees?add=1">Add a degree</a>.</p></div>` : ''}
            ${toolbar({ placeholder: 'Search degrees, departments or universities', filters: [universityFilter(universities), departmentFilter, statusFilter], noun: 'degrees' })}
            ${listBlock({ rows, emptyHtml: 'No degrees yet. Use <b>Add degree</b>, or <b>Load the starter list</b> to add the standard starter degrees.', pageSize: 40, pick: { kind: 'degree', base, noun: 'degrees' } })}`,
        drawers: '<script src="/js/degree-name-detect.js" defer></script><script src="/js/degree-plan-presets.js" defer></script>' + drawer({ id: 'degree-drawer', title: 'Degree', subtitle: 'Degree', body: editBody, wide: true, footer: '<button type="button" class="admin-secondary-button" data-drawer-close>Close</button><button class="admin-button" type="submit" form="degree-drawer-form">Save degree</button>' })
            + drawer({ id: 'degree-add', title: 'Add degree', subtitle: 'Standard years and semesters are filled in for you; change them only if this degree differs.', body: addBody, wide: true, footer: '<button type="button" class="admin-secondary-button" data-drawer-close>Cancel</button><button class="admin-button" type="submit" form="degree-add-form">Add degree</button>' })
    };
}

function requestsPage(ctx) {
    const { pendingRequests, base } = ctx;
    const rows = pendingRequests.map(request => {
        const post = (decision, label, cls, confirm) => `<form method="POST" action="${escapeHtml(base)}" data-confirm="${escapeHtml(confirm)}">
            <input type="hidden" name="action" value="review-organization-request"><input type="hidden" name="id" value="${escapeHtml(String(request.id))}"><input type="hidden" name="decision" value="${decision}">
            <button class="${cls}" type="submit">${label}</button></form>`;
        return listRow({
            title: request.university_name, sub: `${request.faculty_name} › ${request.department_name} · first sent by ${request.submitted_by}`,
            search: `${request.university_name} ${request.faculty_name} ${request.department_name} ${request.submitted_by}`,
            pills: pill(plural(num(request.student_count), 'student account'), 'is-warn'),
            actions: post('approve', 'Approve &amp; match', 'admin-button', 'Verify these campus details and add or reuse the matching university, faculty and department?')
                + post('reject', 'Reject', 'admin-secondary-button', 'Reject this request? The student can correct it and send it again.')
        });
    });
    return {
        header: pageHeader({ title: 'Campus requests', intro: intro.requests }),
        content: `<p class="am-hint">Approving reuses what already exists and adds only what is missing. The student accounts are linked to the approved options automatically.</p>
            ${rows.length ? toolbar({ placeholder: 'Search requests', noun: 'requests' }) : ''}
            ${listBlock({ rows, emptyHtml: 'No campus requests are waiting. You are all caught up.' })}`,
        drawers: ''
    };
}

export function categoryIconPicker() {
    return `<fieldset class="category-icon-picker" data-category-picker><legend>Category icon</legend>
        <label>Icon source<select name="icon_type"><option value="library">Icon library</option><option value="url">HTTPS image</option><option value="symbol">Symbol / emoji</option></select></label>
        <label>Icon value<input name="icon_value" value="folder" maxlength="1024" required autocomplete="off"></label>
        <div data-icon-library><label>Search icons<input type="search" data-icon-search placeholder="Search icons"></label>
        <div class="category-icon-library">${Object.values(CATEGORY_ICON_REGISTRY).map(item => `<button type="button" data-icon-key="${escapeHtml(item.key)}" data-icon-tags="${escapeHtml(item.tags.join(' '))}" aria-pressed="false" title="${escapeHtml(item.label)}">${renderCategoryIcon({icon_type:'library',icon_value:item.key},{size:22})}<span>${escapeHtml(item.label)}</span></button>`).join('')}</div></div>
        <div class="category-icon-preview"><span data-icon-preview></span><span>Student sidebar preview</span></div>
        <p data-icon-error role="status" class="am-hint"></p></fieldset>`;
}

function categoriesPage(ctx) {
    const { categories, base } = ctx;
    const rows = categories.map(category => {
        const links = Number(category.link_count) || 0;
        const canDelete = links === 0;
        const fill = {
            _title: category.label, _subtitle: category.system_category ? 'Built-in category' : 'Custom category', slug: category.slug, label: category.label, ...normalizeCategoryIconInput(category),
            semesterWise: category.semester_wise !== false ? 'true' : 'false',
            active: category.active ? 'false' : 'true', toggleLabel: category.active ? 'Hide from students' : 'Show to students',
            stateText: category.active ? 'Shown to students under the Learning Library.' : 'Hidden from students. Nothing is deleted; show it again at any time.',
            canDelete, inUse: !canDelete, inUseText: `${plural(links, 'link')} use this category, so it cannot be deleted. Hide it, or move or delete those links first.`
        };
        return listRow({
            title: category.label, titleIcon: renderCategoryIcon(category, { size: 20 }), search: category.label, off: !category.active, data: { status: category.active ? 'active' : 'inactive' },
            pick: category.slug, handle: category.slug,
            pills: `${category.system_category ? pill('Built-in', 'is-info') : pill('Custom')}${category.semester_wise === false ? pill('Whole programme / year') : ''}${category.active ? pill('Visible', 'is-ok') : pill('Hidden')}${links ? pill(plural(links, 'link')) : ''}`,
            actions: rowActions({ kind: 'category', base, id: category.slug, active: category.active, canDelete, name: category.label, edit: editButton('category-drawer', fill) })
        });
    });
    const editBody = `<form class="am-form" id="category-drawer-form" method="POST" action="${escapeHtml(base)}">
            <input type="hidden" name="action" value="update-resource-category"><input type="hidden" name="slug" value="">
            <label>Category name<input name="label" maxlength="80" required data-autofocus></label>
            ${categoryIconPicker()}
            <label>Organised by<select name="semesterWise"><option value="true">Semester-wise (Common, Pre-academic, Sem 1–16)</option><option value="false">Whole programme / year (not split by semester)</option></select></label></form>
        <div class="am-form"><p class="am-section-title">Shown to students</p><p class="am-hint" data-fill-text="stateText"></p>
            <form method="POST" action="${escapeHtml(base)}"><input type="hidden" name="action" value="toggle-resource-category"><input type="hidden" name="slug" value=""><input type="hidden" name="active" value="">
                <button class="admin-secondary-button" type="submit" data-fill-text="toggleLabel">Hide</button></form></div>
        <div class="am-danger-zone" data-fill-show="canDelete" hidden><h3>Delete this category</h3><p>No link uses it, so it can be deleted. It goes to the Recycle bin for 30 days.</p>
            <form method="POST" action="${escapeHtml(base)}" data-confirm="Delete this category? You can restore it from the Recycle bin for 30 days."><input type="hidden" name="action" value="delete-resource-category"><input type="hidden" name="slug" value="">
                <button class="admin-danger-button" type="submit">${icon('trash', 15)}<span>Delete category</span></button></form></div>
        <div class="am-form" data-fill-show="inUse" hidden><p class="am-section-title">Delete</p><p class="am-hint" data-fill-text="inUseText"></p></div>`;
    return {
        header: pageHeader({ title: 'Document categories', intro: 'Groups such as Student Handbooks, Academic Notices or Forms. They appear under Learning Library for students, in the order shown here.', actions: addButton('category-add', 'Add category', ctx.autoAdd) }),
        content: `<p class="am-hint">Every category can be hidden or shown. A category that no link uses can also be deleted. <strong>Drag the dots at the start of a row</strong> (or focus them and press the up and down arrow keys) to change the order students see.</p>
            <p class="am-reorder-status" data-reorder-status role="status" aria-live="polite"></p>
            ${listBlock({ rows, emptyHtml: 'No categories configured.', pick: { kind: 'category', base, noun: 'categories' }, reorder: base })}
            <link rel="stylesheet" href="/css/category-icons.css"><script src="/js/category-icons.js" defer></script><script src="/js/category-icon-picker.js" defer></script><script src="/js/admin-reorder.js" defer></script>`,
        drawers: drawer({ id: 'category-drawer', title: 'Category', subtitle: 'Category', body: editBody, footer: '<button type="button" class="admin-secondary-button" data-drawer-close>Close</button><button class="admin-button" type="submit" form="category-drawer-form">Save</button>' })
            + addDrawer({
                id: 'category-add', title: 'Add category', action: 'add-resource-category', submit: 'Add category', base,
                fields: `<label>Category name<input name="label" maxlength="80" required data-autofocus placeholder="e.g. Academic notices"></label>${categoryIconPicker()}<label>Organised by<select name="semesterWise"><option value="true">Semester-wise (Common, Pre-academic, Sem 1–16)</option><option value="false">Whole programme / year</option></select></label>`
            })
    };
}

const PAGES = { overview: overviewPage, universities: universitiesPage, faculties: facultiesPage, departments: departmentsPage, degrees: degreesPage, requests: requestsPage, categories: categoriesPage };

/** The full HTML page of one Organisation tab (or the Document categories page). `where` comes from settingsSectionOf. */
export function renderOrgPage(where, ctx) {
    const build = PAGES[where.id] || overviewPage;
    const page = build({ ...ctx, base: where.path });
    return `<!DOCTYPE html>
<html lang="en">
<head>
${adminHead(where.title)}
</head>
<body>
    ${adminTopbar(where.nav)}
    <main id="admin-main" tabindex="-1" class="admin-container admin-settings-container">
        ${page.header}
        ${where.area ? sectionTabs(where.area, where.id, { requests: ctx.pendingRequests.length }) : ''}
        ${flash(ctx.message, ctx.messageType)}
        ${page.content}
    </main>
    ${page.drawers}
</body>
</html>`;
}
