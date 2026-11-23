// The starter list: faculty -> department -> degree programmes, (a sample catalogue; edit it to match your own university).
//
// The admin button "Load the starter list" matches each department BY NAME (home-university departments only) and adds only the degrees that
// are missing: a degree that already exists under the department, under its current name OR under a former name, is left alone,
// so running the button twice, or after the admin renamed a degree, never makes a copy. A department that is not found is
// reported by name and nothing is made up for it.
//
// ONE place to edit. A degree has:
//   name      the name it has now
//   former    the names it had before (kept on the row; past papers follow the row, not the name)
//   award     a code of AWARD_TYPES in lib/degree-catalogue.js
//   field     the part after "in" (empty when the award alone is the name), fieldCode = ISCED-F 2013 detailed field
// All are 4-year programmes of 2 semesters a year (8 semesters) unless `years` / `perYear` say otherwise.
//
// NOTE (to confirm): the four Faculty of Engineering Technology degrees are listed under the award "Bachelor of Engineering
// Technology", which is how the university names them now; the PDF still shows "Bachelor of Technology in ...", kept as the former name.
import { departmentKey, nameKey, tidyName, cleanPreviousNames } from './degree-names.js';

const BET = 'Bachelor of Engineering Technology';
const BTECH = 'Bachelor of Technology';

function degree(award, awardName, field, fieldCode, former = []) {
    const name = field ? `${awardName} in ${field}` : awardName;
    return { name, former, award, field, fieldCode };
}

export const STARTER_DEGREE_SEED = Object.freeze([
    {
        faculty: 'Faculty of Engineering Technology',
        departments: [
            { name: 'Department of Construction Technology', degrees: [degree('BET', BET, 'Construction Technology & Resource Management', '0732', [`${BTECH} in Construction Technology & Resource Management`])] },
            { name: 'Department of Mechanical and Manufacturing Technology', degrees: [degree('BET', BET, 'Manufacturing Technology', '0715', [`${BTECH} in Manufacturing Technology`])] },
            { name: 'Department of Electrical and Electronic Technology', degrees: [degree('BET', BET, 'Mechatronics Technology', '0714', [`${BTECH} in Mechatronics Technology`])] },
            { name: 'Department of Building Service Technology', also: ['Department of Building Services Technology'], degrees: [degree('BET', BET, 'Building Services Technology', '0732', [`${BTECH} in Building Services Technology`])] }
        ]
    },
    {
        faculty: 'Faculty of Industrial Technology',
        departments: [
            { name: 'Department of Agricultural and Food Technology', degrees: [degree('BTECH', BTECH, 'Food Process Technology', '0721')] },
            { name: 'Department of Film and Television Production Technology', degrees: [
                degree('BTECH', BTECH, 'Media Arts Production Technology', '0211'),
                degree('BTECH', BTECH, 'Film and Television Production Technology', '0211')
            ] },
            { name: 'Department of Management Studies', degrees: [degree('BTECH', BTECH, 'Industrial Management Technology', '0413')] },
            { name: 'Department of Quantity Surveying', degrees: [degree('BTECH', BTECH, 'Quantity Surveying', '0732')] },
            { name: 'Department of Hotel Management', degrees: [degree('BHM', 'Bachelor of Hotel Management', '', '1013')] }
        ]
    },
    {
        faculty: 'Faculty of Information Technology',
        departments: [
            { name: 'Department of Multimedia & Web Design Technology', degrees: [degree('BTECH', BTECH, 'Multimedia & Web Design Technology', '0613')] },
            { name: 'Department of Network Technology', degrees: [degree('BTECH', BTECH, 'Network Technology', '0612')] },
            { name: 'Department of Software Technology', degrees: [degree('BTECH', BTECH, 'Software Technology', '0613')] }
        ]
    },
    {
        faculty: 'Faculty of Education',
        departments: [
            { name: 'Department of Education and Training', degrees: [degree('BED', 'Bachelor of Education', 'Technology', '0114')] },
            { name: 'Department of Language Studies', degrees: [degree('BED', 'Bachelor of Education', 'English Language Teaching', '0114')] }
        ]
    }
]);

/**
 * Work out what the loader would do, without touching the database.
 *   departments  getDepartments() rows ({ id, name, faculty, is_home, active, faculty_active, university_active })
 *   courseRows   every portal_degree_courses row (any state) with `previous_names`
 * Returns { toAdd: [{ departmentId, department, degree }], present: n, missingDepartments: [names], skippedOff: [names] }.
 */
export function planStarterLoad(departments = [], courseRows = [], seed = STARTER_DEGREE_SEED) {
    const home = departments.filter(row => row && row.is_home);
    const byKey = new Map();
    for (const row of home) {
        const key = departmentKey(row.name);
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(row);
    }
    const toAdd = [];
    const missingDepartments = [];
    const skippedOff = [];
    let present = 0;
    for (const faculty of seed) {
        for (const wanted of faculty.departments) {
            if (wanted.degrees.length === 0) continue;
            const keys = [wanted.name, ...(wanted.also || [])].map(departmentKey);
            const found = keys.flatMap(key => byKey.get(key) || []);
            // two departments with one name: the one in the right faculty wins
            const row = found.find(item => departmentKey(item.faculty) === departmentKey(faculty.faculty)) || found[0];
            if (!row) { missingDepartments.push(tidyName(wanted.name)); continue; }
            if (!(row.active && row.faculty_active && row.university_active)) { skippedOff.push(tidyName(row.name)); continue; }
            const existing = courseRows.filter(course => String(course.department_id) === String(row.id));
            const known = new Set(existing.flatMap(course => [course.name, ...(course.previous_names || [])].map(nameKey)));
            for (const item of wanted.degrees) {
                const names = [item.name, ...item.former].map(nameKey);
                if (names.some(key => known.has(key))) { present += 1; continue; }
                toAdd.push({ departmentId: Number(row.id), department: row.name, degree: item });
            }
        }
    }
    return { toAdd, present, missingDepartments, skippedOff };
}

/** What the store's addDegreeCourse wants for one seed degree. */
export function seedDegreeOptions(item, awardTypes) {
    const award = awardTypes.find(entry => entry.code === item.award) || null;
    return {
        name: item.name,
        options: {
            durationYears: 4,
            previousNames: cleanPreviousNames(item.former, item.name),
            details: {
                awardCode: award ? award.code : null, awardName: award ? award.name : null, studyMode: null, years: 4,
                semestersPerYear: 2, fieldName: item.field || null, fieldCode: item.fieldCode || null
            }
        }
    };
}
