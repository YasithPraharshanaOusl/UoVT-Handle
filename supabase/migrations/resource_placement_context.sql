-- Apply after resource_placements.sql. These fields describe teaching, never grant access.
BEGIN;
ALTER TABLE public.portal_resource_placements
    ADD COLUMN IF NOT EXISTS lecturer_assignment_id bigint REFERENCES public.portal_lecturer_assignments(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS curriculum_label text CHECK (char_length(curriculum_label) BETWEEN 1 AND 80);
CREATE INDEX IF NOT EXISTS portal_resource_placement_assignment_idx
    ON public.portal_resource_placements (lecturer_assignment_id) WHERE lecturer_assignment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS portal_clicks_time_idx ON public.portal_resource_clicks (clicked_at);
COMMIT;
