-- Management Workspace upgrade for existing MySQL 8 / MariaDB installs.
-- The base schema is generated from PostgreSQL; this file applies only the additive role/session constraint update.
ALTER TABLE portal_staff
    DROP CONSTRAINT portal_staff_role_check,
    ADD CONSTRAINT portal_staff_role_check
        CHECK (role IN ('admin', 'developer', 'support', 'manager'));

ALTER TABLE portal_sessions
    DROP CONSTRAINT portal_sessions_session_type_check,
    ADD CONSTRAINT portal_sessions_session_type_check
        CHECK (session_type IN ('student', 'admin', 'developer', 'staff', 'manager', 'moderator', 'lecturer', 'translator'));
