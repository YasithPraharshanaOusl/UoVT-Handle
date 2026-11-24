// A student asks to change the department while the admin's switch says "Approve required" (N-07). Pure helpers, no database.
// The request keeps only the organisation part of the validated profile (`changeOf`); when an admin approves it, that part is put
// onto the student's stored profile (`mergeDepartmentChange`) and saved with the normal profile update, so every rule of the
// profile (active department, degree course of that department, "Not listed" requests) still applies.

/** The organisation part (and the semester that belongs to it) of a validated profile (lib/student-profile.js validateStudentProfile). */
export function changeOf(profile = {}) {
    return {
        universityId: profile.universityId ?? null, universityName: profile.universityName ?? '', facultyName: profile.facultyName ?? '',
        departmentName: profile.departmentName ?? '', department: profile.department ?? profile.departmentName ?? '', faculty: profile.faculty ?? profile.facultyName ?? '',
        departmentId: profile.departmentId ?? null, degreeCourseId: profile.degreeCourseId ?? null, degreeCustom: profile.degreeCustom ?? null,
        currentSemester: profile.currentSemester ?? null
    };
}

/** "Faculty › Department" (with the university first when it is not the one given). */
export function placeLabel({ university = '', faculty = '', department = '' } = {}, homeUniversity = '') {
    const parts = [university && university !== homeUniversity ? university : '', faculty, department].map(part => String(part || '').trim()).filter(Boolean);
    return parts.join(' › ').slice(0, 300);
}

/** The student's stored row (getStudentProfile) as the label of where they are now. */
export function currentLabel(row = {}) {
    return placeLabel({ university: row.university_name || row.university, faculty: row.faculty, department: row.department });
}

/** The label of the place a request asks for. */
export function requestedLabel(change = {}) {
    return placeLabel({ university: change.universityName, faculty: change.facultyName, department: change.departmentName });
}

/** The full profile to save when a request is approved: the stored personal details with the requested organisation part on top. */
export function mergeDepartmentChange(row, change) {
    return {
        universityIndexNo: row.university_index_no, gender: row.gender, dateOfBirth: row.date_of_birth, telephone: row.telephone || '',
        universityEmail: row.university_email, termsAcceptedAt: row.terms_accepted_at, termsVersion: row.terms_version,
        // displayName, campusRegisteredOn and recoveryEmail stay undefined: the update leaves them as they are.
        ...changeOf(change)
    };
}

/** What a student reads on Profile & settings about their latest request: { kind, text } or null. */
export function studentNotice(request) {
    if (!request) return null;
    if (request.status === 'pending') return { kind: 'pending', text: `Your request to move to ${request.to_label} is waiting for an administrator to approve it. Nothing changes until then.` };
    if (request.status === 'approved') return { kind: 'approved', text: `An administrator approved your move to ${request.to_label}. Your profile now shows it.` };
    if (request.status === 'declined') return { kind: 'declined', text: `An administrator did not approve your move to ${request.to_label}. Your profile stays as it was.` };
    return null;
}
