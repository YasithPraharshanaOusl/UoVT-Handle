-- Existing deployments: restore the complete role allowlist without rewriting sessions.
BEGIN;
ALTER TABLE public.portal_sessions DROP CONSTRAINT IF EXISTS portal_sessions_session_type_check;
ALTER TABLE public.portal_sessions ADD CONSTRAINT portal_sessions_session_type_check
    CHECK (session_type IN ('student', 'admin', 'developer', 'staff', 'manager', 'moderator', 'lecturer', 'translator'));
COMMIT;
