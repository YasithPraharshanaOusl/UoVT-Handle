export default function SignupForm() {
    // Optional: the home university's e-mail domain (HOME_EMAIL_DOMAIN, e.g. university.edu). Used only for the suggestion under the e-mail box.
    const homeDomain = String(process.env.HOME_EMAIL_DOMAIN || '').trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
    // Username pattern: the hyphen is written outside the brackets on purpose. A hyphen at the end of [...] is rejected by the browser's strict
    // pattern mode (the console says "Pattern attribute value ... is not a valid regular expression"), and a backslash would be lost because
    // this markup is read twice (once here, once when the page file is built), so "\\-" would not survive either.
    return `
        <h2>Create account</h2>
        <p class="auth-intro">Create your student account to access learning resources. Your information stays private and is used only to run this student project.</p>
        <form action="/account/signup" method="POST">
            <div class="signup-grid">
                <h3 class="form-section-title">Your account</h3>
                <div class="form-group">
                    <label for="username">Username</label>
                    <input type="text" id="username" name="username" minlength="3" maxlength="32" pattern="(?:[A-Za-z0-9._]|-){3,32}" title="3 to 32 characters: letters, numbers, dot, underscore or hyphen" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="username-help" required>
                    <small id="username-help" class="field-help">You sign in with this. Letters, numbers, dot, underscore or hyphen.</small>
                </div>
                <div class="form-group">
                    <label for="universityIndexNo">University index number</label>
                    <input type="text" id="universityIndexNo" name="universityIndexNo" minlength="3" maxlength="32" placeholder="e.g. BST/20/B1/18" autocomplete="off" autocapitalize="characters" aria-describedby="index-help" required>
                    <small id="index-help" class="field-help">Exactly as printed on your student ID.</small>
                </div>
                <fieldset class="organization-selectors" data-organization-form>
                    <legend>Your campus</legend>
                    <div class="form-group">
                        <label for="universityId">University / campus</label>
                        <select id="universityId" name="universityId" required disabled>
                            <option value="">Loading campuses...</option>
                        </select>
                        <input id="universityName" name="universityName" maxlength="100" placeholder="Enter campus name" hidden disabled>
                    </div>
                    <div class="form-group">
                        <label for="facultyId">Faculty</label>
                        <select id="facultyId" name="facultyId" required disabled>
                            <option value="">Choose your campus first</option>
                        </select>
                        <input id="facultyName" name="facultyName" maxlength="100" placeholder="Enter faculty name" hidden disabled>
                    </div>
                    <div class="form-group">
                        <label for="departmentId">Department</label>
                        <select id="departmentId" name="departmentId" required disabled>
                            <option value="">Choose your faculty first</option>
                        </select>
                        <input id="departmentName" name="departmentName" maxlength="100" placeholder="Enter department name" hidden disabled>
                    </div>
                    <div class="degree-block" data-degree-block hidden>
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
                    </div>
                    <small data-organization-status aria-live="polite" hidden></small>
                </fieldset>
                <h3 class="form-section-title">Study details</h3>
                <div class="form-group">
                    <label for="currentSemester">Current semester</label>
                    <select id="currentSemester" name="currentSemester" required>
                        <option value="" selected disabled>Choose your semester</option>
                        <option value="9" data-keep="1">Pre-academic (before Semester 1)</option>
                        ${Array.from({ length: 16 }, (_, index) => {
                            const semester = index + 1;
                            return `<option value="${semester >= 9 ? semester + 1 : semester}">Semester ${semester}</option>`;
                        }).join('')}
                    </select>
                </div>
                <div class="form-group">
                    <label for="campusRegisteredOn">Campus registration date <span class="optional-label">Optional</span></label>
                    <input type="date" id="campusRegisteredOn" name="campusRegisteredOn" aria-describedby="campus-date-help">
                    <small id="campus-date-help" class="field-help">The day you registered at the campus. You can leave this blank.</small>
                </div>
                <div class="form-group">
                    <label for="gender">Gender</label>
                    <select id="gender" name="gender" required>
                        <option value="" selected disabled>Choose an option</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="other">Other</option>
                        <option value="prefer_not_to_say">Prefer not to say</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="dateOfBirth">Date of birth</label>
                    <input type="date" id="dateOfBirth" name="dateOfBirth" max="${new Date().toISOString().slice(0, 10)}" autocomplete="bday" required>
                </div>
                <div class="form-group">
                    <label for="telephone">Telephone <span class="optional-label">Optional</span></label>
                    <input type="tel" id="telephone" name="telephone" maxlength="24" placeholder="+94 7X XXX XXXX" autocomplete="tel">
                </div>
                <h3 class="form-section-title">Sign-in details</h3>
                <div class="form-group form-group-wide">
                    <label for="universityEmail">University e-mail address</label>
                    <input type="email" id="universityEmail" name="universityEmail" maxlength="254" placeholder="name@university.ac.lk" autocomplete="email" aria-describedby="email-help" required>
                    <small id="email-help" class="field-help" data-email-help>Please enter your correct university e-mail address.</small>
                    <p class="email-suggest" data-email-suggest data-domain="${homeDomain}" role="status" aria-live="polite" hidden>Suggested: <button type="button" class="email-suggest-use" data-email-suggest-use></button></p>
                </div>
                <div class="form-group form-group-wide">
                    <label for="recoveryEmail">Recovery e-mail (personal)</label>
                    <input type="email" id="recoveryEmail" name="recoveryEmail" maxlength="254" placeholder="you@gmail.com" autocomplete="off" aria-describedby="recovery-help" required>
                    <p class="recovery-notice" id="recovery-help" role="note"><strong>Please enter a personal e-mail that you check often</strong> (for example Gmail). It must be different from your university e-mail. If you forget your password, the reset link is sent here, so you can still get back in if you lose access to your university mailbox.</p>
                </div>
                <div class="form-group">
                    <label for="password">Password</label>
                    <div class="password-field">
                        <input type="password" id="password" name="password" minlength="8" maxlength="128" autocomplete="new-password" aria-describedby="password-help" required>
                        <button type="button" class="password-toggle" data-password-toggle aria-controls="password" aria-label="Show password" aria-pressed="false">Show</button>
                    </div>
                    <small id="password-help" class="field-help">At least 8 characters.</small>
                </div>
                <div class="form-group">
                    <label for="passwordConfirm">Confirm password</label>
                    <div class="password-field">
                        <input type="password" id="passwordConfirm" name="passwordConfirm" minlength="8" maxlength="128" autocomplete="new-password" aria-describedby="password-match" required>
                        <button type="button" class="password-toggle" data-password-toggle aria-controls="passwordConfirm" aria-label="Show confirm password" aria-pressed="false">Show</button>
                    </div>
                    <small id="password-match" class="field-help" data-password-match aria-live="polite">Type it again to be sure.</small>
                </div>
            </div>
            <label class="terms-consent">
                <input type="checkbox" name="termsAccepted" value="yes" required>
                <span>I agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</a> and confirm that I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Notice</a>.</span>
            </label>
            <button type="submit">Create student account</button>
        </form>
        <p class="auth-switch">Already have an account? <a href="/account/login">Log in</a></p>
        <script src="/js/organization-selector.js" defer></script>
        <script src="/js/auth-form.js" defer></script>
        <script src="/js/signup-email-hint.js" defer></script>
    `;
}
