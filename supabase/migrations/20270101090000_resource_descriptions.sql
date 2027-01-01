-- Add optional student-facing descriptions to learning resources.
-- Existing resources remain valid and receive NULL; no resource or access rows are changed.
BEGIN;
ALTER TABLE public.portal_resources
    ADD COLUMN IF NOT EXISTS description TEXT;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'portal_resources_description_length_check'
          AND conrelid = 'public.portal_resources'::regclass
    ) THEN
        ALTER TABLE public.portal_resources
            ADD CONSTRAINT portal_resources_description_length_check
            CHECK (description IS NULL OR char_length(description) <= 600);
    END IF;
END $$;
COMMIT;
