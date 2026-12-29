-- Run once in the Supabase SQL editor. Adds two tables only. Undo: DROP TABLE public.portal_missing_phrase_state, public.portal_missing_phrases;
CREATE TABLE IF NOT EXISTS public.portal_missing_phrases (
    key_hash CHAR(64) PRIMARY KEY, source_text TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', occurrences INTEGER NOT NULL DEFAULT 1,
    ignore_reason TEXT, updated_by TEXT, first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW());
ALTER TABLE public.portal_missing_phrases ADD COLUMN IF NOT EXISTS template_key TEXT NOT NULL DEFAULT '';
ALTER TABLE public.portal_missing_phrases ENABLE ROW LEVEL SECURITY;
-- Per-language ignore and verification.
CREATE TABLE IF NOT EXISTS public.portal_missing_phrase_state (
    key_hash CHAR(64) NOT NULL REFERENCES public.portal_missing_phrases(key_hash) ON DELETE CASCADE, language_code TEXT NOT NULL,
    ignore_reason TEXT, verified_text TEXT, updated_by TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (key_hash, language_code));
ALTER TABLE public.portal_missing_phrase_state ENABLE ROW LEVEL SECURITY;

-- Indexes for queue sort and work-state lookup; no public access policies are added.
CREATE INDEX IF NOT EXISTS portal_missing_phrases_source_sort ON public.portal_missing_phrases (source_text, key_hash);
CREATE INDEX IF NOT EXISTS portal_missing_phrases_template_key ON public.portal_missing_phrases (template_key);
CREATE INDEX IF NOT EXISTS portal_translation_work_queue_lookup ON public.portal_translation_work (phrase_id, language_code, updated_at DESC, id DESC);
