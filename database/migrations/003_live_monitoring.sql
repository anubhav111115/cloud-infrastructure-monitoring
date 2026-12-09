-- 003_live_monitoring.sql
-- Idempotent MySQL 8.4 migration for Phase 3.1 monitoring persistence (Nagios + Puppet)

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

-- Servers: host state, monitoring source, and Puppet telemetry fields
CALL cloudops_add_col_if_missing('servers', 'host_state', "ENUM('UP','DOWN','UNREACHABLE','UNKNOWN') NOT NULL DEFAULT 'UNKNOWN' AFTER role");
CALL cloudops_add_col_if_missing('servers', 'monitoring_source', "VARCHAR(32) NOT NULL DEFAULT 'mock' AFTER puppet_managed");
CALL cloudops_add_col_if_missing('servers', 'puppet_last_run_at', 'DATETIME NULL AFTER monitoring_source');
CALL cloudops_add_col_if_missing('servers', 'puppet_run_status', 'VARCHAR(32) NULL AFTER puppet_last_run_at');
CALL cloudops_add_col_if_missing('servers', 'puppet_changed_resources', 'INT NOT NULL DEFAULT 0 AFTER puppet_run_status');
CALL cloudops_add_col_if_missing('servers', 'puppet_failed_resources', 'INT NOT NULL DEFAULT 0 AFTER puppet_changed_resources');
CALL cloudops_add_col_if_missing('servers', 'puppet_drift_detected', 'BOOLEAN NOT NULL DEFAULT FALSE AFTER puppet_failed_resources');
CALL cloudops_add_col_if_missing('servers', 'puppet_report_summary', 'TEXT NULL AFTER puppet_drift_detected');
CALL cloudops_add_col_if_missing('servers', 'telemetry_updated_at', 'DATETIME NULL AFTER puppet_report_summary');

-- Monitored services: perfdata, check_attempt, monitoring_source
CALL cloudops_add_col_if_missing('monitored_services', 'perfdata', 'TEXT NULL AFTER output');
CALL cloudops_add_col_if_missing('monitored_services', 'check_attempt', 'INT NOT NULL DEFAULT 1 AFTER perfdata');
CALL cloudops_add_col_if_missing('monitored_services', 'monitoring_source', "VARCHAR(32) NOT NULL DEFAULT 'mock' AFTER check_attempt");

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

CALL cloudops_add_idx_if_missing('servers', 'idx_servers_monitoring_source', 'monitoring_source');
CALL cloudops_add_idx_if_missing('monitored_services', 'idx_services_state', 'state');
CALL cloudops_add_idx_if_missing('incidents', 'idx_incidents_service_status', 'service_id, status');

DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;

INSERT IGNORE INTO schema_migrations (version) VALUES ('003_live_monitoring.sql');
