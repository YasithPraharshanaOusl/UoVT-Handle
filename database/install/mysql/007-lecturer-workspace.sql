-- Lecturer Workspace: additive upgrade for existing MySQL 8.0+ / MariaDB 10.4+ databases.
-- Fresh installs also receive these tables from 002-schema.sql; IF NOT EXISTS keeps this upgrade safe to re-run.
SET NAMES utf8mb4;

ALTER TABLE portal_sessions DROP CHECK portal_sessions_session_type_check;
ALTER TABLE portal_sessions ADD CONSTRAINT portal_sessions_session_type_check
    CHECK (session_type IN ('student','admin','developer','staff','manager','moderator','lecturer','translator'));

CREATE TABLE IF NOT EXISTS `portal_lecturers` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(80) NOT NULL,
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
    UNIQUE KEY `portal_lecturers_username_unique` (`username`),
    KEY `portal_lecturers_status_created` (`status`, `created_at`),
    CONSTRAINT `portal_lecturers_status_check` CHECK (`status` IN ('active','suspended','deactivated')),
    CONSTRAINT `portal_lecturers_name_check` CHECK (CHAR_LENGTH(TRIM(`display_name`)) BETWEEN 1 AND 80)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_lecturer_assignments` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `lecturer_id` BIGINT NOT NULL,
    `department_id` BIGINT NOT NULL,
    `degree_course_id` BIGINT NULL,
    `active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_by` VARCHAR(80) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    KEY `portal_lecturer_assignments_owner` (`lecturer_id`, `active`),
    KEY `portal_lecturer_assignments_scope` (`department_id`, `degree_course_id`),
    CONSTRAINT `portal_lecturer_assignments_lecturer_fkey` FOREIGN KEY (`lecturer_id`) REFERENCES `portal_lecturers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_lecturer_assignments_department_fkey` FOREIGN KEY (`department_id`) REFERENCES `portal_departments` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_lecturer_assignments_course_fkey` FOREIGN KEY (`degree_course_id`) REFERENCES `portal_degree_courses` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_lecturer_link_sets` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `lecturer_id` BIGINT NOT NULL,
    `public_id` VARCHAR(40) NOT NULL,
    `current_revision_id` BIGINT NULL,
    `published_revision_id` BIGINT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'draft',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `portal_lecturer_link_sets_public_id` (`public_id`),
    KEY `portal_lecturer_link_sets_owner_updated` (`lecturer_id`, `updated_at`),
    KEY `portal_lecturer_link_sets_status` (`status`, `updated_at`),
    CONSTRAINT `portal_lecturer_link_sets_lecturer_fkey` FOREIGN KEY (`lecturer_id`) REFERENCES `portal_lecturers` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_lecturer_link_sets_status_check` CHECK (`status` IN ('draft','pending','published','changes_requested','archived'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_lecturer_link_set_revisions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `set_id` BIGINT NOT NULL,
    `revision_no` INT NOT NULL,
    `assignment_id` BIGINT NULL,
    `department_id` BIGINT NOT NULL,
    `degree_course_id` BIGINT NULL,
    `title` VARCHAR(160) NOT NULL,
    `description` VARCHAR(1000) NOT NULL DEFAULT '',
    `subject_title` VARCHAR(160) NOT NULL,
    `category` VARCHAR(255) NOT NULL,
    `semester` SMALLINT NOT NULL,
    `batch` VARCHAR(20) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'draft',
    `review_note` VARCHAR(500) NOT NULL DEFAULT '',
    `submitted_at` DATETIME(3) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reviewed_by` VARCHAR(80) NULL,
    `resource_id` BIGINT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    UNIQUE KEY `portal_lecturer_link_revisions_number` (`set_id`, `revision_no`),
    KEY `portal_lecturer_link_revisions_status` (`status`, `submitted_at`),
    KEY `portal_lecturer_link_revisions_resource` (`resource_id`),
    CONSTRAINT `portal_lecturer_link_revisions_set_fkey` FOREIGN KEY (`set_id`) REFERENCES `portal_lecturer_link_sets` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_lecturer_link_revisions_assignment_fkey` FOREIGN KEY (`assignment_id`) REFERENCES `portal_lecturer_assignments` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_lecturer_link_revisions_department_fkey` FOREIGN KEY (`department_id`) REFERENCES `portal_departments` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_lecturer_link_revisions_course_fkey` FOREIGN KEY (`degree_course_id`) REFERENCES `portal_degree_courses` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `portal_lecturer_link_revisions_resource_fkey` FOREIGN KEY (`resource_id`) REFERENCES `portal_resources` (`id`) ON DELETE SET NULL,
    CONSTRAINT `portal_lecturer_link_revisions_number_check` CHECK (`revision_no` >= 1),
    CONSTRAINT `portal_lecturer_link_revisions_period_check` CHECK (`semester` BETWEEN 0 AND 25),
    CONSTRAINT `portal_lecturer_link_revisions_status_check` CHECK (`status` IN ('draft','pending','published','changes_requested','archived'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `portal_lecturer_link_set_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `revision_id` BIGINT NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `description` VARCHAR(300) NOT NULL DEFAULT '',
    `url` TEXT NOT NULL,
    `link_type` VARCHAR(20) NOT NULL DEFAULT 'default',
    `sort_order` INT NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    KEY `portal_lecturer_link_items_revision` (`revision_id`, `sort_order`, `id`),
    CONSTRAINT `portal_lecturer_link_items_revision_fkey` FOREIGN KEY (`revision_id`) REFERENCES `portal_lecturer_link_set_revisions` (`id`) ON DELETE CASCADE,
    CONSTRAINT `portal_lecturer_link_items_url_check` CHECK (`url` LIKE 'https://%'),
    CONSTRAINT `portal_lecturer_link_items_type_check` CHECK (`link_type` IN ('yt','telegram','drive','whatsapp','default')),
    CONSTRAINT `portal_lecturer_link_items_label_check` CHECK (CHAR_LENGTH(TRIM(`label`)) BETWEEN 1 AND 120)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
