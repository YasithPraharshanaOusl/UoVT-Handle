-- Repeatable upgrade for databases created before flexible degree durations and semester codes.
-- setup:db runs this after the schema and seed files; it is also safe to import manually.
SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_duration_years_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CONSTRAINT portal_degree_courses_duration_years_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_semesters_per_year_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CONSTRAINT portal_degree_courses_semesters_per_year_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_study_plan_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CONSTRAINT portal_degree_courses_study_plan_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_users'
              AND constraint_name = 'portal_users_current_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_users DROP CONSTRAINT portal_users_current_semester_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_resources'
              AND constraint_name = 'portal_resources_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_resources DROP CONSTRAINT portal_resources_semester_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
                  AND constraint_name = 'portal_degree_courses_duration_years_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses ADD CONSTRAINT portal_degree_courses_duration_years_check CHECK (duration_years IS NULL OR duration_years BETWEEN 1 AND 6)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
                  AND constraint_name = 'portal_degree_courses_semesters_per_year_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses ADD CONSTRAINT portal_degree_courses_semesters_per_year_check CHECK (semesters_per_year BETWEEN 1 AND 6)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
                  AND constraint_name = 'portal_degree_courses_study_plan_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses ADD CONSTRAINT portal_degree_courses_study_plan_check CHECK (duration_years IS NULL OR duration_years * semesters_per_year <= 24)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_users'
                  AND constraint_name = 'portal_users_current_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_users ADD CONSTRAINT portal_users_current_semester_check CHECK (current_semester BETWEEN 1 AND 25)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_resources'
                  AND constraint_name = 'portal_resources_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_resources ADD CONSTRAINT portal_resources_semester_check CHECK (semester IS NULL OR semester BETWEEN 0 AND 25)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

-- Study period name (NULL = Semester) and representative submissions for any period.
SET @q = IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'portal_degree_courses' AND column_name = 'term_label') = 0,
    'ALTER TABLE portal_degree_courses ADD COLUMN term_label VARCHAR(30) NULL', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;
SET @q = IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = DATABASE() AND table_name = 'portal_representative_submissions' AND constraint_name = 'portal_representative_submissions_period') > 0,
    'ALTER TABLE portal_representative_submissions DROP CONSTRAINT portal_representative_submissions_period', 'SELECT 1');
PREPARE s FROM @q; EXECUTE s; DEALLOCATE PREPARE s;
ALTER TABLE portal_representative_submissions ADD CONSTRAINT portal_representative_submissions_period CHECK (semester BETWEEN 0 AND 25);
INSERT IGNORE INTO portal_migrations (migration_id) VALUES ('platform-schema-v38');
