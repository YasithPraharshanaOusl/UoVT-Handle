// Form pieces shared by the student pages: the "Current semester" list (Pre-academic first, never COM) and the campus registration date.
import { PERIOD_PRE, LAST_SEMESTER, semesterCode } from './library-period.js';

/** <option> list for "Current semester". Pre-academic is marked data-keep so the degree script (organization-selector.js) leaves it in place. */
export function studentSemesterOptions(selected, last = LAST_SEMESTER, termLabel = 'Semester') {
    termLabel = String(termLabel).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const mark = value => (String(value) === String(selected) ? ' selected' : '');
    return `<option value="${PERIOD_PRE}" data-keep="1"${mark(PERIOD_PRE)}>Pre-academic (before ${termLabel} 1)</option>`
        + Array.from({ length: last }, (_, index) => {
            const semester = index + 1;
            const code = semesterCode(semester);
            return `<option value="${code}"${mark(code)}>${termLabel} ${semester}</option>`;
        }).join('');
}

/** The optional "Campus registration date" field; `value` is a YYYY-MM-DD text or ''. `escape` is the page's own HTML escaper. */
export function campusRegistrationField(value, escape) {
    return `<div class="form-group"><label for="campusRegisteredOn">Campus registration date <span class="optional-label">Optional</span></label>
                    <input type="date" id="campusRegisteredOn" name="campusRegisteredOn" max="${new Date().toISOString().slice(0, 10)}" value="${escape(String(value || ''))}" aria-describedby="campus-date-help">
                    <small id="campus-date-help" class="field-help">The day you registered at the campus. You can leave this blank.</small></div>`;
}
