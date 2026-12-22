-- Private Support Team room, separate from Admin/Developer and student conversations.
CREATE TABLE IF NOT EXISTS portal_support_group_messages (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    sender_key VARCHAR(80) NOT NULL,
    sender_role VARCHAR(16) NOT NULL CHECK (sender_role IN ('admin','manager','support')),
    sender_name VARCHAR(120) NOT NULL,
    body TEXT NOT NULL CHECK (CHAR_LENGTH(body) BETWEEN 1 AND 2000),
    client_key VARCHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY support_group_send_once (sender_key,client_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS portal_support_group_reads (
    member_key VARCHAR(80) PRIMARY KEY,
    read_through_id BIGINT NOT NULL DEFAULT 0 CHECK (read_through_id >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO portal_support_group_reads (member_key) VALUES ('room-write-lock');
INSERT IGNORE INTO portal_migrations (migration_id, applied_at) VALUES ('support-group-v1', CURRENT_TIMESTAMP(3));
