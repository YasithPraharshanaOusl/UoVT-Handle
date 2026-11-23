// The starter default rows as SQL: faculties, departments and degree courses from lib/starter-degree-seed.js (the PDF list).
// ONE source: `supabase/schema.sql` carries a copy of this text between two marker lines (written by
// `node scripts/build-starter-seed-sql.js`, checked by a test), and `lib/platform-schema.js` runs the same statements.
//
// Safe to run again and on a database that already has data: a faculty, a department or a degree is added only when no row
// with the same name exists (ignoring case, spacing, "&" / "and", punctuation and a leading "Faculty of" / "Department of").
// A degree is also not added when a row already carries its name OR a former name, so a renamed degree never comes back as a
// second copy. Nothing is updated or deleted.
import { STARTER_DEGREE_SEED } from './starter-degree-seed.js';
import { AWARD_TYPES } from './degree-catalogue.js';

export const SEED_SQL_BEGIN = '-- BEGIN starter default list (written by scripts/build-starter-seed-sql.js; do not edit by hand)';
export const SEED_SQL_END = '-- END starter default list';

const quote = value => `'${String(value).replace(/'/g, "''")}'`;

/** The same key as nameKey() + the leading "Faculty of" / "Department of" removed (lib/degree-names.js), as SQL on a column or text. */
function key(expression) {
    const lowered = `LOWER(BTRIM(${expression}))`;
    const spaced = `REGEXP_REPLACE(REGEXP_REPLACE(REPLACE(${lowered}, '&', ' and '), '[^[:alnum:][:space:]]', ' ', 'g'), '[[:space:]]+', ' ', 'g')`;
    return `REGEXP_REPLACE(BTRIM(${spaced}), '^(faculty|department|dept) of ', '')`;
}

/** The statements, in order. */
export function starterSeedStatements() {
    const faculties = STARTER_DEGREE_SEED.map(faculty => `(${quote(faculty.faculty)})`).join(',\n    ');
    const departments = STARTER_DEGREE_SEED.flatMap(faculty => faculty.departments.map(department =>
        `(${quote(faculty.faculty)}, ${quote(department.name)}, ${quote((department.also || [])[0] || department.name)})`)).join(',\n    ');
    const degrees = STARTER_DEGREE_SEED.flatMap(faculty => faculty.departments.flatMap(department => department.degrees.map((item, index) => {
        const award = AWARD_TYPES.find(entry => entry.code === item.award);
        const former = item.former.length ? `ARRAY[${item.former.map(quote).join(', ')}]::text[]` : "'{}'::text[]";
        return `(${quote(faculty.faculty)}, ${quote(department.name)}, ${quote((department.also || [])[0] || department.name)}, ${quote(item.name)}, ${(index + 1) * 10}, `
            + `${quote(award.code)}, ${quote(award.name)}, ${item.field ? quote(item.field) : 'NULL'}, ${quote(item.fieldCode)}, ${former})`;
    }))).join(',\n    ');

    const home = '(SELECT university.id FROM public.portal_universities AS university WHERE university.is_home = TRUE ORDER BY university.id LIMIT 1)';
    return [
        `INSERT INTO public.portal_faculties (name, university_id)
SELECT seed.name, ${home}
FROM (VALUES
    ${faculties}
) AS seed(name)
WHERE ${home} IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.portal_faculties AS existing
    WHERE existing.university_id = ${home} AND ${key('existing.name')} = ${key('seed.name')}
  )
ON CONFLICT DO NOTHING`,

        `INSERT INTO public.portal_departments (name, faculty_id)
SELECT seed.name, faculty.id
FROM (VALUES
    ${departments}
) AS seed(faculty, name, alt)
JOIN public.portal_faculties AS faculty
  ON faculty.university_id = ${home} AND ${key('faculty.name')} = ${key('seed.faculty')}
WHERE NOT EXISTS (
    SELECT 1
    FROM public.portal_departments AS existing
    JOIN public.portal_faculties AS existing_faculty ON existing_faculty.id = existing.faculty_id
    WHERE existing_faculty.university_id = faculty.university_id
      AND ${key('existing.name')} IN (${key('seed.name')}, ${key('seed.alt')})
)`,

        `INSERT INTO public.portal_degree_courses
    (department_id, name, duration_years, sort_order, award_code, award_name, semesters_per_year, field_name, field_code, previous_names)
SELECT department.id, seed.name, 4, seed.sort_order, seed.award_code, seed.award_name, 2, seed.field_name, seed.field_code, seed.previous_names
FROM (VALUES
    ${degrees}
) AS seed(faculty, department, alt, name, sort_order, award_code, award_name, field_name, field_code, previous_names)
JOIN LATERAL (
    SELECT candidate.id
    FROM public.portal_departments AS candidate
    JOIN public.portal_faculties AS candidate_faculty ON candidate_faculty.id = candidate.faculty_id
    WHERE candidate_faculty.university_id = ${home}
      AND ${key('candidate.name')} IN (${key('seed.department')}, ${key('seed.alt')})
    ORDER BY (${key('candidate_faculty.name')} = ${key('seed.faculty')}) DESC, candidate.id
    LIMIT 1
) AS department ON TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM public.portal_degree_courses AS existing
    WHERE existing.department_id = department.id
      AND (
        ${key('existing.name')} = ${key('seed.name')}
        OR ${key('existing.name')} IN (SELECT ${key('former')} FROM UNNEST(seed.previous_names) AS former)
        OR EXISTS (
            SELECT 1 FROM UNNEST(existing.previous_names) AS old_name
            WHERE ${key('old_name')} = ${key('seed.name')}
               OR ${key('old_name')} IN (SELECT ${key('former')} FROM UNNEST(seed.previous_names) AS former)
        )
      )
)
ON CONFLICT DO NOTHING`
    ];
}

/** The block as it stands in schema.sql: markers included. */
export function starterSeedBlock() {
    return `${SEED_SQL_BEGIN}\n${starterSeedStatements().map(statement => `${statement};`).join('\n\n')}\n${SEED_SQL_END}`;
}
