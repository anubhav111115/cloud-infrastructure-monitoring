-- 004_phase3_3_telemetry.sql
-- Idempotent MySQL 8.4 migration for Phase 3.3 telemetry synchronization,
-- error logging, sync history audit, composite indexing, and permission verification.

-- 1. Create sync_error_logs table
CREATE TABLE IF NOT EXISTS sync_error_logs (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  occurred_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  adapter       VARCHAR(32) NOT NULL,
  error_type    VARCHAR(64) NOT NULL,
  error_message TEXT NOT NULL,
  INDEX idx_sync_err_occurred_at (occurred_at),
  INDEX idx_sync_err_adapter (adapter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. Create monitoring_sync_history table
CREATE TABLE IF NOT EXISTS monitoring_sync_history (
  id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
  synced_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  triggered_by        ENUM('manual', 'scheduler') NOT NULL DEFAULT 'manual',
  user_id             INT NULL,
  monitoring_mode     VARCHAR(32) NOT NULL,
  servers_upserted    INT NOT NULL DEFAULT 0,
  services_upserted   INT NOT NULL DEFAULT 0,
  incidents_upserted  INT NOT NULL DEFAULT 0,
  snapshots_inserted  INT NOT NULL DEFAULT 0,
  duration_ms         INT NULL,
  status              ENUM('SUCCESS', 'PARTIAL', 'FAILED') NOT NULL DEFAULT 'SUCCESS',
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
  INDEX idx_sync_history_synced_at (synced_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. Composite index on monitoring_snapshots (server_id, captured_at)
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

CALL cloudops_add_idx_if_missing('monitoring_snapshots', 'idx_snapshots_server_time', 'server_id, captured_at');

DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;

-- 4. Seed monitoring:sync and infrastructure:remediate permissions if missing
INSERT IGNORE INTO permissions (key_name, description) VALUES
  ('monitoring:sync', 'Trigger monitoring data synchronization'),
  ('infrastructure:remediate', 'Trigger Puppet remediation runs');

-- Grant monitoring:sync to SUPER_ADMIN and ADMIN
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'SUPER_ADMIN'
  AND p.key_name IN ('monitoring:sync', 'infrastructure:remediate');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
ON p.key_name IN ('monitoring:sync', 'infrastructure:remediate')
WHERE r.name = 'ADMIN';

-- 5. Record migration in schema_migrations
INSERT IGNORE INTO schema_migrations (version) VALUES ('004_phase3_3_telemetry.sql');
