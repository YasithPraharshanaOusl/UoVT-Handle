// Admin screen pieces for degree courses under a department (DEG-04): the three form actions and the block drawn under each department.
// The rules live in lib/degree-course-store.js; this file only reads the form, calls the store and writes plain sentences.
//
// Relations (one model, from the top): a university has one or more faculties, a faculty has one or more departments, and a department
// has one or more degree courses. A department with no course rows is ONE degree course (the department itself), so nothing has to
// be added for a department that offers one degree. Courses are never deleted, only turned off.
import { escapeHtml } from './html.js';
import { parseId, parseFlag, cleanString } from './api-validate.js';
import { termFromForm, termLabelFields, termLabelOf } from './term-structure.js';
import { isValidDurationYears, durationYearsOf, semestersFor } from './study-period.js';
import { cleanPreviousNames, formerlyLabel } from './degree-names.js';
import { planStarterLoad, seedDegreeOptions } from './starter-degree-seed.js';
import { AWARD_TYPES, STUDY_MODES, FIELD_OPTIONS, OTHER, MAX_DEGREE_YEARS, MAX_SEMESTERS_PER_YEAR, MAX_PLAN_SEMESTERS, readDegreeDetails, readPlanLength, degreeTitle, planLabel, DEFAULT_SEMESTERS_PER_YEAR } from './degree-catalogue.js';

export const DEGREE_COURSE_ACTIONS = Object.freeze(['add-degree-course', 'update-degree-course', 'toggle-degree-course', 'delete-degree-course', 'load-starter-degrees']);

const NAME_RULE = 'Enter a course name of 2 to 120 characters that no other course of this department uses.';

/** "4 years · 8 semesters", "5 years · 10 semesters". Empty or not valid = the default 4×2 plan. */
export function durationLabel(durationYears, semestersPerYear = DEFAULT_SEMESTERS_PER_YEAR, termLabel = 'Semester') {
    const years = durationYearsOf(durationYears) ?? 4;
    return `${years} year${years === 1 ? '' : 's'} · ${semestersFor(years, semestersPerYear).length} ${termLabel.toLowerCase()}s`;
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
    if (rows.length === 0) return 'No degree listed (students describe their own)';
    if (active.length === 0) return `No degree listed (students describe their own)${tail}`;
    return `${active.length} degree course${active.length === 1 ? '' : 's'}${tail}`;
}

/**
 * The "what is this degree" parts of the admin form: award, kind, years, semesters in a year and the name after "in".
 * { details: null } when the form carries none of them (the old three-field form still works), { details } when valid, { error } when not.
 */
export function detailsFromBody(body = {}) {
    const term = termFromForm(body.termLabel, body.termLabelCustom);
    if (!term) return { error: 'Type a short name for the study period, for example Phase (letters and numbers only).' };
    const read = readDetails(body);
    if (read.details && term !== 'Semester') read.details.termLabel = term;
    return read;
}

function readDetails(body) {
    const text = value => (typeof value === 'string' ? value.trim() : '');
    if (!text(body.award) && !text(body.studyMode) && !text(body.field)) {
        const years = text(body.durationYears);
        const terms = text(body.semestersPerYear);
        if (!years && !terms) return { details: null };
        const plan = readPlanLength(years || 4, terms || DEFAULT_SEMESTERS_PER_YEAR);
        if (!plan) return { error: `Choose how many years (1 to ${MAX_DEGREE_YEARS}) and how many terms in a year (1 to ${MAX_SEMESTERS_PER_YEAR}); the whole plan can have at most ${MAX_PLAN_SEMESTERS} periods.` };
        return { details: { awardCode: null, awardName: null, isced: null, studyMode: null, years: plan.years, semestersPerYear: plan.semestersPerYear, fieldName: null, fieldCode: null, title: '' } };
    }
    // Kind "Other" with no award and no name: the form opens the years and semesters boxes when the course name tells nothing
    // (Add degree, N-04). Only the length is kept; the course name stays the title.
    if (!text(body.award) && !text(body.field) && text(body.studyMode) === 'other') {
        const plan = readPlanLength(text(body.durationYears), text(body.semestersPerYear) || DEFAULT_SEMESTERS_PER_YEAR);
        if (!plan) return { error: `Choose how many years (1 to ${MAX_DEGREE_YEARS}) and how many semesters in a year (1 to ${MAX_SEMESTERS_PER_YEAR}); the whole plan can have at most ${MAX_PLAN_SEMESTERS} periods.` };
        return { details: { awardCode: null, awardName: null, isced: null, studyMode: 'other', years: plan.years, semestersPerYear: plan.semestersPerYear, fieldName: null, fieldCode: null, title: '' } };
    }
    return readDegreeDetails({
        award: text(body.award), awardOther: body.awardOther, studyMode: text(body.studyMode), years: text(body.durationYears),
        semestersPerYear: text(body.semestersPerYear), field: text(body.field), fieldOther: body.fieldOther,
        termLabel: body.termLabel, termLabelCustom: body.termLabelCustom
    });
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
            const read = detailsFromBody(body);
            if (read.error) return fail(read.error);
            const row = await store.addDegreeCourse(formDepartment, body.name, { code: cleanString(body.code, 80), durationYears: years, details: read.details });
            return row
                ? ok(`Degree course "${row.name}" added. Courses are never deleted; you can turn one off at any time.`)
                : fail(`${NAME_RULE} The department, its faculty and its university must be active.`);
        }
        if (action === 'update-degree-course') {
            const id = parseId(body.id);
            const years = parseYears(body.durationYears);
            if (id === null || years === undefined) return fail('Degree course details are invalid.');
            const read = detailsFromBody(body);
            if (read.error) return fail(read.error);
            const row = await store.updateDegreeCourse(id, {
                name: body.name, code: cleanString(body.code, 80), durationYears: years, details: read.details,
                previousNames: typeof body.previousNames === 'string' ? cleanPreviousNames(body.previousNames, body.name) : null
            });
            return row ? ok(`Degree course "${row.name}" saved.`, row.department_id) : fail(`This course was not saved. ${NAME_RULE}`);
        }
        if (action === 'load-starter-degrees') {
            const [departments, rows] = await Promise.all([store.getDepartments(), store.getAllDegreeCourseRows()]);
            const plan = planStarterLoad(departments, rows);
            let added = 0;
            for (const item of plan.toAdd) {
                const { name, options } = seedDegreeOptions(item.degree, AWARD_TYPES);
                if (await store.addDegreeCourse(item.departmentId, name, options)) added += 1;
            }
            const parts = [`Starter degree list: ${added} degree${added === 1 ? '' : 's'} added, ${plan.present} already there.`];
            if (plan.missingDepartments.length) parts.push(`No department with these names was found (add or rename them, then load again): ${plan.missingDepartments.join('; ')}.`);
            if (plan.skippedOff.length) parts.push(`Turned off, so skipped: ${plan.skippedOff.join('; ')}.`);
            return { message: parts.join(' '), messageType: plan.missingDepartments.length || plan.skippedOff.length ? 'error' : 'success', departmentId: null };
        }
        if (action === 'toggle-degree-course') {
            const id = parseId(body.id);
            const active = parseFlag(body.active);
            if (id === null || active === null) return fail('Degree course details are invalid.');
            return await store.setDegreeCourseActive(id, active)
                ? ok(active ? 'Degree course turned on.' : 'Degree course turned off. Nothing was deleted, and you can turn it on again.')
                : fail('This degree course was not found, or it is already in that state.');
        }
        if (action === 'delete-degree-course') {
            const id = parseId(body.id);
            if (id === null) return fail('Degree course details are invalid.');
            return await store.deleteDegreeCourse(id)
                ? ok('Degree course deleted.')
                : fail('This degree course cannot be deleted because students, representatives or shared links use it. Turn it off instead.');
        }
    } catch (error) {
        console.error('Degree course action failed:', error);
        return fail('The change could not be saved. No changes were made; please try again in a moment.');
    }
    return fail('Unknown degree course action.');
}

function yearOptions(selected) {
    const current = durationYearsOf(selected) ?? 4;
    const years = Array.from({ length: MAX_DEGREE_YEARS }, (_, index) => MAX_DEGREE_YEARS - index);
    return years.map(year => `<option value="${year}"${year === current ? ' selected' : ''}>${year} year${year === 1 ? '' : 's'}</option>`).join('');
}

function perYearOptions(selected) {
    const current = Number(selected) || DEFAULT_SEMESTERS_PER_YEAR;
    return Array.from({ length: MAX_SEMESTERS_PER_YEAR }, (_, index) => index + 1)
        .map(count => `<option value="${count}"${count === current ? ' selected' : ''}>${count} a year</option>`).join('');
}

function planPresetOptions(years, semestersPerYear) {
    const presets = [
        ['general', 3, 2, 'General (3 years × 2 terms)'],
        ['honours', 4, 2, 'Honours / Accord (4 years × 2 terms)'],
        ['medicine-5', 5, 2, 'Medicine (5 years × 2 terms)'],
        ['medicine-6', 6, 2, 'Medicine (6 years × 2 terms)']
    ];
    const chosen = presets.find(([, y, terms]) => y === Number(years) && terms === Number(semestersPerYear))?.[0] || 'custom';
    return presets.map(([value, y, terms, label]) => `<option value="${value}"${chosen === value ? ' selected' : ''}>${label}</option>`).concat(
        [`<option value="custom"${chosen === 'custom' ? ' selected' : ''}>Custom (up to 24 periods)</option>`]
    ).join('');
}

/** The five "what is this degree" controls (the same ones a student sees), filled from a course row when there is one. */
export function degreeDetailFields(prefix, row = null) {
    const awardValue = row?.award_code || (row?.award_name ? OTHER : '');
    const fieldValue = row?.field_code || (row?.field_name ? OTHER : '');
    const award = [`<option value=""${awardValue ? '' : ' selected'}>Not set</option>`]
        .concat(AWARD_TYPES.map(item => `<option value="${item.code}"${awardValue === item.code ? ' selected' : ''}>${escapeHtml(item.abbr)} — ${escapeHtml(item.name)}</option>`))
        .concat([`<option value="${OTHER}"${awardValue === OTHER ? ' selected' : ''}>Other (type it)</option>`]).join('');
    const mode = [`<option value=""${row?.study_mode ? '' : ' selected'}>Not set</option>`]
        .concat(STUDY_MODES.map(item => `<option value="${item.code}"${row?.study_mode === item.code ? ' selected' : ''}>${escapeHtml(item.label)}</option>`)).join('');
    const field = [`<option value=""${fieldValue ? '' : ' selected'}>Not set</option>`]
        .concat(FIELD_OPTIONS.map(item => `<option value="${item.code}"${fieldValue === item.code ? ' selected' : ''}>${escapeHtml(item.name)} (${item.code})</option>`))
        .concat([`<option value="${OTHER}"${fieldValue === OTHER ? ' selected' : ''}>Other (type it)</option>`]).join('');
    return `<label for="${prefix}a">Degree award<select id="${prefix}a" name="award">${award}</select></label>
            <label for="${prefix}ao">Award, if Other<input id="${prefix}ao" name="awardOther" maxlength="100" value="${escapeHtml(row?.award_code ? '' : row?.award_name || '')}" placeholder="e.g. Bachelor of Technology"></label>
            <label for="${prefix}m">Kind of degree<select id="${prefix}m" name="studyMode">${mode}</select></label>
            <label for="${prefix}preset" class="admin-degree-wide">Study plan preset<select id="${prefix}preset" data-degree-plan-preset>${planPresetOptions(row?.duration_years ?? 4, row?.semesters_per_year ?? DEFAULT_SEMESTERS_PER_YEAR)}</select></label>
            <label for="${prefix}y" data-degree-length>Years<select id="${prefix}y" name="durationYears">${yearOptions(row?.duration_years)}</select></label>
            ${termLabelFields(row?.term_label ?? row?.termLabel, { escape: escapeHtml, prefix })}
            <label for="${prefix}s" data-degree-length>Periods per year<select id="${prefix}s" name="semestersPerYear">${perYearOptions(row?.semesters_per_year)}</select></label>
            <label for="${prefix}f">Degree name (the part after “in”)<select id="${prefix}f" name="field">${field}</select></label>
            <label for="${prefix}fo">Name, if Other<input id="${prefix}fo" name="fieldOther" maxlength="100" value="${escapeHtml(row?.field_code ? '' : row?.field_name || '')}" placeholder="e.g. Software Technology"></label>`;
}

function courseItem(row, department, action) {
    const hidden = `<input type="hidden" name="departmentId" value="${escapeHtml(String(department.id))}">`;
    const id = escapeHtml(String(row.id));
    const field = `dc${id}`;
    const summary = row.award_name
        ? `${degreeTitle({ awardName: row.award_name, studyMode: row.study_mode, fieldName: row.field_name })} · ${planLabel(row.duration_years ?? 4, row.semesters_per_year, termLabelOf(row.term_label ?? row.termLabel)) || durationLabel(row.duration_years)}${row.field_code ? ' · ISCED-F ' + row.field_code : ''}`
        : durationLabel(row.duration_years, row.semesters_per_year);
    return `<li class="admin-degree-item${row.active ? '' : ' is-off'}">
        <p class="admin-degree-note">${escapeHtml(summary)}${formerlyLabel(row.previous_names) ? ' · ' + escapeHtml(formerlyLabel(row.previous_names)) : ''}</p>
        <form method="POST" action="${action}" class="admin-degree-edit">
            <input type="hidden" name="action" value="update-degree-course"><input type="hidden" name="id" value="${id}">${hidden}
            <label for="${field}n">Course name<input id="${field}n" name="name" minlength="2" maxlength="120" value="${escapeHtml(row.name)}" required></label>
            <label for="${field}c">Code (optional)<input id="${field}c" name="code" maxlength="24" value="${escapeHtml(row.code || '')}"></label>
            ${degreeDetailFields(field, row)}
            <label for="${field}p" class="admin-degree-wide">Former names<textarea id="${field}p" name="previousNames" rows="2" maxlength="1200">${escapeHtml((row.previous_names || []).join('\n'))}</textarea><small class="admin-degree-note">One per line. The old name is added by itself when you rename the course.</small></label>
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
        ? '<p class="admin-degree-note">Only one degree is on, so students of this department get it chosen for them. Add the others this department offers.</p>'
        : '';
    const addTitle = rows.length === 0 ? 'Add degree courses' : 'Add another degree course';
    const addHelp = rows.length === 0
        ? 'Add every degree this department offers. A student picks theirs from this list (one degree is chosen for them), and if the list is empty or theirs is missing they describe it themselves. A 3-year General and a 4-year Honours degree of the same programme can be two courses.'
        : 'Courses are never deleted. Turn one off when it is not offered any more.';
    const addForm = usable
        ? `<details class="admin-degree-add"><summary>${addTitle}</summary>
            <p class="admin-degree-note">${addHelp}</p>
            <form method="POST" action="${action}" class="admin-degree-edit">
                <input type="hidden" name="action" value="add-degree-course"><input type="hidden" name="departmentId" value="${id}">
                <label for="dca${id}n">Course name (leave empty to use the full name)<input id="dca${id}n" name="name" maxlength="120" placeholder="e.g. Media Art Production Technology (Honours)"></label>
                <label for="dca${id}c">Code (optional)<input id="dca${id}c" name="code" maxlength="24" placeholder="e.g. MAPT-H"></label>
                ${degreeDetailFields('dca' + id, null)}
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

/** The "Load the starter list" button for the top of the departments list. */
export function renderStarterLoader({ action = '/team/admin/settings' } = {}) {
    return `<form method="POST" action="${action}" class="admin-degree-edit admin-starter-load" onsubmit="return confirm('Add the starter degrees to the matching departments? Nothing is changed or removed; only missing degrees are added.')">
        <input type="hidden" name="action" value="load-starter-degrees">
        <p class="admin-degree-note">Adds the starter degrees (faculty, department, degree) to the departments with the same names. A degree that is already there, even under an older name, is not added again. Departments that are not found are listed, nothing is made up.</p>
        <button class="admin-secondary-button" type="submit">Load the starter list</button>
    </form>`;
}
