// Student sign-up and profile rules, with no page markup: username, university index number, university email, telephone and
// birthday cleaning, the organization name for a "Not listed" request, the whole profile check (`validateStudentProfile`) and
// the "is the profile complete" test. Moved out of pages/account.jsx (the functions only got `export`). The degree course is
// asked only when the chosen department has two or more (the sign-up options carry just those courses).
// They read nothing but their arguments, so they can be tested without a page, a request or a database.

export const GENDER_OPTIONS = ['female', 'male', 'other', 'prefer_not_to_say'];

export function normalizeUsername(value) {
    if (typeof value !== 'string') return null;
    const username = value.trim().toLowerCase();
    return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null;
}

export function validateStudentProfile(body, organizationOptions) {
    const universityIndexNo = normalizeUniversityIndexNo(body?.universityIndexNo);
    const universitySelection = typeof body?.universityId === 'string' ? body.universityId : '';
    const facultySelection = typeof body?.facultyId === 'string' ? body.facultyId : '';
    const departmentSelection = typeof body?.departmentId === 'string' ? body.departmentId : '';
    const currentSemester = Number(body?.currentSemester);
    const gender = body?.gender;
    const dateOfBirth = body?.dateOfBirth;
    const telephone = normalizeTelephone(body?.telephone);
    const universityEmail = normalizeUniversityEmail(body?.universityEmail);

    if (!universityIndexNo) {
        return { error: 'Enter a valid university index number (letters, numbers, slash, or hyphen).' };
    }
    const university = organizationOptions.universities.find(item => String(item.id) === universitySelection);
    const faculty = organizationOptions.faculties.find(item =>
        String(item.id) === facultySelection && String(item.university_id) === universitySelection
    );
    const department = organizationOptions.departments.find(item =>
        String(item.id) === departmentSelection && faculty && String(item.faculty_id) === String(faculty.id)
    );
    const newUniversity = universitySelection === '__new__';
    const newFaculty = facultySelection === '__new__';
    const newDepartment = departmentSelection === '__new__';

    if ((!newUniversity && !university)
        || (!newFaculty && !faculty)
        || (!newDepartment && !department)
        || (newUniversity && (!newFaculty || !newDepartment))
        || (newFaculty && !newDepartment)) {
        return { error: 'Choose a campus, faculty, and department from the lists, or choose “Not listed” to request a new option.' };
    }
    const universityName = newUniversity
        ? normalizeOrganizationRequestName(body?.universityName)
        : university.name;
    const facultyName = newFaculty
        ? normalizeOrganizationRequestName(body?.facultyName)
        : faculty.name;
    const departmentName = newDepartment
        ? normalizeOrganizationRequestName(body?.departmentName)
        : department.name;
    if (!universityName || !facultyName || !departmentName) {
        return { error: 'Enter valid campus, faculty, and department names for the new option.' };
    }
    // A department with two or more degree courses asks which one the student follows; any other department asks nothing.
    // The sign-up options list only the courses of such departments, so "no course listed" means "nothing to ask".
    let degreeCourseId = null;
    if (!newDepartment) {
        const courses = (organizationOptions.degreeCourses || []).filter(item => String(item.department_id) === String(department.id));
        if (courses.length > 0) {
            const chosen = courses.find(item => String(item.id) === (typeof body?.degreeCourseId === 'string' ? body.degreeCourseId : ''));
            if (!chosen) return { error: 'Choose your degree course.' };
            degreeCourseId = chosen.id;
        }
    }
    if (!Number.isInteger(currentSemester) || currentSemester < 1 || currentSemester > 8) {
        return { error: 'Choose your current semester.' };
    }
    if (!GENDER_OPTIONS.includes(gender)) {
        return { error: 'Choose a gender option or select “Prefer not to say”.' };
    }
    if (!isValidBirthDate(dateOfBirth)) {
        return { error: 'Enter a valid birthday that is not in the future.' };
    }
    if (body?.telephone && !telephone) {
        return { error: 'Enter a valid telephone number, or leave that optional field blank.' };
    }
    if (!universityEmail) {
        return { error: 'Enter a valid email address. It is required and is used for verification and password recovery.' };
    }
    if (body?.termsAccepted !== 'yes') {
        return { error: 'Please agree to the Terms and Conditions and confirm that you have read the Privacy Notice.' };
    }

    return {
        profile: {
            universityIndexNo,
            universityId: newUniversity ? null : university.id,
            universityName,
            facultyName,
            departmentName,
            department: departmentName,
            faculty: facultyName,
            departmentId: newDepartment ? null : department.id,
            degreeCourseId,
            currentSemester,
            gender,
            dateOfBirth,
            telephone,
            universityEmail
        }
    };
}

export function normalizeOrganizationRequestName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length >= 2 && name.length <= 100 && !/[\r\n<>]/.test(name) ? name : null;
}

export function isStudentProfileComplete(profile) {
    return Boolean(
        profile?.university_index_no
        && profile.department
        && profile.university_id
        && profile.faculty
        && profile.department_id
        && profile.current_semester
        && profile.gender
        && profile.date_of_birth
        && profile.university_email
        && profile.terms_accepted_at
    );
}

export function normalizeUniversityIndexNo(value) {
    if (typeof value !== 'string') return null;
    const indexNo = value.trim().toUpperCase();
    return /^[A-Z0-9][A-Z0-9/-]{2,31}$/.test(indexNo) ? indexNo : null;
}

export function normalizeUniversityEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function normalizeTelephone(value) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return null;
    const telephone = value.trim();
    if (!telephone) return '';
    return /^[+0-9() .-]{7,24}$/.test(telephone)
        && (telephone.match(/[0-9]/g) || []).length >= 7
        ? telephone
        : null;
}

export function isValidBirthDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === value
        && value <= new Date().toISOString().slice(0, 10);
}
