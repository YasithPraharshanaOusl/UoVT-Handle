BEGIN;
ALTER TABLE public.portal_resource_categories ADD COLUMN IF NOT EXISTS icon_type VARCHAR(16) NOT NULL DEFAULT 'symbol', ADD COLUMN IF NOT EXISTS icon_value VARCHAR(1024);
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.portal_resource_categories'::regclass AND conname = 'portal_resource_categories_icon_type_check') THEN
        ALTER TABLE public.portal_resource_categories ADD CONSTRAINT portal_resource_categories_icon_type_check CHECK (icon_type IN ('library','url','symbol'));
    END IF;
END $$;
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'calendar-clock' WHERE slug = 'timetable' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '◷';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'square-play' WHERE slug = 'lectureVideo' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▶';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'file-text' WHERE slug = 'lecturePresenNote' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▧';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'sticky-note' WHERE slug = 'shortNote' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▤';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'users' WHERE slug = 'kuppi-classes' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▤';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'clipboard-check' WHERE slug = 'ca-cat-past-paper' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▤';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'files' WHERE slug = 'pastPaper' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▤';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'book-open' WHERE slug = 'studentHandbook' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▣';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'folder' WHERE slug = 'otherDocuments' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▥';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'layers' WHERE slug = 'other-session' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▤';
UPDATE public.portal_resource_categories SET icon_type = 'library', icon_value = 'cap' WHERE slug = 'degreeHandbook' AND icon_type = 'symbol' AND icon_value IS NULL AND icon = '▨';
INSERT INTO public.portal_migrations (migration_id) VALUES ('platform-schema-v42') ON CONFLICT DO NOTHING;
COMMIT;
