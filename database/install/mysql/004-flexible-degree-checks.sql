-- Repeatable upgrade for databases created before flexible degree durations and semester codes.
-- setup:db runs this after the schema and seed files; it is also safe to import manually.
SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_duration_years_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CHECK portal_degree_courses_duration_years_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_semesters_per_year_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CHECK portal_degree_courses_semesters_per_year_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
              AND constraint_name = 'portal_degree_courses_study_plan_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses DROP CHECK portal_degree_courses_study_plan_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_users'
              AND constraint_name = 'portal_users_current_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_users DROP CHECK portal_users_current_semester_check',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    EXISTS (SELECT 1 FROM information_schema.table_constraints
            WHERE constraint_schema = DATABASE() AND table_name = 'portal_resources'
              AND constraint_name = 'portal_resources_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_resources DROP CHECK portal_resources_semester_check',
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
    'ALTER TABLE portal_degree_courses ADD CONSTRAINT portal_degree_courses_semesters_per_year_check CHECK (semesters_per_year BETWEEN 1 AND 4)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_degree_courses'
                  AND constraint_name = 'portal_degree_courses_study_plan_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_degree_courses ADD CONSTRAINT portal_degree_courses_study_plan_check CHECK (duration_years IS NULL OR duration_years * semesters_per_year <= 16)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_users'
                  AND constraint_name = 'portal_users_current_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_users ADD CONSTRAINT portal_users_current_semester_check CHECK (current_semester BETWEEN 1 AND 17)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;

SET @ullms_ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.table_constraints
                WHERE constraint_schema = DATABASE() AND table_name = 'portal_resources'
                  AND constraint_name = 'portal_resources_semester_check' AND constraint_type = 'CHECK'),
    'ALTER TABLE portal_resources ADD CONSTRAINT portal_resources_semester_check CHECK (semester IS NULL OR semester BETWEEN 0 AND 17)',
    'SELECT 1'
);
PREPARE ullms_migration FROM @ullms_ddl;
EXECUTE ullms_migration;
DEALLOCATE PREPARE ullms_migration;
