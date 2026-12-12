// The degree catalogue: what a degree is made of, in the order a student reads it.
//
//   <award> [(Honours) | (General)] in <field>          e.g.  Bachelor of Technology (Honours) in Software Technology
//
//   1. the AWARD       a menu of standard awards (B.Tech, B.Eng, B.Ed, B.Sc ...); "Other" lets the person type it
//   2. the STUDY MODE  Honours, General or Other, with the number of years and of semesters in a year
//   3. the FIELD       the part after "in": a menu of standard fields, or the department's own names; "Other" lets the person type it
//
// International standards used (so the codes mean the same in every system the data may travel to):
//   * ISCED 2011 level of the award: 5 short-cycle tertiary, 6 bachelor's or equivalent, 7 master's or equivalent, 8 doctoral.
//   * ISCED-F 2013 detailed field code (four digits, UNESCO) for the field; a field the person types has no code.
// Pure functions, no database, no page. Strict input: only plain digits are accepted for numbers (see lib/api-validate.js).
import { DEFAULT_TERM_LABEL, presetPerYear, termFromForm } from './term-structure.js';
import { parseId } from './api-validate.js';

export const OTHER = '__other__';

/** { code, abbr, name, isced } - the code is the stable key stored in the database. */
export const AWARD_TYPES = Object.freeze([
    { code: 'BTECH', abbr: 'B.Tech', name: 'Bachelor of Technology', isced: 6 },
    { code: 'BET', abbr: 'BET', name: 'Bachelor of Engineering Technology', isced: 6 },
    { code: 'BENG', abbr: 'B.Eng', name: 'Bachelor of Engineering', isced: 6 },
    { code: 'BED', abbr: 'B.Ed', name: 'Bachelor of Education', isced: 6 },
    { code: 'BSC', abbr: 'B.Sc', name: 'Bachelor of Science', isced: 6 },
    { code: 'BA', abbr: 'B.A', name: 'Bachelor of Arts', isced: 6 },
    { code: 'BCOM', abbr: 'B.Com', name: 'Bachelor of Commerce', isced: 6 },
    { code: 'BBA', abbr: 'B.B.A', name: 'Bachelor of Business Administration', isced: 6 },
    { code: 'BBM', abbr: 'B.B.M', name: 'Bachelor of Business Management', isced: 6 },
    { code: 'BIT', abbr: 'B.I.T', name: 'Bachelor of Information Technology', isced: 6 },
    { code: 'BCS', abbr: 'B.C.S', name: 'Bachelor of Computer Science', isced: 6 },
    { code: 'BHM', abbr: 'B.H.M', name: 'Bachelor of Hotel Management', isced: 6 },
    { code: 'BARCH', abbr: 'B.Arch', name: 'Bachelor of Architecture', isced: 6 },
    { code: 'BDES', abbr: 'B.Des', name: 'Bachelor of Design', isced: 6 },
    { code: 'BFA', abbr: 'B.F.A', name: 'Bachelor of Fine Arts', isced: 6 },
    { code: 'BPHARM', abbr: 'B.Pharm', name: 'Bachelor of Pharmacy', isced: 6 },
    { code: 'BVSC', abbr: 'B.V.Sc', name: 'Bachelor of Veterinary Science', isced: 6 },
    { code: 'BDS', abbr: 'B.D.S', name: 'Bachelor of Dental Surgery', isced: 6 },
    { code: 'MBBS', abbr: 'M.B.B.S', name: 'Bachelor of Medicine and Bachelor of Surgery', isced: 6 },
    { code: 'LLB', abbr: 'LL.B', name: 'Bachelor of Laws', isced: 6 },
    { code: 'HND', abbr: 'HND', name: 'Higher National Diploma', isced: 5 },
    { code: 'PGD', abbr: 'PGD', name: 'Postgraduate Diploma', isced: 7 },
    { code: 'MSC', abbr: 'M.Sc', name: 'Master of Science', isced: 7 },
    { code: 'MA', abbr: 'M.A', name: 'Master of Arts', isced: 7 },
    { code: 'MENG', abbr: 'M.Eng', name: 'Master of Engineering', isced: 7 },
    { code: 'MTECH', abbr: 'M.Tech', name: 'Master of Technology', isced: 7 },
    { code: 'MED', abbr: 'M.Ed', name: 'Master of Education', isced: 7 },
    { code: 'MBA', abbr: 'M.B.A', name: 'Master of Business Administration', isced: 7 },
    { code: 'MPHIL', abbr: 'M.Phil', name: 'Master of Philosophy', isced: 7 },
    { code: 'PHD', abbr: 'Ph.D', name: 'Doctor of Philosophy', isced: 8 }
]);

/** mode -> the standard length of that kind of degree. Honours and General have a fixed length (the sign-up page shows it and sends no
 *  years); only "Other" lets the person choose years and semesters in a year. A form that does send years still wins (the admin form). */
export const STUDY_MODES = Object.freeze([
    { code: 'honours', label: 'Honours', years: 4 },
    { code: 'general', label: 'General', years: 3 },
    { code: 'other', label: 'Other (choose the length yourself)', years: null }
]);

/** One year has 1 to 4 semesters (1 = a whole-year plan, 2 = the usual two, 3 = trimesters, 4 = quarters). */
export const MAX_DEGREE_YEARS = 6;
export const MAX_SEMESTERS_PER_YEAR = 6;
/** Semester 9 uses stored period code 10 because code 9 is reserved for Pre-academic. */
export const MAX_PLAN_SEMESTERS = 24;
export const DEFAULT_SEMESTERS_PER_YEAR = 2;

/** ISCED-F 2013 detailed fields (UNESCO) the sign-up menu offers; the department's own field names come first in the menu. */
export const FIELD_OPTIONS = Object.freeze([
    { code: '0111', name: 'Education science' },
    { code: '0114', name: 'Teacher training with subject specialisation' },
    { code: '0211', name: 'Audio-visual techniques and media production' },
    { code: '0212', name: 'Fashion, interior and industrial design' },
    { code: '0213', name: 'Fine arts' },
    { code: '0231', name: 'Language acquisition' },
    { code: '0232', name: 'Literature and linguistics' },
    { code: '0321', name: 'Journalism and reporting' },
    { code: '0413', name: 'Management and administration' },
    { code: '0414', name: 'Marketing and advertising' },
    { code: '0411', name: 'Accounting and taxation' },
    { code: '0412', name: 'Finance, banking and insurance' },
    { code: '0421', name: 'Law' },
    { code: '0511', name: 'Biology' },
    { code: '0521', name: 'Environmental sciences' },
    { code: '0531', name: 'Chemistry' },
    { code: '0533', name: 'Physics' },
    { code: '0541', name: 'Mathematics' },
    { code: '0542', name: 'Statistics' },
    { code: '0611', name: 'Computer use' },
    { code: '0612', name: 'Database and network design and administration' },
    { code: '0613', name: 'Software and applications development and analysis' },
    { code: '0710', name: 'Engineering and engineering trades' },
    { code: '0711', name: 'Chemical engineering and processes' },
    { code: '0712', name: 'Environmental protection technology' },
    { code: '0713', name: 'Electricity and energy' },
    { code: '0714', name: 'Electronics and automation' },
    { code: '0715', name: 'Mechanics and metal trades' },
    { code: '0716', name: 'Motor vehicles, ships and aircraft' },
    { code: '0721', name: 'Food processing' },
    { code: '0722', name: 'Materials (glass, paper, plastic and wood)' },
    { code: '0723', name: 'Textiles (clothes, footwear and leather)' },
    { code: '0731', name: 'Architecture and town planning' },
    { code: '0732', name: 'Building and civil engineering' },
    { code: '0811', name: 'Crop and livestock production' },
    { code: '0841', name: 'Veterinary' },
    { code: '0911', name: 'Dental studies' },
    { code: '0912', name: 'Medicine' },
    { code: '0913', name: 'Nursing and midwifery' },
    { code: '0916', name: 'Pharmacy' },
    { code: '1013', name: 'Hotel, restaurants and catering' },
    { code: '1015', name: 'Travel, tourism and leisure' }
]);

const AWARDS_BY_CODE = new Map(AWARD_TYPES.map(item => [item.code, item]));
const FIELDS_BY_CODE = new Map(FIELD_OPTIONS.map(item => [item.code, item]));
const MODES_BY_CODE = new Map(STUDY_MODES.map(item => [item.code, item]));

export function findAward(code) { return AWARDS_BY_CODE.get(String(code ?? '')) || null; }
export function findField(code) { return FIELDS_BY_CODE.get(String(code ?? '')) || null; }
export function findMode(code) { return MODES_BY_CODE.get(String(code ?? '')) || null; }

/** Two typed names are the same name when they differ only in capital letters or white space. */
export function sameName(a, b) {
    const flat = value => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    return flat(a) !== '' && flat(a) === flat(b);
}

/** Free text typed by a person: white space collapsed, no angle brackets or control characters, 2 to `max` characters, else null. */
export function cleanTypedName(value, max = 100) {
    if (typeof value !== 'string') return null;
    const text = value.replace(/\s+/g, ' ').trim();
    return text.length >= 2 && text.length <= max && !/[<>\u0000-\u001F]/.test(text) ? text : null;
}

/** A whole number from plain digits only (no sign, no decimals, no exponent), inside [min, max]; anything else -> null. */
export function readSmallNumber(value, min, max) {
    const number = parseId(value);
    return number !== null && number >= min && number <= max ? number : null;
}

/** Years 1-6, terms in a year 1-4, and the whole plan at most 16 semesters. Returns { years, semestersPerYear, semesters } or null. */
export function readPlanLength(years, semestersPerYear) {
    const readYears = readSmallNumber(years, 1, MAX_DEGREE_YEARS);
    const readPerYear = readSmallNumber(semestersPerYear ?? DEFAULT_SEMESTERS_PER_YEAR, 1, MAX_SEMESTERS_PER_YEAR);
    if (readYears === null || readPerYear === null || readYears * readPerYear > MAX_PLAN_SEMESTERS) return null;
    return { years: readYears, semestersPerYear: readPerYear, semesters: readYears * readPerYear };
}

/** "4 years · 2 semesters a year · 8 semesters" (or trimesters, quarters ...) */
export function planLabel(years, semestersPerYear, termLabel = 'Semester') {
    const plan = readPlanLength(years, semestersPerYear);
    if (!plan) return '';
    const word = termLabel.toLowerCase();
    const count = (number, name) => `${number} ${name}${number === 1 ? '' : 's'}`;
    return `${count(plan.years, 'year')} · ${count(plan.semestersPerYear, word)} a year · ${count(plan.semesters, word)}`;
}

/**
 * The full name of a degree from its parts:
 *   { awardName: 'Bachelor of Technology', studyMode: 'honours', fieldName: 'Software Technology' }
 *   -> "Bachelor of Technology (Honours) in Software Technology"
 * A part that is missing is left out ("Bachelor of Technology" alone is a valid title).
 */
export function degreeTitle({ awardName, studyMode, fieldName } = {}) {
    const mode = studyMode === 'honours' ? ' (Honours)' : studyMode === 'general' ? ' (General)' : '';
    const field = fieldName ? ` in ${fieldName}` : '';
    return `${awardName || ''}${awardName ? mode : ''}${field}`.trim();
}

/**
 * Read the "describe your degree" parts of a form (also used for the admin's course form).
 *   input: { award, awardOther, studyMode, years, semestersPerYear, field, fieldOther }
 *   `award` / `field` are a catalogue code or OTHER; a field may also be a name the department already uses (`knownFields`: names).
 * Returns { details } or { error: '<one plain sentence>' }. `details` is what is stored:
 *   { awardCode, awardName, isced, studyMode, years, semestersPerYear, fieldName, fieldCode, title }
 *   awardCode is null for an award that was typed; fieldCode is null for a field that was typed or taken from a department list.
 */
export function readDegreeDetails(input = {}, { knownFields = [] } = {}) {
    let awardCode = null;
    let awardName;
    let isced = null;
    if (input.award === OTHER) {
        awardName = cleanTypedName(input.awardOther, 100);
        if (!awardName) return { error: 'Type the name of your degree award, for example Bachelor of Technology.' };
    } else {
        const award = findAward(input.award);
        if (!award) return { error: 'Choose your degree award (B.Tech, B.Eng, B.Ed, B.Sc ...), or choose Other and type it.' };
        awardCode = award.code;
        awardName = award.name;
        isced = award.isced;
    }

    const mode = findMode(input.studyMode);
    if (!mode) return { error: 'Choose Honours, General or Other for the kind of degree.' };
    const termLabel = termFromForm(input.termLabel, input.termLabelCustom);
    if (!termLabel) return { error: 'Type a short name for your study period, for example Phase (letters and numbers only).' };
    // No years sent (the sign-up page sends none for Honours or General): the standard length of the kind of degree, two semesters a year.
    const sentYears = input.years !== undefined && input.years !== null && String(input.years).trim() !== '';
    const sentPerYear = input.semestersPerYear !== undefined && input.semestersPerYear !== null && String(input.semestersPerYear).trim() !== '';
    const plan = readPlanLength(sentYears ? input.years : mode.years, sentPerYear ? input.semestersPerYear : presetPerYear(termLabel));
    if (!plan) {
        return { error: `Choose how many years (1 to ${MAX_DEGREE_YEARS}) and how many terms in a year (1 to ${MAX_SEMESTERS_PER_YEAR}); the whole plan can have at most ${MAX_PLAN_SEMESTERS} periods.` };
    }

    let fieldName;
    let fieldCode = null;
    if (input.field === OTHER) {
        fieldName = cleanTypedName(input.fieldOther, 100);
        if (!fieldName) return { error: 'Type the name of your degree, the part after “in”, for example Software Technology.' };
        // A typed name that is already in a list (only capital letters or spaces differ) is stored as that list's spelling, so the list never doubles.
        const known = (Array.isArray(knownFields) ? knownFields : []).find(name => sameName(name, fieldName));
        const standard = FIELD_OPTIONS.find(item => sameName(item.name, fieldName));
        if (known) fieldName = known;
        else if (standard) { fieldName = standard.name; fieldCode = standard.code; }
    } else {
        const known = (Array.isArray(knownFields) ? knownFields : []).find(name => name === input.field);
        const field = findField(input.field);
        if (known) fieldName = known;
        else if (field) { fieldName = field.name; fieldCode = field.code; }
        else return { error: 'Choose the name of your degree (the part after “in”) from the list, or choose Other and type it.' };
    }

    const details = {
        awardCode, awardName, isced, studyMode: mode.code, years: plan.years, semestersPerYear: plan.semestersPerYear,
        fieldName, fieldCode, title: ''
    };
    if (termLabel !== DEFAULT_TERM_LABEL) details.termLabel = termLabel; // missing = Semester, as in older records
    details.title = degreeTitle(details);
    return { details };
}

/** What the sign-up page needs to draw the three menus. Sent once with the organization options. */
export function catalogueForClient() {
    return {
        awards: AWARD_TYPES.map(({ code, abbr, name, isced }) => ({ code, abbr, name, isced })),
        modes: STUDY_MODES.map(({ code, label, years }) => ({ code, label, years })),
        fields: FIELD_OPTIONS.map(({ code, name }) => ({ code, name })),
        limits: { maxYears: MAX_DEGREE_YEARS, maxSemestersPerYear: MAX_SEMESTERS_PER_YEAR, maxSemesters: MAX_PLAN_SEMESTERS, defaultSemestersPerYear: DEFAULT_SEMESTERS_PER_YEAR }
    };
}
