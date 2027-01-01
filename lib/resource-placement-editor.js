import { escapeHtml as e } from './html.js';

// An installation can enable placements before adding the optional teaching fields.
export async function teachingOptions(pool) {
    const result = await pool.query(`SELECT count(*)::int AS fields FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'portal_resource_placements'
        AND column_name IN ('lecturer_assignment_id', 'curriculum_label')`);
    if (result.rows[0]?.fields !== 2) return null;
    const { rows } = await pool.query(`SELECT a.id, a.department_id, a.degree_course_id, l.display_name,
        (a.active AND l.status = 'active') AS active FROM portal_lecturer_assignments a
        JOIN portal_lecturers l ON l.id = a.lecturer_id ORDER BY l.display_name, a.id`);
    return rows;
}

function line(row, names, teachers) {
    const key = row.department_id ? `${row.department_id}:${row.degree_course_id || ''}` : '';
    const teacher = teachers?.find(a => String(a.id) === String(row.lecturer_assignment_id));
    const assignment = teacher ? `<option selected value="${Number(teacher.id)}">${e(teacher.display_name)} · #${Number(teacher.id)}</option>` : '';
    return `<fieldset class="rs-card rs-place">
        <legend>${e(names.get(key) || key)}</legend><input type="hidden" name="target" value="${e(key)}">
        <label>Semester<input type="number" name="semester" required min="1" max="24" value="${e(row.semester)}"></label>
        <label>Year<input type="number" name="year" required min="1" max="8" value="${e(row.study_year)}"></label>
        <label>Subject<input name="subject" required maxlength="200" value="${e(row.subject_title)}"></label>
        <label>Module code<input name="code" maxlength="40" value="${e(row.module_code)}"></label>
        ${teachers ? `<label>Lecturer<select name="assignment"><option value="">Unassigned</option>${assignment}</select></label>
        <label>Curriculum<input name="curriculum" maxlength="80" value="${e(row.curriculum_label)}" placeholder="e.g. 2026 revision"></label>` : ''}
        <button type="button" data-remove class="admin-secondary-button">Remove</button></fieldset>`;
}

export function placementEditor(resource, targets, saved, revision, teachers, { inline = false, workspace = false } = {}) {
    const names = new Map(targets.map(([key, name, path]) => [key, `${name} · ${path} [${key}]`]));
    const formStart = workspace ? '<div data-placement-inline data-resource-studio-placement>'
        : `<form method="POST" action="${inline ? '#' : '/team/resource-studio/access'}" data-guard data-placement-form${inline ? ' data-placement-inline' : ''}>`;
    const formEnd = workspace ? '</div>' : '</form>';
    return `<section class="rs-section"><h2>Semester placements</h2>
        <p>Choose where this resource appears. Existing access stays in place. A degree’s own placement takes priority over its department.
        ${teachers ? 'Lecturer and curriculum describe the class. They do not give access.' : ''} Batch applies to the whole resource.</p>
        <div class="rs-actions" data-place-actions hidden>
        <button type="button" data-pick-places class="admin-secondary-button">＋ Choose degrees</button>
        <button type="button" data-pick-dept class="admin-secondary-button">＋ Entire department</button>
        <button type="button" data-pick-csv class="admin-secondary-button">Import placements</button>
        <span data-place-count role="status"></span></div>
        ${targets.some(([, , , row]) => row?.active) ? '' : '<p class="admin-alert" role="status">No active academic destinations are available for placements.</p>'}
        ${formStart}
        ${inline ? '' : `<input type="hidden" name="action" value="save-placements"><input type="hidden" name="resource" value="${Number(resource.id)}"><input type="hidden" name="revision" value="${e(revision)}">`}
        <div data-places data-subject="${e(resource.subject_title)}">${saved.map(row => line(row, names, teachers)).join('')}</div>
        <template data-place-template>${line({}, names, teachers)}</template>
        <template data-teachers>${(teachers || []).filter(a => a.active).map(a => `<option value="${Number(a.id)}" data-place="${Number(a.department_id)}:${a.degree_course_id ? Number(a.degree_course_id) : ''}">${e(a.display_name)} · #${Number(a.id)}</option>`).join('')}</template>
        <button type="${workspace ? 'button' : 'submit'}" class="admin-primary-button" data-review hidden>${inline ? 'Review placements' : 'Review changes'}</button>
        <noscript>Enable JavaScript to edit semester placements.</noscript>${formEnd}
        <dialog class="rs-place-panel" aria-labelledby="rs-pick-title"><header class="rs-hero">
        <h2 id="rs-pick-title">Choose degrees</h2><button data-dismiss class="admin-secondary-button" type="button" aria-label="Close">×</button></header>
        <div class="rs-place-body">
        <div data-pane="degrees"><p>Select matching degrees across universities. Each selection uses its own semester.</p>
        <label>Search academic structure<input type="search" data-course-filter placeholder="University, faculty, degree or ID"></label>
        <div data-course-scroll></div></div>
        <div data-pane="department" hidden><p>Applies to all students of this department, including future degrees.</p>
        <label>Find a department<input type="search" data-dept-search></label><select data-departments aria-label="Department"></select></div>
        <div data-pane="csv" hidden><p>Import up to 100 placements for this resource. Use the degree list for exact department and degree IDs. A blank degree grants access to the entire department.</p>
        <label>CSV file<input type="file" accept=".csv,text/csv" data-csv-file></label>
        <label>Or paste CSV<textarea data-csv rows="7" spellcheck="false">departmentId,degreeCourseId,year,semester,subject,code</textarea></label></div>
        <div data-pane="review" hidden><p>Saving replaces the extra placements listed for this resource. Original access stays in place.</p><ol data-review-list></ol></div>
        </div><footer><span role="status" data-place-message></span><button type="button" class="admin-primary-button" data-place-apply>Use selection</button></footer></dialog></section>`;
}
