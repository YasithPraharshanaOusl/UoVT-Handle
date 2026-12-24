-- Additive migration. Existing messages and role conversations are retained.
ALTER TABLE public.portal_team_chat
    ADD COLUMN IF NOT EXISTS reply_to BIGINT REFERENCES public.portal_team_chat(id);

CREATE TABLE IF NOT EXISTS public.portal_team_chat_reads (
    account_key VARCHAR(64) NOT NULL,
    conversation_key VARCHAR(24) NOT NULL,
    last_read_id BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (account_key, conversation_key)
);
CREATE TABLE IF NOT EXISTS public.portal_team_chat_bookmarks (
    account_key VARCHAR(64) NOT NULL,
    message_id BIGINT NOT NULL REFERENCES public.portal_team_chat(id) ON DELETE CASCADE,
    PRIMARY KEY (account_key, message_id)
);
CREATE TABLE IF NOT EXISTS public.portal_team_chat_pins (
    conversation_key VARCHAR(24) PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES public.portal_team_chat(id) ON DELETE CASCADE
);
ALTER TABLE public.portal_team_chat_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_team_chat_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_team_chat_pins ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS portal_team_chat_room_id_live ON public.portal_team_chat (conversation_key, id DESC) WHERE deleted_at IS NULL;
INSERT INTO public.portal_migrations (migration_id) VALUES ('team-chat-workflow') ON CONFLICT DO NOTHING;
