-- Moderator Workspace: additive schema for MySQL 8.0+ / MariaDB 10.4+.
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS portal_moderator_types (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1, created_by VARCHAR(100) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 name_key VARCHAR(190) GENERATED ALWAYS AS (LOWER(LEFT(TRIM(name),190))) STORED,
 UNIQUE KEY portal_moderator_types_name_unique (name_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderators (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, username VARCHAR(40) NOT NULL UNIQUE, display_name VARCHAR(120) NOT NULL,
 email VARCHAR(254), password_salt VARCHAR(64) NOT NULL, password_hash VARCHAR(128) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'active', must_change_password TINYINT(1) NOT NULL DEFAULT 1,
 created_by VARCHAR(100) NOT NULL, last_login_at DATETIME(3), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), deactivated_at DATETIME(3),
 KEY portal_moderators_status_idx (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderator_type_assignments (
 moderator_id BIGINT NOT NULL, type_id BIGINT NOT NULL, assigned_by VARCHAR(100) NOT NULL,
 assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (moderator_id,type_id),
 KEY portal_moderator_type_assignments_type_idx (type_id,moderator_id),
 CONSTRAINT portal_moderator_type_assignments_moderator_fk FOREIGN KEY (moderator_id) REFERENCES portal_moderators(id) ON DELETE CASCADE,
 CONSTRAINT portal_moderator_type_assignments_type_fk FOREIGN KEY (type_id) REFERENCES portal_moderator_types(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderator_responsibilities (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, moderator_id BIGINT NOT NULL, workstream VARCHAR(20) NOT NULL,
 scope_json JSON NOT NULL, active TINYINT(1) NOT NULL DEFAULT 1, assigned_by VARCHAR(100) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), UNIQUE KEY portal_moderator_responsibility_unique (moderator_id,workstream),
 CONSTRAINT portal_moderator_responsibilities_moderator_fk FOREIGN KEY (moderator_id) REFERENCES portal_moderators(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderator_permissions (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, moderator_id BIGINT NOT NULL, capability VARCHAR(80) NOT NULL,
 scope_json JSON NOT NULL, granted_by VARCHAR(100) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY portal_moderator_permission_unique (moderator_id,capability), KEY portal_moderator_permissions_lookup_idx (moderator_id,capability),
 CONSTRAINT portal_moderator_permissions_moderator_fk FOREIGN KEY (moderator_id) REFERENCES portal_moderators(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderator_escalations (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, moderator_id BIGINT NOT NULL, category VARCHAR(20) NOT NULL,
 related_id VARCHAR(100), title VARCHAR(180) NOT NULL, explanation TEXT NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'open',
 manager_note TEXT, manager_by VARCHAR(100), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), KEY portal_moderator_escalations_queue_idx (status,created_at),
 CONSTRAINT portal_moderator_escalations_moderator_fk FOREIGN KEY (moderator_id) REFERENCES portal_moderators(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_moderator_audit (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, actor VARCHAR(100) NOT NULL, actor_role VARCHAR(20) NOT NULL,
 action VARCHAR(100) NOT NULL, target_type VARCHAR(60) NOT NULL, target_id VARCHAR(100),
 details_json JSON NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY portal_moderator_audit_recent_idx (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE portal_sessions DROP CHECK portal_sessions_session_type_check;
ALTER TABLE portal_sessions ADD CONSTRAINT portal_sessions_session_type_check CHECK (session_type IN ('student','admin','developer','staff','manager','moderator','lecturer','translator'));
