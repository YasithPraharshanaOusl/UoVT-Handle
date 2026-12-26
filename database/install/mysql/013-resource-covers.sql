SET NAMES utf8mb4;
SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='portal_resources' AND column_name='automatic_image_url'), 'SELECT 1', 'ALTER TABLE portal_resources ADD COLUMN automatic_image_url TEXT NULL');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='portal_resources' AND column_name='cover_status'), 'SELECT 1', 'ALTER TABLE portal_resources ADD COLUMN cover_status VARCHAR(16) NULL');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='portal_resources' AND column_name='cover_checked_at'), 'SELECT 1', 'ALTER TABLE portal_resources ADD COLUMN cover_checked_at DATETIME(3) NULL');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
INSERT IGNORE INTO portal_migrations (migration_id) VALUES ('platform-schema-v43');
