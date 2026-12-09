# Phase 3.3 — Production Database Preparation & Migration Plan

**Host:** Application EC2 (`172.31.39.58:3306`)  
**Engine:** MySQL Server 8.0.46 (Ubuntu Linux)  
**Status:** FULLY PREPARED — AWAITING EXPLICIT APPROVAL TO EXECUTE  

---

## 1. Baseline Audit & Production Gap

In previous infrastructure verification, MySQL was confirmed running on Application EC2 (`172.31.39.58:3306`) managed via Puppet with binding restricted to the private network.
- **Current State:** The production database `cloudops_db` does **not yet exist** on the live Application EC2 MySQL instance.
- **Goal:** Initialize `cloudops_db`, configure least-privilege service credentials, apply schema migrations 001 through 004 in sequential order, and verify integrity.

---

## 2. Production Database & User Provisioning

Run on Application EC2 as root:
```bash
sudo mysql -u root << 'EOF'
-- 1. Create dedicated UTF-8 database
CREATE DATABASE IF NOT EXISTS cloudops_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- 2. Create unprivileged application user restricted to localhost/127.0.0.1
CREATE USER IF NOT EXISTS 'cloudops_app'@'127.0.0.1'
  IDENTIFIED BY '<STRONG_PRODUCTION_PASSWORD_HERE>';

-- 3. Grant least-privilege DML and DDL permissions
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON cloudops_db.* TO 'cloudops_app'@'127.0.0.1';

FLUSH PRIVILEGES;
EOF
```

---

## 3. Migration Sequence & Pre-Deployment Backup

### 3.1 Pre-Migration Backup Strategy
Although `cloudops_db` is being newly provisioned, standard DevOps procedure requires backing up any existing schema prior to migration runs:
```bash
# Backup command
mysqldump -u root -p cloudops_db > /opt/cloudops/backups/cloudops_db_pre_migration_$(date +%Y%m%d_%H%M%S).sql
```

### 3.2 Sequential Migration Execution Order
Migrations must be executed in strict numerical sequence using `mysql`:

1. **`001_initial.sql`:**
   - Creates RBAC tables: `roles`, `permissions`, `role_permissions`.
   - Creates core identity tables: `admin_users`, `user_sessions`, `login_attempts`, `password_reset_tokens`, `email_verification_tokens`, `activity_logs`.
   - Creates core monitoring tables: `servers`, `monitored_services`, `incidents`, `monitoring_snapshots`.
2. **`002_security_and_seed.sql`:**
   - Creates `schema_migrations` tracking table.
   - Adds security & token family columns (`failed_login_attempts`, `locked_until`, `session_family_id`, etc.).
   - Seeds system roles (`SUPER_ADMIN`, `ADMIN`, `VIEWER`) and core permissions.
3. **`003_live_monitoring.sql`:**
   - Adds Nagios & Puppet telemetry columns to `servers` (`host_state`, `monitoring_source`, `puppet_last_run_at`, `puppet_run_status`, `puppet_drift_detected`, etc.).
   - Adds `perfdata` and `check_attempt` to `monitored_services`.
   - Adds performance indexes.
4. **`004_phase3_3_telemetry.sql`:**
   - Creates `sync_error_logs` and `monitoring_sync_history`.
   - Adds composite index `idx_snapshots_server_time` on `monitoring_snapshots(server_id, captured_at)`.
   - Verifies and seeds `monitoring:sync` permission.

### Execution Commands:
```bash
cd /opt/cloudops/backend/database/migrations
mysql -u cloudops_app -p cloudops_db < ../001_initial.sql
mysql -u cloudops_app -p cloudops_db < 002_security_and_seed.sql
mysql -u cloudops_app -p cloudops_db < 003_live_monitoring.sql
mysql -u cloudops_app -p cloudops_db < 004_phase3_3_telemetry.sql
```

---

## 4. Post-Migration Verification Query

```bash
mysql -u cloudops_app -p cloudops_db -e "
SELECT version, applied_at FROM schema_migrations ORDER BY applied_at ASC;
SHOW TABLES;
SELECT count(*) as roles_count FROM roles;
SELECT count(*) as perms_count FROM permissions;
"
```

Expected output:
- `schema_migrations` contains all 4 versions (`001_initial.sql`, `002_security_and_seed.sql`, `003_live_monitoring.sql`, `004_phase3_3_telemetry.sql`).
- All 16 production tables exist.
- 3 roles and 14 permissions seeded.

---

## 5. Rollback Limitations & Data Recovery Plan

- **Additive Changes:** Migrations 003 and 004 are purely additive and do not alter or destroy existing data structures.
- **Rollback Procedure:** If migration fails mid-way, drop `cloudops_db` and restore from pre-migration backup:
  ```bash
  mysql -u root -p -e "DROP DATABASE cloudops_db; CREATE DATABASE cloudops_db;"
  ```
