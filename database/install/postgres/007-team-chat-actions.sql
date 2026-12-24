ALTER TABLE public.portal_team_chat
    ADD COLUMN IF NOT EXISTS sender_key VARCHAR(180),
    ADD COLUMN IF NOT EXISTS conversation_key VARCHAR(24) NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

UPDATE public.portal_team_chat
SET conversation_key = 'general'
WHERE conversation_key IS NULL OR conversation_key = '';

CREATE INDEX IF NOT EXISTS portal_team_chat_conversation_created
    ON public.portal_team_chat (conversation_key, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS portal_team_chat_sender_created
    ON public.portal_team_chat (sender_key, created_at DESC, id DESC);

INSERT INTO public.portal_migrations (migration_id)
VALUES ('team-chat-actions-v1')
ON CONFLICT DO NOTHING;
