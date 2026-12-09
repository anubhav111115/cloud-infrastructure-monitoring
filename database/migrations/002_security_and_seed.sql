-- 002_security_and_seed.sql
-- Idempotent MySQL 8.4 migration:
-- 1. Creates schema_migrations tracking table
-- 2. Adds security & session-family columns to admin_users and user_sessions
-- 3. Seeds roles, permissions, and role_permissions

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO schema_migrations (version) VALUES ('001_initial.sql');

DROP PROCEDURE IF EXISTS cloudops_add_col_if_missing;
DELIMITER $$
CREATE PROCEDURE cloudops_add_col_if_missing(
  IN tbl_name VARCHAR(64),
  IN col_name VARCHAR(64),
  IN col_def VARCHAR(255)
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tbl_name
      AND COLUMN_NAME = col_name
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', tbl_name, '` ADD COLUMN `', col_name, '` ', col_def);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL cloudops_add_col_if_missing('admin_users', 'full_name', 'VARCHAR(100) NULL AFTER email');
CALL cloudops_add_col_if_missing('admin_users', 'email_verified', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER is_active');
CALL cloudops_add_col_if_missing('admin_users', 'failed_login_attempts', 'INT NOT NULL DEFAULT 0 AFTER email_verified');
CALL cloudops_add_col_if_missing('admin_users', 'locked_until', 'DATETIME NULL AFTER failed_login_attempts');
CALL cloudops_add_col_if_missing('admin_users', 'last_login_at', 'DATETIME NULL AFTER locked_until');
CALL cloudops_add_col_if_missing('admin_users', 'last_login_ip', 'VARCHAR(45) NULL AFTER last_login_at');

CALL cloudops_add_col_if_missing('user_sessions', 'session_family_id', 'CHAR(36) NULL AFTER user_id');
CALL cloudops_add_col_if_missing('user_sessions', 'revoked_reason', 'VARCHAR(64) NULL AFTER is_revoked');
CALL cloudops_add_col_if_missing('user_sessions', 'revoked_at', 'DATETIME NULL AFTER revoked_reason');

DROP PROCEDURE IF EXISTS cloudops_add_col_if_missing;

DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;
DELIMITER $$
CREATE PROCEDURE cloudops_add_idx_if_missing(
  IN tbl_name VARCHAR(64),
  IN idx_name VARCHAR(64),
  IN idx_cols VARCHAR(128)
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tbl_name
      AND INDEX_NAME = idx_name
  ) THEN
    SET @ddl = CONCAT('CREATE INDEX `', idx_name, '` ON `', tbl_name, '` (', idx_cols, ')');
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL cloudops_add_idx_if_missing('user_sessions', 'idx_user_sessions_family', 'session_family_id');
CALL cloudops_add_idx_if_missing('admin_users', 'idx_admin_users_locked_until', 'locked_until');

DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;

-- Seed system roles
INSERT IGNORE INTO roles (name) VALUES
  ('SUPER_ADMIN'),
  ('ADMIN'),
  ('VIEWER');

-- Seed permissions
INSERT IGNORE INTO permissions (key_name, description) VALUES
  ('dashboard:read', 'View dashboard and telemetry'),
  ('infrastructure:read', 'View servers and monitored services'),
  ('infrastructure:check', 'Trigger forced service checks'),
  ('infrastructure:remediate', 'Trigger Puppet remediation runs'),
  ('incidents:read', 'View incidents and post-mortems'),
  ('incidents:write', 'Acknowledge and resolve incidents'),
  ('audit:read', 'View audit and security logs'),
  ('users:read', 'View user directory and roles'),
  ('users:manage_viewer', 'Create and manage VIEWER accounts'),
  ('users:manage_admin', 'Create and manage ADMIN accounts'),
  ('users:manage_super', 'Manage SUPER_ADMIN accounts'),
  ('sessions:revoke', 'Revoke active user sessions'),
  ('settings:write', 'Configure system settings');

-- Seed role_permissions
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'SUPER_ADMIN';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
ON p.key_name IN (
  'dashboard:read',
  'infrastructure:read',
  'infrastructure:check',
  'incidents:read',
  'incidents:write',
  'audit:read',
  'users:read',
  'users:manage_viewer',
  'sessions:revoke'
)
WHERE r.name = 'ADMIN';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
ON p.key_name IN (
  'dashboard:read',
  'infrastructure:read',
  'incidents:read'
)
WHERE r.name = 'VIEWER';

INSERT IGNORE INTO schema_migrations (version) VALUES ('002_security_and_seed.sql');
