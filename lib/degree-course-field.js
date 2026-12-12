// The "Degree" part of the sign-up page, the profile-completion page and the student settings page (the sign-up component carries
// the same markup inline, because a component cannot import; tests/degree-details.test.js keeps the two the same).
//
// pages/js/organization-selector.js fills and shows it from /api/organization-options, in this order:
//   1. the department has ONE degree -> it is chosen (shown, nothing to do); SEVERAL -> a list, with "My degree is not listed";
//   2. no degree listed, or "not listed" chosen -> the student describes the degree in three steps (lib/degree-catalogue.js):
//      1. the award (B.Tech, B.Eng, B.Ed, B.Sc ... or Other),
//      2. the kind: Honours and General have a standard length that is only SHOWN (no years to choose); only "Other" shows the Years
//         and "Terms per year" menus,
//      3. the name after "in": a menu of the names this department's students already use (from the database), the standard list, and
//         "Other" with a text box; a typed name is saved with the student and shows in the menu for the next student.
// Until the department is chosen, the whole block is hidden and nothing in it is sent.
export function degreeCourseField() {
    return `<div class="degree-block" data-degree-block hidden>
                        <div class="form-group" data-degree-course-group hidden>
                            <label for="degreeCourseId">Your degree</label>
                            <select id="degreeCourseId" name="degreeCourseId" disabled aria-describedby="degreeCourse-help"><option value="">Choose your degree</option></select>
                            <small id="degreeCourse-help" class="field-help" data-degree-course-help>Choose your degree, so you see the right materials.</small>
                        </div>
                        <div class="degree-custom" data-degree-custom-group hidden>
                            <p class="field-help degree-intro" data-degree-custom-intro>Tell us about your degree in three quick steps.</p>
                            <div class="form-group">
                                <label for="degreeAward">1. Degree award</label>
                                <select id="degreeAward" name="degreeAward" disabled><option value="">Choose your award (B.Tech, B.Eng, B.Ed, B.Sc ...)</option></select>
                                <input id="degreeAwardOther" name="degreeAwardOther" maxlength="100" placeholder="Type your award, e.g. Bachelor of Technology" autocomplete="off" hidden disabled>
                                <small class="field-error" data-error-for="degreeAwardOther" role="alert" hidden></small>
                            </div>
                            <div class="form-group">
                                <label for="degreeMode">2. Kind of degree</label>
                                <select id="degreeMode" name="degreeMode" disabled aria-describedby="degreeLength"><option value="">Honours, General or Other</option></select>
                                <p id="degreeLength" class="degree-length" data-degree-length aria-live="polite" hidden></p>
                            </div>
                            <div class="form-group">
                                <label for="degreeTerm">Academic period type</label>
                                <select id="degreeTerm" name="degreeTermLabel" disabled><option value="Semester" data-per-year="2">Semester</option><option value="Trimester" data-per-year="3">Trimester</option><option value="Quarter" data-per-year="4">Quarter</option><option value="Term" data-per-year="3">Term</option><option value="Year" data-per-year="1">Year / Level</option><option value="Session" data-per-year="2">Session</option><option value="Block" data-per-year="4">Block / Module</option><option value="__custom__" data-per-year="2">Custom...</option></select>
                                <input id="degreeTermCustom" name="degreeTermCustom" maxlength="30" placeholder="Phase, Stage, Cycle" aria-label="Custom period name" autocomplete="off" hidden disabled>
                            </div>
                            <div class="degree-plan" data-degree-plan hidden>
                                <div class="form-group">
                                    <label for="degreeYears">Program years</label>
                                    <select id="degreeYears" name="degreeYears" disabled></select>
                                </div>
                                <div class="form-group">
                                    <label for="degreeSemesters">Periods per year</label>
                                    <select id="degreeSemesters" name="degreeSemesters" disabled></select>
                                </div>
                                <small class="field-help degree-plan-note">Choose 1–6 years and 1–6 periods a year, up to 24 periods in total.</small>
                            </div>
                            <div class="form-group">
                                <label for="degreeField">3. Name of your degree (the part after “in”)</label>
                                <select id="degreeField" name="degreeField" disabled aria-describedby="degreeField-help"><option value="">Choose the name of your degree</option></select>
                                <input id="degreeFieldOther" name="degreeFieldOther" maxlength="100" placeholder="Type the name, e.g. Food Processing" autocomplete="off" hidden disabled>
                                <small class="field-error" data-error-for="degreeFieldOther" role="alert" hidden></small>
                                <small id="degreeField-help" class="field-help" data-degree-field-help>Names your department's students already use come first. Not there? Choose “Other” and type it, and it is added for the next student.</small>
                            </div>
                            <p class="degree-preview" data-degree-preview aria-live="polite" hidden></p>
                        </div>
                        <p class="field-help" data-library-preview aria-live="polite" hidden></p>
                    </div>`;
}
