// The "Degree course" question of the profile-completion page and the student settings page (the sign-up component carries the
// same markup inline, because a component cannot import). It stays hidden (and is not sent) until the department chosen above has two or more active degree courses;
// pages/js/organization-selector.js fills and shows it from /api/organization-options.
export function degreeCourseField() {
    return `<div class="form-group" data-degree-course-group hidden>
                        <label for="degreeCourseId">Degree course</label>
                        <select id="degreeCourseId" name="degreeCourseId" disabled aria-describedby="degreeCourse-help"><option value="">Choose your degree course</option></select>
                        <small id="degreeCourse-help" class="field-help">Your department has more than one degree course. Choose yours, so you see the right materials.</small>
                    </div>`;
}
