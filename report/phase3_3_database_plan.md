# Phase 3.3 — Database Plan

**Document Status:** PRE-IMPLEMENTATION ASSESSMENT  
**Prepared:** 2026-11-25

---

## 1. Current Schema State (Verified)

The local `cloudops_db` database (Docker MySQL 8.4, port 3307) has three applied migrations:

| Migration | Content |
|:---|:---|
| `001_initial.sql` | RBAC tables, `servers`, `monitored_services`, `incidents`, `monitoring_snapshots` |
| `002_security_and_seed.sql` | Security columns on `admin_users`/`user_sessions`; seeds roles, permissions, role_permissions |
| `003_live_monitoring.sql` | Adds `host_state`, `monitoring_source`, Puppet telemetry columns to `servers`; adds `perfdata`, `check_attempt`, `monitoring_source` to `monitored_services`; adds performance indexes |

---

## 2. Schema After Migration 003 (Current Production-Ready State)

### `servers` table (complete column list)
```sql
id                     INT AUTO_INCREMENT PRIMARY KEY
hostname               VARCHAR(64) NOT NULL UNIQUE
role                   VARCHAR(32) NOT NULL
host_state             ENUM('UP','DOWN','UNREACHABLE','UNKNOWN') DEFAULT 'UNKNOWN'
private_ip             VARCHAR(45) NOT NULL
public_ip              VARCHAR(45)
os                     VARCHAR(64)
cpu                    VARCHAR(32)
ram                    VARCHAR(32)
puppet_managed         BOOLEAN NOT NULL DEFAULT FALSE
monitoring_source      VARCHAR(32) NOT NULL DEFAULT 'mock'
puppet_last_run_at     DATETIME NULL
puppet_run_status      VARCHAR(32) NULL
puppet_changed_resources INT NOT NULL DEFAULT 0
puppet_failed_resources  INT NOT NULL DEFAULT 0
puppet_drift_detected  BOOLEAN NOT NULL DEFAULT FALSE
puppet_report_summary  TEXT NULL
telemetry_updated_at   DATETIME NULL
last_seen              TIMESTAMP NULL
created_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP
updated_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
```

### `monitored_services` table (complete column list)
```sql
id                     INT AUTO_INCREMENT PRIMARY KEY
server_id              INT NOT NULL (FK → servers.id)
name                   VARCHAR(64) NOT NULL
check_command          VARCHAR(128)
state                  ENUM('OK','WARNING','CRITICAL','UNKNOWN') DEFAULT 'UNKNOWN'
last_check             TIMESTAMP NULL
last_state_change      TIMESTAMP NULL
response_time_ms       INT
output                 TEXT
perfdata               TEXT NULL
check_attempt          INT NOT NULL DEFAULT 1
monitoring_source      VARCHAR(32) NOT NULL DEFAULT 'mock'
UNIQUE (server_id, name)
```

### `incidents` table
```sql
id                     INT AUTO_INCREMENT PRIMARY KEY
service_id             INT NOT NULL (FK → monitored_services.id)
severity               ENUM('LOW','MEDIUM','HIGH','CRITICAL') NOT NULL
status                 ENUM('OPEN','ACKNOWLEDGED','RESOLVED','CLOSED') DEFAULT 'OPEN'
detection_time         TIMESTAMP DEFAULT CURRENT_TIMESTAMP
acknowledgment_time    TIMESTAMP NULL
resolution_time        TIMESTAMP NULL
notes                  TEXT
```

### `monitoring_snapshots` table
```sql
id                     BIGINT AUTO_INCREMENT PRIMARY KEY
server_id              INT NOT NULL (FK → servers.id)
service_id             INT NOT NULL (FK → monitored_services.id)
captured_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP
state                  ENUM('OK','WARNING','CRITICAL','UNKNOWN') NOT NULL
response_time_ms       INT
INDEX (captured_at)
```

---

## 3. Missing Database Objects for Phase 3.3

### 3.1 `sync_error_logs` Table (New — Migration 004)

Purpose: Record every sync adapter failure with enough detail for debugging and alerting.

```sql
CREATE TABLE IF NOT EXISTS sync_error_logs (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  occurred_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  adapter       VARCHAR(32) NOT NULL,       -- 'nagios_live', 'puppet_live', 'mock'
  error_type    VARCHAR(64) NOT NULL,       -- 'CONNECTION_ERROR', 'PARSE_ERROR', 'AUTH_ERROR'
  error_message TEXT NOT NULL,
  INDEX (occurred_at),
  INDEX (adapter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 3.2 `monitoring_sync_history` Table (New — Migration 004)

Purpose: Record every sync run with its outcome, affected counts, and source. Enables dashboard "last synced at" display and trend analysis.

```sql
CREATE TABLE IF NOT EXISTS monitoring_sync_history (
  id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
  synced_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  triggered_by        ENUM('manual','scheduler') NOT NULL DEFAULT 'manual',
  user_id             INT NULL,                     -- NULL for scheduler-triggered
  monitoring_mode     VARCHAR(32) NOT NULL,
  servers_upserted    INT NOT NULL DEFAULT 0,
  services_upserted   INT NOT NULL DEFAULT 0,
  incidents_upserted  INT NOT NULL DEFAULT 0,
  snapshots_inserted  INT NOT NULL DEFAULT 0,
  duration_ms         INT NULL,
  status              ENUM('SUCCESS','PARTIAL','FAILED') NOT NULL DEFAULT 'SUCCESS',
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
  INDEX (synced_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 3.3 Missing Index on `monitoring_snapshots`

The existing `INDEX (captured_at)` is single-column. Metric queries filtering by `server_id` AND `captured_at` will benefit from a composite index:

```sql
CREATE INDEX idx_snapshots_server_time ON monitoring_snapshots (server_id, captured_at);
```

### 3.4 Missing `monitoring:sync` Permission in DB

The permission `monitoring:sync` is used by the sync endpoint but was not seeded in `002_security_and_seed.sql`. Verification required:

```sql
-- Check:
SELECT key_name FROM permissions WHERE key_name = 'monitoring:sync';
-- If missing, add:
INSERT IGNORE INTO permissions (key_name, description) VALUES ('monitoring:sync', 'Trigger monitoring data synchronization');
INSERT IGNORE INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p
  WHERE r.name IN ('SUPER_ADMIN', 'ADMIN') AND p.key_name = 'monitoring:sync';
```

---

## 4. Proposed Migration 004 (`004_phase3_3_telemetry.sql`)

```sql
-- 004_phase3_3_telemetry.sql
-- Phase 3.3: sync history, error logs, composite index

CREATE TABLE IF NOT EXISTS sync_error_logs (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  occurred_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  adapter       VARCHAR(32) NOT NULL,
  error_type    VARCHAR(64) NOT NULL,
  error_message TEXT NOT NULL,
  INDEX (occurred_at),
  INDEX (adapter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS monitoring_sync_history (
  id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
  synced_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  triggered_by        ENUM('manual','scheduler') NOT NULL DEFAULT 'manual',
  user_id             INT NULL,
  monitoring_mode     VARCHAR(32) NOT NULL,
  servers_upserted    INT NOT NULL DEFAULT 0,
  services_upserted   INT NOT NULL DEFAULT 0,
  incidents_upserted  INT NOT NULL DEFAULT 0,
  snapshots_inserted  INT NOT NULL DEFAULT 0,
  duration_ms         INT NULL,
  status              ENUM('SUCCESS','PARTIAL','FAILED') NOT NULL DEFAULT 'SUCCESS',
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE SET NULL,
  INDEX (synced_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Composite index for metric time-range queries
DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;
DELIMITER $$
CREATE PROCEDURE cloudops_add_idx_if_missing(
  IN tbl_name VARCHAR(64), IN idx_name VARCHAR(64), IN idx_cols VARCHAR(128)
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = tbl_name AND INDEX_NAME = idx_name
  ) THEN
    SET @ddl = CONCAT('CREATE INDEX `', idx_name, '` ON `', tbl_name, '` (', idx_cols, ')');
    PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;
CALL cloudops_add_idx_if_missing('monitoring_snapshots', 'idx_snapshots_server_time', 'server_id, captured_at');
DROP PROCEDURE IF EXISTS cloudops_add_idx_if_missing;

-- Seed monitoring:sync permission if missing
INSERT IGNORE INTO permissions (key_name, description)
  VALUES ('monitoring:sync', 'Trigger monitoring data synchronization');
INSERT IGNORE INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r, permissions p
  WHERE r.name IN ('SUPER_ADMIN', 'ADMIN') AND p.key_name = 'monitoring:sync';

INSERT IGNORE INTO schema_migrations (version) VALUES ('004_phase3_3_telemetry.sql');
```

---

## 5. Production MySQL (`appserver` — `172.31.39.58:3306`)

> [!IMPORTANT] The production MySQL on `appserver` does not yet have `cloudops_db`. Before Phase 3.3 implementation, the following must be executed with appropriate credentials on `172.31.39.58`:

```sql
CREATE DATABASE IF NOT EXISTS cloudops_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'cloudops_app'@'127.0.0.1' IDENTIFIED BY '<STRONG_PASSWORD>';
GRANT SELECT, INSERT, UPDATE, DELETE ON cloudops_db.* TO 'cloudops_app'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Then run all 4 migrations in order against `cloudops_db`.

---

## 6. EC2 Resource Constraints (from `infrastructure_inventory.local.md`)

| Resource | Management EC2 | Application EC2 |
|:---|:---|:---|
| RAM | 3.7 GiB (1 GB used by Puppet JVM) | 1.9 GiB |
| Disk | 19 GiB (≈16 GiB free) | 19 GiB (≈17 GiB free) |
| MySQL | Not present | MySQL 8.0.46, bound to private IP |
| Node.js | Not installed | Not installed |

> [!NOTE] The Application EC2 has only 1.9 GiB RAM. Running Node.js (Express backend) + MySQL concurrently will require careful memory management. Puppet Agent runs periodically and does not hold memory between runs.

---

## 7. Historical Snapshot Retention

| Scenario | Records per day (2 hosts × 11 services × 288 syncs/day at 5 min) | Approximate storage |
|:---|:---|:---|
| 5-minute sync, 30-day retention | ≈ 6,336 rows/day × 30 = 190,080 rows | ≈ 20–30 MB |
| 5-minute sync, 90-day retention | ≈ 570,240 rows | ≈ 60–90 MB |

No retention policy is currently implemented. A recommendation:

```sql
-- Purge snapshots older than 90 days (to be run weekly via cron):
DELETE FROM monitoring_snapshots WHERE captured_at < DATE_SUB(NOW(), INTERVAL 90 DAY);
```

---

## 8. Duplicate Prevention Strategy

| Table | Mechanism | Current State |
|:---|:---|:---|
| `servers` | `UNIQUE(hostname)` + `ON DUPLICATE KEY UPDATE` | ✅ Implemented |
| `monitored_services` | `UNIQUE(server_id, name)` + `ON DUPLICATE KEY UPDATE` | ✅ Implemented |
| `incidents` | `PRIMARY KEY(id)` + `ON DUPLICATE KEY UPDATE` | ✅ Implemented |
| `monitoring_snapshots` | No unique constraint — append-only | ⚠️ Each sync creates new rows; retention purge needed |
| `sync_error_logs` | Append-only | Acceptable |
| `monitoring_sync_history` | Append-only | Acceptable |
