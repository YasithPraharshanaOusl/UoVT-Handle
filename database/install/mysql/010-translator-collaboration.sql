CREATE TABLE IF NOT EXISTS portal_translation_glossary (
    language_code VARCHAR(255) NOT NULL,
    term_key VARCHAR(120) NOT NULL,
    source_term VARCHAR(120) NOT NULL,
    target_term VARCHAR(200) NOT NULL,
    PRIMARY KEY (language_code, term_key),
    FOREIGN KEY (language_code) REFERENCES portal_site_languages(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_translation_messages (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    translator_id BIGINT,
    phrase_id BIGINT,
    batch_id BIGINT,
    language_code VARCHAR(255),
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('question','work','extension','notice')),
    body VARCHAR(2000) NOT NULL,
    reply VARCHAR(2000),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    replied_at DATETIME(3),
    KEY portal_translation_messages_owner (translator_id, id),
    FOREIGN KEY (translator_id) REFERENCES portal_translators(id) ON DELETE CASCADE,
    FOREIGN KEY (phrase_id) REFERENCES portal_translations(id) ON DELETE SET NULL,
    FOREIGN KEY (batch_id) REFERENCES portal_translation_batches(id) ON DELETE SET NULL,
    FOREIGN KEY (language_code) REFERENCES portal_site_languages(code) ON DELETE CASCADE,
    CHECK ((kind = 'notice') = (translator_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_translation_notes (
    translator_id BIGINT NOT NULL,
    phrase_id BIGINT NOT NULL,
    language_code VARCHAR(255) NOT NULL,
    body VARCHAR(2000) NOT NULL,
    PRIMARY KEY (translator_id, phrase_id, language_code),
    FOREIGN KEY (translator_id) REFERENCES portal_translators(id) ON DELETE CASCADE,
    FOREIGN KEY (phrase_id) REFERENCES portal_translations(id) ON DELETE CASCADE,
    FOREIGN KEY (language_code) REFERENCES portal_site_languages(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS portal_translation_guides (
    language_code VARCHAR(255) NOT NULL PRIMARY KEY,
    body VARCHAR(4000) NOT NULL,
    FOREIGN KEY (language_code) REFERENCES portal_site_languages(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO portal_migrations (migration_id, applied_at) VALUES ('translator-collaboration-v1', CURRENT_TIMESTAMP(3));
