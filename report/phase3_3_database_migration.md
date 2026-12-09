# Phase 3.3 — Database Migration Documentation

**Migration:** `database/migrations/004_phase3_3_telemetry.sql`  
**Applied Container:** `cloudops-mysql-test` (MySQL 8.4 on port 3307)  
**Status:** MIGRATED & VERIFIED  

---

## 1. Migration Purpose & Scope

Migration 004 extends the MySQL database schema to support:
1. Historical tracking of every synchronization attempt (`monitoring_sync_history`).
2. Centralized, sanitized logging of adapter and sync errors (`sync_error_logs`).
3. Performance optimization for time-series metric queries via composite indexing on `monitoring_snapshots`.
4. Role-based access control (RBAC) permission seeding for `monitoring:sync` and `infrastructure:remediate`.

All DDL operations are **non-destructive, safe, and idempotent**, preserving existing data, sessions, and tables.

---

## 2. DDL Specifications

### 2.1 `sync_error_logs` Table
```sql
CREATE TABLE IF NOT EXISTS sync_error_logs (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  occurred_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  adapter       VARCHAR(32) NOT NULL,
  error_type    VARCHAR(64) NOT NULL,
  error_message TEXT NOT NULL,
  INDEX idx_sync_err_occurred_at (occurred_at),
  INDEX idx_sync_err_adapter (adapter)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 2.2 `monitoring_sync_history` Table
```sql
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
```

### 2.3 Composite Index on `monitoring_snapshots`
Applied using an idempotent stored procedure checking `INFORMATION_SCHEMA.STATISTICS`:
```sql
CREATE INDEX idx_snapshots_server_time ON monitoring_snapshots (server_id, captured_at);
```
Accelerates multi-series queries filtering historical metrics by server across specific time windows (e.g. 1 hour, 24 hours, 7 days).

### 2.4 RBAC Permission Verification
Seeds `monitoring:sync` and `infrastructure:remediate` into `permissions` if not already present, and maps `monitoring:sync` to `SUPER_ADMIN` and `ADMIN` roles.

---

## 3. Verification & Execution Evidence

Executed against `cloudops-mysql-test`:
```bash
docker exec -i cloudops-mysql-test mysql -u cloudops_app -p08f32c6faae34c59dd6750b91bf239bd cloudops_db -e "SELECT * FROM schema_migrations;"
```
Output:
```
version                     applied_at
001_initial.sql             2026-11-25 05:29:00
002_security_and_seed.sql   2026-11-25 05:29:01
003_live_monitoring.sql     2026-11-25 10:30:08
004_phase3_3_telemetry.sql  2026-11-25 10:26:03
```

Table verification:
```
Tables_in_cloudops_db (%sync%)
monitoring_sync_history
sync_error_logs
```
All constraints and indexes verified intact.
