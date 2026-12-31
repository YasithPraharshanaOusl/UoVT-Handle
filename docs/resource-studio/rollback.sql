-- Deletes every placement. Export the table first. Resources themselves are not touched.
BEGIN;
DROP TABLE IF EXISTS public.portal_resource_placements;
DROP INDEX IF EXISTS public.portal_degree_courses_id_department_uq;
COMMIT;
