// The "periods" a library resource can belong to. Two universal tabs sit in front of semester numbers:
//   COM      (code 0)  content that cannot be split by semester (the handbook, things about the whole degree); only an admin chooses it when adding a
//                      resource, never a student's own semester. Who sees it is still chosen like any other resource (degree, department, faculty, university).
//   Pre-acd  (code 9)  the pre-academic / foundation period before semester 1; a student can be in it (current semester = 9)
// Semester numbers 9-24 use storage codes 10-25 because code 9 is reserved for Pre-academic.
// Kept in the same `semester` columns (portal_resources.semester 0-25, portal_users.current_semester 1-25).
export const PERIOD_COMMON = 0;
export const PERIOD_PRE = 9;
export const LAST_SEMESTER = 24;
export const SEMESTER_9_CODE = 10;

export function semesterCode(semester) {
    const number = Number(semester);
    return Number.isInteger(number) && number >= 1 && number <= LAST_SEMESTER
        ? number >= 9 ? number + 1 : number
        : null;
}

export function semesterNumber(code) {
    const number = Number(code);
    if (!Number.isInteger(number)) return null;
    if (number >= 1 && number <= 8) return number;
    if (number >= SEMESTER_9_CODE && number <= LAST_SEMESTER + 1) return number - 1;
    return null;
}

// "Trimester 4", "Quarter 9", "Year 2" ... : a labelled number is always a period number, never a stored code.
const LABELLED = /^(?:semester|sem|s|trimester|quarter|term|year|level|session|block|module|period)\s*(2[0-4]|1\d|[1-9])$/i;

const WORDS = new Map([
    ['com', PERIOD_COMMON], ['common', PERIOD_COMMON],
    ['pre', PERIOD_PRE], ['pre-acd', PERIOD_PRE], ['preacd', PERIOD_PRE], ['pre-academic', PERIOD_PRE], ['preacademic', PERIOD_PRE], ['pre academic', PERIOD_PRE], ['foundation', PERIOD_PRE]
]);

/**
 * A period from a form value: numbers are stored period codes (0, 1-8, 9, 10-17); "Semester 9" is the label for code 10.
 * `common` / `pre` switch the two extra periods off for places where they make no sense.
 */
export function readPeriod(value, { common = true, pre = true } = {}) {
    let number = null;
    if (typeof value === 'number' && Number.isInteger(value)) number = value;
    else if (typeof value === 'string') {
        const text = value.trim().toLowerCase();
        const semesterMatch = LABELLED.exec(text);
        if (semesterMatch) number = semesterCode(Number(semesterMatch[1]));
        else if (/^\d{1,2}$/.test(text)) number = Number(text);
        else if (WORDS.has(text)) number = WORDS.get(text);
    }
    if (number === null || number < 0 || number > LAST_SEMESTER + 1) return null;
    if (number === PERIOD_COMMON && !common) return null;
    if (number === PERIOD_PRE && !pre) return null;
    return number;
}

/**
 * A semester cell from a resource/student CSV: plain 1–8 / 10–16 are academic semester numbers,
 * while plain 9 keeps its legacy Pre-academic meaning. Use "Semester 9" to disambiguate.
 */
export function readSemesterInput(value, options = {}) {
    const text = String(value ?? '').trim();
    const labeled = LABELLED.exec(text);
    if (labeled) return semesterCode(Number(labeled[1]));
    if (/^\d{1,2}$/.test(text)) {
        const number = Number(text);
        if (number === PERIOD_COMMON) return options.common === false ? null : PERIOD_COMMON;
        if (number === PERIOD_PRE) return options.pre === false ? null : PERIOD_PRE;
        if (number >= 1 && number <= 8) return number;
        if (number >= 10 && number <= LAST_SEMESTER) return semesterCode(number);
        return null;
    }
    return readPeriod(text, options);
}

/** A student's own period: semester codes 1-8 or 10-17, or Pre-academic (never COM). */
export const readStudentPeriod = value => readPeriod(value, { common: false });

export function periodLabel(value, name) {
    const termLabel = typeof name === 'string' ? name : 'Semester'; // .map() passes an index here
    const number = readPeriod(value);
    if (number === PERIOD_COMMON) return termLabel === 'Semester' ? 'Common (all semesters)' : 'Common (all periods)';
    if (number === PERIOD_PRE) return 'Pre-academic';
    const semester = semesterNumber(number);
    return semester === null ? '' : `${termLabel} ${semester}`;
}
export function periodShort(value, name) {
    const termLabel = typeof name === 'string' ? name : 'Semester';
    const number = readPeriod(value);
    const semester = semesterNumber(number);
    return number === PERIOD_COMMON ? 'COM' : number === PERIOD_PRE ? 'Pre-acd' : semester === null ? '' : `${termLabel === 'Semester' ? 'Sem' : termLabel} ${semester}`;
}

/** The periods in tab order: COM, Pre-acd, then semester 1 through 24 (using storage codes). */
export const PERIOD_ORDER = [PERIOD_COMMON, PERIOD_PRE, ...Array.from({ length: LAST_SEMESTER }, (_, index) => semesterCode(index + 1))];

/** <option> list for a form. `common: false` is for student forms; `last` limits academic semesters. */
export function periodOptions(selected, { common = true, pre = true, last = LAST_SEMESTER, escape = String, termLabel = 'Semester' } = {}) {
    const values = [...(common ? [PERIOD_COMMON] : []), ...(pre ? [PERIOD_PRE] : []), ...Array.from({ length: last }, (_, index) => semesterCode(index + 1))];
    return values.map(value => `<option value="${value}"${String(value) === String(selected) ? ' selected' : ''}>${escape(periodLabel(value, termLabel))}</option>`).join('');
}
