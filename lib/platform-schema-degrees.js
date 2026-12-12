// The degree-plan columns of the platform schema (award, study mode, periods per year, term label, the student's own degree), kept in
// their own file so lib/platform-schema.js stays under the 800-line limit. Moved unchanged; ensurePlatformSchema() calls it in the same place.
export async function ensureDegreePlanColumns(client) {
    // What a degree is made of (lib/degree-catalogue.js): the award (B.Tech ...), Honours / General / Other, the semesters in a
    // year, and the field after "in" (with its ISCED-F 2013 code when it came from the standard list). A student who typed a
    // degree that no course row describes keeps the same parts as one JSON object (portal_users.degree_custom). All optional.
    await client.query(
        `ALTER TABLE public.portal_degree_courses
            ADD COLUMN IF NOT EXISTS award_code TEXT CHECK (award_code IS NULL OR char_length(award_code) <= 12),
            ADD COLUMN IF NOT EXISTS award_name TEXT CHECK (award_name IS NULL OR char_length(award_name) <= 100),
            ADD COLUMN IF NOT EXISTS study_mode TEXT CHECK (study_mode IS NULL OR study_mode IN ('honours', 'general', 'other')),
            ADD COLUMN IF NOT EXISTS semesters_per_year SMALLINT NOT NULL DEFAULT 2 CHECK (semesters_per_year BETWEEN 1 AND 6),
            ADD COLUMN IF NOT EXISTS field_name TEXT CHECK (field_name IS NULL OR char_length(field_name) <= 100),
            ADD COLUMN IF NOT EXISTS field_code TEXT CHECK (field_code IS NULL OR field_code ~ '^[0-9]{4}$')`
    );
    await client.query(
        `ALTER TABLE public.portal_degree_courses
         DROP CONSTRAINT IF EXISTS portal_degree_courses_duration_years_check,
         ADD CONSTRAINT portal_degree_courses_duration_years_check CHECK (duration_years BETWEEN 1 AND 6),
         DROP CONSTRAINT IF EXISTS portal_degree_courses_study_plan_check,
         ADD CONSTRAINT portal_degree_courses_study_plan_check
            CHECK (duration_years IS NULL OR duration_years * semesters_per_year <= 24)`
    );
    // The name of a study period (Semester, Trimester ...); NULL = Semester.
    await client.query(
        `ALTER TABLE public.portal_degree_courses
    DROP CONSTRAINT IF EXISTS portal_degree_courses_semesters_per_year_check,
    ADD CONSTRAINT portal_degree_courses_semesters_per_year_check CHECK (semesters_per_year BETWEEN 1 AND 6),
    ADD COLUMN IF NOT EXISTS term_label VARCHAR(30)`
    );
    await client.query(
        `ALTER TABLE public.portal_users
            ADD COLUMN IF NOT EXISTS degree_custom JSONB CHECK (degree_custom IS NULL OR jsonb_typeof(degree_custom) = 'object')`
    );
}
