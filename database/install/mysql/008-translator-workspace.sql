-- Translator Workspace: additive upgrade for existing MySQL 8.0+ / MariaDB 10.4+ databases.
-- Safe to run after 007-lecturer-workspace.sql and safe to re-run. No existing data is removed.
SET NAMES utf8mb4;

ALTER TABLE portal_sessions DROP CHECK portal_sessions_session_type_check;
ALTER TABLE portal_sessions ADD CONSTRAINT portal_sessions_session_type_check
    CHECK (session_type IN ('student','admin','developer','staff','manager','moderator','lecturer','translator'));

-- Translator workspace: independent accounts, assigned language batches and draft/review history.
CREATE TABLE IF NOT EXISTS `portal_translators` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(40) NOT NULL,
    `display_name` VARCHAR(80) NOT NULL,
    `email` VARCHAR(255) NULL,
    `password_salt` VARCHAR(64) NOT NULL,
    `password_hash` VARCHAR(128) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'active',
    `must_change_password` TINYINT(1) NOT NULL DEFAULT 1,
    `created_by` VARCHAR(80) NULL,
    `last_login_at` DATETIME(3) NULL,
    `deactivated_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `portal_translators_username_unique` (`username`),
    KEY `portal_translator_status_created` (`status`, `created_at`),
    CONSTRAINT `portal_translators_status_check` CHECK (`status` IN ('active','suspended','deactivated')),
    CONSTRAINT `portal_translators_name_check` CHECK (CHAR_LENGTH(TRIM(`display_name`)) BETWEEN 2 AND 80)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_translator_languages` (
    `translator_id` BIGINT NOT NULL,
    `language_code` VARCHAR(255) NOT NULL,
    `assigned_by` VARCHAR(80) NOT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`translator_id`, `language_code`),
    KEY `portal_translator_languages_lookup` (`language_code`, `translator_id`),
    CONSTRAINT `portal_translator_languages_translator_fkey` FOREIGN KEY (`translator_id`) REFERENCES `portal_translators` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_translator_languages_language_fkey` FOREIGN KEY (`language_code`) REFERENCES `portal_site_languages` (`code`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_translation_batches` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `translator_id` BIGINT NOT NULL,
    `language_code` VARCHAR(255) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `instructions` VARCHAR(2000) NOT NULL DEFAULT '',
    `due_date` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'open',
    `assigned_by` VARCHAR(80) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    KEY `portal_translation_batches_owner` (`translator_id`, `status`, `created_at`),
    KEY `portal_translation_batches_review` (`status`, `language_code`, `created_at`),
    CONSTRAINT `portal_translation_batches_translator_fkey` FOREIGN KEY (`translator_id`) REFERENCES `portal_translators` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_translation_batches_language_fkey` FOREIGN KEY (`language_code`) REFERENCES `portal_site_languages` (`code`) ON DELETE RESTRICT,
    CONSTRAINT `portal_translation_batches_title_check` CHECK (CHAR_LENGTH(TRIM(`title`)) BETWEEN 2 AND 160),
    CONSTRAINT `portal_translation_batches_instructions_check` CHECK (CHAR_LENGTH(`instructions`) <= 2000),
    CONSTRAINT `portal_translation_batches_status_check` CHECK (`status` IN ('open','closed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_translation_work` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `batch_id` BIGINT NOT NULL,
    `phrase_id` BIGINT NOT NULL,
    `translator_id` BIGINT NOT NULL,
    `language_code` VARCHAR(255) NOT NULL,
    `draft_text` VARCHAR(4000) NOT NULL DEFAULT '',
    `status` VARCHAR(30) NOT NULL DEFAULT 'assigned',
    `review_note` VARCHAR(1000) NOT NULL DEFAULT '',
    `revision_no` INT NOT NULL DEFAULT 0,
    `submitted_at` DATETIME(3) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reviewed_by` VARCHAR(80) NULL,
    `published_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `portal_translation_work_batch_phrase_unique` (`batch_id`, `phrase_id`),
    KEY `portal_translation_work_owner` (`translator_id`, `status`, `updated_at`),
    KEY `portal_translation_work_review` (`status`, `submitted_at`),
    CONSTRAINT `portal_translation_work_batch_fkey` FOREIGN KEY (`batch_id`) REFERENCES `portal_translation_batches` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_translation_work_phrase_fkey` FOREIGN KEY (`phrase_id`) REFERENCES `portal_translations` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_translation_work_translator_fkey` FOREIGN KEY (`translator_id`) REFERENCES `portal_translators` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_translation_work_language_fkey` FOREIGN KEY (`language_code`) REFERENCES `portal_site_languages` (`code`) ON DELETE RESTRICT,
    CONSTRAINT `portal_translation_work_status_check` CHECK (`status` IN ('assigned','in_progress','submitted','changes_requested','published')),
    CONSTRAINT `portal_translation_work_draft_length_check` CHECK (CHAR_LENGTH(`draft_text`) <= 4000),
    CONSTRAINT `portal_translation_work_review_note_check` CHECK (CHAR_LENGTH(`review_note`) <= 1000),
    CONSTRAINT `portal_translation_work_revision_check` CHECK (`revision_no` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_translation_revisions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `work_id` BIGINT NOT NULL,
    `revision_no` INT NOT NULL,
    `translation_text` VARCHAR(4000) NOT NULL,
    `state` VARCHAR(30) NOT NULL,
    `actor` VARCHAR(80) NOT NULL,
    `actor_role` VARCHAR(20) NOT NULL,
    `review_note` VARCHAR(1000) NOT NULL DEFAULT '',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `portal_translation_revisions_work_revision_unique` (`work_id`, `revision_no`),
    KEY `portal_translation_revisions_history` (`work_id`, `revision_no`),
    CONSTRAINT `portal_translation_revisions_work_fkey` FOREIGN KEY (`work_id`) REFERENCES `portal_translation_work` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_translation_revisions_number_check` CHECK (`revision_no` >= 1),
    CONSTRAINT `portal_translation_revisions_text_check` CHECK (CHAR_LENGTH(`translation_text`) <= 4000),
    CONSTRAINT `portal_translation_revisions_state_check` CHECK (`state` IN ('draft','submitted','changes_requested','published')),
    CONSTRAINT `portal_translation_revisions_actor_role_check` CHECK (`actor_role` IN ('translator','admin')),
    CONSTRAINT `portal_translation_revisions_note_check` CHECK (CHAR_LENGTH(`review_note`) <= 1000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


INSERT IGNORE INTO portal_migrations (migration_id, applied_at)
VALUES ('platform-schema-v41', CURRENT_TIMESTAMP(3));
