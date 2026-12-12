// Student sign-up and profile rules, with no page markup: username, university index number, university email, telephone and
// birthday cleaning, the organization name for a "Not listed" request, the whole profile check (`validateStudentProfile`) and
// the "is the profile complete" test. Moved out of pages/account.jsx (the functions only got `export`). The degree is chosen from the
// department's list, or described by the student when there is none (lib/degree-catalogue.js).
// They read nothing but their arguments, so they can be tested without a page, a request or a database.

import { PERIOD_PRE, readStudentPeriod, semesterNumber } from './library-period.js';
import { readRecoveryEmail } from './recovery-email.js';
import { readDegreeDetails, readPlanLength, OTHER, MAX_PLAN_SEMESTERS, DEFAULT_SEMESTERS_PER_YEAR } from './degree-catalogue.js';

export const GENDER_OPTIONS = ['female', 'male', 'other', 'prefer_not_to_say'];

/** The degree parts of a form, as readDegreeDetails wants them (the field names are the ones the sign-up page sends). */
export function degreeInputOf(body) {
    const text = value => (typeof value === 'string' ? value : '');
    return {
        award: text(body?.degreeAward), awardOther: text(body?.degreeAwardOther), studyMode: text(body?.degreeMode),
        years: text(body?.degreeYears), semestersPerYear: text(body?.degreeSemesters),
        field: text(body?.degreeField), fieldOther: text(body?.degreeFieldOther), termLabel: text(body?.degreeTermLabel), termLabelCustom: text(body?.degreeTermCustom)
    };
}

/** How many semesters a course of the sign-up options has (years x terms a year, at most 16), 16 when it does not say. */
export function semestersOfOption(course) {
    const plan = readPlanLength(Number(course?.duration_years) || 4, course?.semesters_per_year ?? DEFAULT_SEMESTERS_PER_YEAR);
    return plan ? plan.semesters : MAX_PLAN_SEMESTERS;
}

export function normalizeUsername(value) {
    if (typeof value !== 'string') return null;
    const username = value.trim().toLowerCase();
    return /^[a-z0-9._-]{3,32}$/.test(username) ? username : null;
}

export function validateStudentProfile(body, organizationOptions, { requireRecovery = false } = {}) {
    const universityIndexNo = normalizeUniversityIndexNo(body?.universityIndexNo);
    const universitySelection = typeof body?.universityId === 'string' ? body.universityId : '';
    const facultySelection = typeof body?.facultyId === 'string' ? body.facultyId : '';
    const departmentSelection = typeof body?.departmentId === 'string' ? body.departmentId : '';
    const currentSemester = readStudentPeriod(String(body?.currentSemester ?? '')); // stored code 1-8, 10-17, or 9 = Pre-academic (never COM)
    const campusRegisteredOn = typeof body?.campusRegisteredOn === 'string' && body.campusRegisteredOn.trim() ? body.campusRegisteredOn.trim() : null;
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
    // The degree. A department that lists degree courses shows them: ONE course is chosen for the student, several are a list, and
    // "my degree is not listed" lets the student describe it. A department with no list (or one still waiting for approval) asks
    // the student to describe the degree: award, Honours / General, years, semesters a year, and the name after "in".
    let degreeCourseId = null;
    let degreeCustom = null;
    let maxSemester = MAX_PLAN_SEMESTERS;
    const courses = !newDepartment
        ? (organizationOptions.degreeCourses || []).filter(item => String(item.department_id) === String(department.id)) : [];
    const chosenValue = typeof body?.degreeCourseId === 'string' ? body.degreeCourseId : '';
    if (courses.length > 0 && chosenValue !== OTHER) {
        const chosen = chosenValue === '' && courses.length === 1 ? courses[0] : courses.find(item => String(item.id) === chosenValue);
        if (!chosen) return { error: 'Choose your degree from the list, or choose “My degree is not listed” and describe it.' };
        degreeCourseId = chosen.id;
        maxSemester = semestersOfOption(chosen);
    } else {
        // The names the department's courses use, and the names earlier students of the department typed (both are in the sign-up options).
        const typedNames = (organizationOptions.degreeFieldNames || [])
            .filter(item => !newDepartment && String(item.department_id) === String(department.id)).map(item => item.name);
        const knownFields = [...courses.map(item => item.field_name).filter(Boolean), ...typedNames];
        const read = readDegreeDetails(degreeInputOf(body), { knownFields });
        if (read.error) return { error: read.error };
        degreeCustom = read.details;
        maxSemester = readPlanLength(read.details.years, read.details.semestersPerYear).semesters;
    }
    const academicSemester = semesterNumber(currentSemester);
    if (currentSemester === null || (currentSemester !== PERIOD_PRE && academicSemester > maxSemester)) {
        return { error: maxSemester < MAX_PLAN_SEMESTERS ? `Choose your current semester (1 to ${maxSemester} for your degree).` : 'Choose your current semester.' };
    }
    if (campusRegisteredOn && !isValidBirthDate(campusRegisteredOn)) {
        return { error: 'Enter the campus registration date as a real date that is not in the future, or leave it blank.' };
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
        return { error: 'Enter a valid university e-mail address. It is required and is used for verification.' };
    }
    const recovery = readRecoveryEmail(body, universityEmail, requireRecovery); if (recovery.error) return { error: recovery.error };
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
            degreeCustom,
            currentSemester,
            campusRegisteredOn,
            gender,
            dateOfBirth,
            telephone, universityEmail, ...recovery.profile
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
