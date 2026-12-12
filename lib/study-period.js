// Study periods: one number line, never two sources of truth.
// A study year groups the periods of one year: two by default, or the degree's own number (three for a Trimester degree). Degree plans
// support up to 24 periods. A resource belongs to exactly one period: a semester / trimester / quarter ... (1-24),
// a study year, or neither, which means the whole degree programme.
// Pure functions, no database. Strict input: only whole numbers or plain digits are accepted (see lib/api-validate.js).
import { parseId } from './api-validate.js';
import { readPlanLength } from './degree-catalogue.js';

export const SEMESTERS_PER_YEAR = 2;
export const MAX_YEARS = 6;
export const MAX_STUDY_YEAR = 8;
export const MAX_SEMESTER = 24;
export const DEFAULT_DURATION_YEARS = 4;
export const DEFAULT_LIBRARY_SEMESTERS = 8;

const EN_DASH = '–';

function inRange(value, max) {
    const number = parseId(value);
    return number !== null && number <= max ? number : null;
}

/** A semester 1-16 from a number or plain digits; anything else -> null. */
export function readSemester(value) {
    return inRange(value, MAX_SEMESTER);
}

/** A legacy two-semester grouping year 1-8 from a number or plain digits; anything else -> null. */
export function readStudyYear(value) {
    return inRange(value, MAX_STUDY_YEAR);
}

/** The year a semester belongs to: 1-2 -> 1, 3-4 -> 2, 5-6 -> 3, 7-8 -> 4. An invalid semester -> null. */
export function yearOfSemester(semester, perYear = SEMESTERS_PER_YEAR) {
    const number = readSemester(semester);
    return number === null ? null : Math.ceil(number / readPeriodsPerYear(perYear));
}

/** The two semesters of a year: 2 -> [3, 4]. An invalid year -> []. */
export function semestersOfYear(year, perYear = SEMESTERS_PER_YEAR) {
    const number = readStudyYear(year);
    const size = readPeriodsPerYear(perYear);
    return number === null ? [] : Array.from({ length: size }, (_, index) => (number - 1) * size + index + 1).filter(period => period <= MAX_SEMESTER);
}

/** Periods in one study year: 1-6, anything else (or nothing) is the usual two. A year of a Trimester degree is three periods. */
export function readPeriodsPerYear(value) {
    const number = parseId(value);
    return number !== null && number >= 1 && number <= 6 ? number : SEMESTERS_PER_YEAR;
}

/** Empty (null, undefined, "") is a valid duration: it means the default 4 years. Otherwise 1-6. */
export function isValidDurationYears(value) {
    return value === null || value === undefined || value === '' || inRange(value, MAX_YEARS) !== null;
}

/** The duration of a degree course in years, or null when it is empty or not valid (both mean the default). */
export function durationYearsOf(value) {
    return inRange(value, MAX_YEARS);
}

/** The semesters a degree course offers: empty = 4 years × 2 terms = [1..8]. A value that is not valid also gives the default,
 *  so a bad row can never hide semesters from a student. */
export function semestersFor(durationYears, semestersPerYear = SEMESTERS_PER_YEAR) {
    const years = durationYearsOf(durationYears) ?? DEFAULT_DURATION_YEARS;
    const terms = parseId(semestersPerYear);
    const count = terms !== null && terms >= 1 && terms <= 6 && years * terms <= MAX_SEMESTER
        ? years * terms
        : years * SEMESTERS_PER_YEAR;
    return Array.from({ length: count }, (_, index) => index + 1);
}

/** The student's configured academic semester count, or the compatible eight-semester default. */
export function maxStudentSemesterCount(profile) {
    const custom = degreeCustomOf(profile);
    return semestersFor(
        profile?.degree_course_id ? profile.duration_years : custom?.years,
        profile?.degree_course_id ? profile.semesters_per_year : custom?.semestersPerYear
    ).length;
}

/** The degree a student described themselves ("Other / Custom Degree"); some databases hand it over as JSON text. */
function degreeCustomOf(profile) {
    let custom = profile?.degree_custom;
    if (typeof custom === 'string') { try { custom = JSON.parse(custom); } catch { custom = null; } }
    return custom && typeof custom === 'object' ? custom : null;
}

/** How many periods one study year has for this student's degree (2 when it is not known). */
export function periodsPerYearOf(profile) {
    return readPeriodsPerYear(profile?.degree_course_id ? profile.semesters_per_year : degreeCustomOf(profile)?.semestersPerYear);
}

/** The study years a degree course offers: empty = [1, 2, 3, 4]; 3 years = [1, 2, 3]. */
export function yearsFor(durationYears) {
    const years = durationYearsOf(durationYears) ?? DEFAULT_DURATION_YEARS;
    return Array.from({ length: years }, (_, index) => index + 1);
}

/** Highest semester count among configured active courses; missing configuration keeps the compatible 8-tab default. */
export function maxConfiguredSemesterCount(rows, fallback = DEFAULT_LIBRARY_SEMESTERS) {
    const active = (Array.isArray(rows) ? rows : []).filter(row => row && row.active !== false && row.active !== 0 && row.active !== '0');
    if (!active.length) return fallback;
    return Math.max(fallback, ...active.map(row => {
        const plan = readPlanLength(durationYearsOf(row.duration_years) ?? DEFAULT_DURATION_YEARS, row.semesters_per_year ?? SEMESTERS_PER_YEAR);
        return plan?.semesters ?? fallback;
    }));
}

/**
 * The period of a resource row, from its `semester` and `study_year` (or `studyYear`) fields.
 *   { kind: 'semester', semester: 3 } | { kind: 'year', year: 2 } | { kind: 'programme' }
 * Both set, or a value that is not valid, -> null (the database does not allow it either).
 */
export function periodOf(row) {
    const semesterRaw = row?.semester ?? null;
    const yearRaw = row?.studyYear ?? row?.study_year ?? null;
    const hasSemester = semesterRaw !== null && semesterRaw !== '';
    const hasYear = yearRaw !== null && yearRaw !== '';
    if (hasSemester && hasYear) return null;
    if (hasSemester) {
        const semester = readSemester(semesterRaw);
        return semester === null ? null : { kind: 'semester', semester };
    }
    if (hasYear) {
        const year = readStudyYear(yearRaw);
        return year === null ? null : { kind: 'year', year };
    }
    return { kind: 'programme' };
}

/** "Semester 3", "Year 2 (semesters 3-4)", "Whole degree programme". A row that is not valid -> ''. */
export function periodLabel(rowOrPeriod) {
    const period = rowOrPeriod && rowOrPeriod.kind ? rowOrPeriod : periodOf(rowOrPeriod);
    if (!period) return '';
    if (period.kind === 'semester') return `Semester ${period.semester}`;
    if (period.kind === 'year') {
        const [first, second] = semestersOfYear(period.year);
        return `Year ${period.year} (semesters ${first}${EN_DASH}${second})`;
    }
    return 'Whole degree programme';
}

/**
 * The three periods a student in semester S sees, in the order the library shows them:
 *   [{ kind: 'semester', semester: S, title: 'This semester' }, { kind: 'year', year, title: 'This year' },
 *    { kind: 'programme', title: 'Whole degree programme' }]
 * A student with no valid current semester still sees the whole-programme items (nothing is hidden by mistake).
 */
export function periodsForStudent(currentSemester, perYear = SEMESTERS_PER_YEAR) {
    const semester = readSemester(currentSemester);
    const programme = { kind: 'programme', title: 'Whole degree programme' };
    if (semester === null) return [programme];
    return [
        { kind: 'semester', semester, title: 'This semester' },
        { kind: 'year', year: yearOfSemester(semester, perYear), title: 'This year' },
        programme
    ];
}

/** Does a resource row (semester / study_year / neither) show to a student who is in `currentSemester`? */
export function isVisibleInPeriod(row, currentSemester, perYear = SEMESTERS_PER_YEAR) {
    const period = periodOf(row);
    if (!period) return false;
    if (period.kind === 'programme') return true;
    const semester = readSemester(currentSemester);
    if (semester === null) return false;
    return period.kind === 'semester' ? period.semester === semester : period.year === yearOfSemester(semester, perYear);
}
