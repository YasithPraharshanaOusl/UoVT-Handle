-- OPTIONAL clean-up for a Supabase database that was created BEFORE the support chat moved to MongoDB.
-- Run it ONCE in Supabase > SQL Editor, only after the chat works with MongoDB.
-- It removes the old chat tables and the chat history stored in them (the history is NOT copied to MongoDB).
-- It does NOT touch portal_staff (support-team accounts), students, resources or sessions.

DROP TABLE IF EXISTS public.portal_handoffs;
DROP TABLE IF EXISTS public.portal_support_messages;
DROP TABLE IF EXISTS public.portal_support_conversations;
DROP TABLE IF EXISTS public.portal_support_kb;
DROP TABLE IF EXISTS public.portal_support_canned;
DROP TABLE IF EXISTS public.portal_support_misses;
