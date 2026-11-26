// The "periods" a library resource can belong to. Most are a semester (1-8). Two more tabs sit in front of them:
//   COM      (code 0)  content that cannot be split by semester (the handbook, things about the whole degree); only an admin chooses it when adding a
//                      resource, never a student's own semester. Who sees it is still chosen like any other resource (degree, department, faculty, university).
//   Pre-acd  (code 9)  the pre-academic / foundation period before semester 1; a student can be in it (current semester = 9)
// Kept in the same `semester` columns as 1-8 (portal_resources.semester 0-9, portal_users.current_semester 1-9).
export const PERIOD_COMMON = 0;
export const PERIOD_PRE = 9;
export const LAST_SEMESTER = 8;

const WORDS = new Map([
    ['com', PERIOD_COMMON], ['common', PERIOD_COMMON],
    ['pre', PERIOD_PRE], ['pre-acd', PERIOD_PRE], ['preacd', PERIOD_PRE], ['pre-academic', PERIOD_PRE], ['preacademic', PERIOD_PRE], ['pre academic', PERIOD_PRE], ['foundation', PERIOD_PRE]
]);

/**
 * A period from a form value or a spreadsheet cell: "3", 3, "com", "Pre-acd" ... Anything else (true, [3], "3.5", "10") gives null.
 * `common` / `pre` switch the two extra periods off for places where they make no sense.
 */
export function readPeriod(value, { common = true, pre = true } = {}) {
    let number = null;
    if (typeof value === 'number' && Number.isInteger(value)) number = value;
    else if (typeof value === 'string') {
        const text = value.trim().toLowerCase();
        if (/^\d$/.test(text)) number = Number(text);
        else if (WORDS.has(text)) number = WORDS.get(text);
    }
    if (number === null || number < 0 || number > 9) return null;
    if (number === PERIOD_COMMON && !common) return null;
    if (number === PERIOD_PRE && !pre) return null;
    return number;
}

/** A student's own period: 1-8 or Pre-academic (never COM). */
export const readStudentPeriod = value => readPeriod(value, { common: false });

export function periodLabel(value) {
    const number = readPeriod(value);
    if (number === PERIOD_COMMON) return 'Common (all semesters)';
    if (number === PERIOD_PRE) return 'Pre-academic';
    return number === null ? '' : `Semester ${number}`;
}
export function periodShort(value) {
    const number = readPeriod(value);
    return number === PERIOD_COMMON ? 'COM' : number === PERIOD_PRE ? 'Pre-acd' : number === null ? '' : `Sem ${number}`;
}

/** The periods in tab order: COM, Pre-acd, 1 ... 8. */
export const PERIOD_ORDER = [PERIOD_COMMON, PERIOD_PRE, 1, 2, 3, 4, 5, 6, 7, 8];

/** <option> list for a form. `common: false` is for student forms; `last` limits the semesters (a 3-year degree has 6). */
export function periodOptions(selected, { common = true, pre = true, last = LAST_SEMESTER, escape = String } = {}) {
    const values = [...(common ? [PERIOD_COMMON] : []), ...(pre ? [PERIOD_PRE] : []), ...Array.from({ length: last }, (_, index) => index + 1)];
    return values.map(value => `<option value="${value}"${String(value) === String(selected) ? ' selected' : ''}>${escape(periodLabel(value))}</option>`).join('');
}
